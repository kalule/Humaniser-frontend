import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useEditor, EditorContent } from '@tiptap/react'
import { Extension } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import TextAlign from '@tiptap/extension-text-align'
import { TextStyle } from '@tiptap/extension-text-style'
import { Color } from '@tiptap/extension-color'
import FontFamily from '@tiptap/extension-font-family'
import Link from '@tiptap/extension-link'
import Image from '@tiptap/extension-image'
import Highlight from '@tiptap/extension-highlight'
import Placeholder from '@tiptap/extension-placeholder'
import { TableKit } from '@tiptap/extension-table'
import {
  ChevronLeft, Cloud, CloudOff, Loader2, AlignLeft, AlignCenter,
  AlignRight, AlignJustify, Bold, Italic, Underline as UnderlineIcon,
  Strikethrough, List, ListOrdered, Redo, Undo, Minus,
  Highlighter, PanelLeft, CheckCircle, FilePlus,
  Quote, BookOpen, Download, Search, X, ChevronDown,
  Palette, LinkIcon, Image as ImageIcon, RemoveFormatting, Upload, Globe,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import { useLibraryStore } from '../../store/libraryStore'
import { useEditorFlushStore } from '../../store/editorFlushStore'
import { resolveEditorHeaderTitle } from '../../config/navigation'
import { AccountMenu } from '../../components/layout/AccountMenu'
import { useCitationStore } from '../../store/citationStore'
import { useCitation } from '../../hooks/useCitation'
import type { CitationDto, FormatStyle } from '../../types/citation'
import { FORMAT_LABELS, FORMAT_STYLES } from '../../types/citation'
import type { CoWriteSession, WriteWithAiResponse, WriteWithAiReference, EssayCitationStyle, WriteWithAiDocumentType, ReviewDocumentResponse, ThesisChapterKind, QuestionHints } from '../../types/workbench'
import type { EssayTypeSuggestion } from '../../lib/essayQuestionCheck'
import { useDraftHandoffStore } from '../../store/draftHandoffStore'
import { documentGenreToWriteWithAiDocumentType, formatStyleToEssayCitationStyle } from '../../lib/draftHandoffMapping'
import { WriteWithAiModal } from '../../components/app/WriteWithAiModal'
import { RecordingIndicator } from '../../components/authorshipEvidence/RecordingIndicator'
import { setAuthorshipDocument } from '../../lib/authorshipDocument'
import { EssayCoWritePanel } from '../../components/app/EssayCoWritePanel'
import { FORMAT_STYLE_OF, insertCoWriteSection } from '../../lib/essayCoWrite'
import {
  PENDING_MAX_AGE_MS, clearPendingGeneration, fetchLiteratureReviewOutcome, loadPendingGeneration,
} from '../../lib/literatureReviewRecovery'
import { takeStudioHandOff } from '../../lib/literatureReview'
import { ReviewResultsModal } from '../../components/app/ReviewResultsModal'
import { workbenchApi } from '../../api/workbench'
import { formatEssayReferenceListEntry, type EssayCitationStyleName } from '../../lib/citationFormat'
import { orderEssayReferences } from '../../lib/essayReferenceOrder'
import { appendGeneratedReferenceSection, renderGeneratedEssay } from '../../lib/generatedEssay'
import { EssayCitationNode, CitationReferenceNode } from '../../components/app/EssayCitationNode'
import { EssayCitationPopover } from '../../components/app/EssayCitationPopover'
import { SavedSourcePicker } from '../../components/webLibrary/SavedSourcePicker'
import { editorSourceFromSaved } from '../../lib/savedSources'
import type { ResearchDocument } from '../../types/webLibrary'
import { citationItems, sourceFromCitation, formatCitationGroup, essayStyle, sourceOrder, refreshCitationLabels, interactiveCitationTokens, referenceHtml, upgradeLegacyCitations, type EditorSource } from '../../lib/editorCitations'
import { renderCaseStudyParagraphs } from '../../lib/caseStudyTableFormat'
import { renderLiteratureReviewParagraphs } from '../../lib/literatureReviewFormat'
import { ResearchPaperRecovery } from '../../components/app/ResearchPaperRecovery'
import { DownloadMenu } from '../../components/app/DownloadMenu'
import { useDocumentDownload } from '../../hooks/useDocumentDownload'
import { buildExportReferences, type ExportFormat } from '../../lib/documentExport'
import toast from 'react-hot-toast'
import { useConfirm } from '../../components/ui/ConfirmDialog'
import { isDraftPreview, checkingDraftEnded, CHECKING_BANNER, CHECK_STOPPED_MESSAGE, UNCHECKED_DRAFT_MESSAGE, resultLeavesUnchecked, markUncheckedDraft, clearUncheckedDraft, hasUncheckedDraft } from '../../lib/essayDraftPreview'
import { reviewItems, type ClaimReviewItem } from '../../lib/claimReviewHighlights'
import { ClaimReviewHighlight, claimReviewKey } from '../../components/app/ClaimReviewHighlight'

// ── Citation TipTap Node ──────────────────────────────────────────────────────

const FontSize = Extension.create({
  name: 'fontSize',
  addGlobalAttributes() {
    return [{
      types: ['textStyle'],
      attributes: {
        fontSize: {
          default: null,
          parseHTML: element => element.style.fontSize || null,
          renderHTML: attributes => attributes.fontSize ? { style: `font-size: ${attributes.fontSize}` } : {},
        },
      },
    }]
  },
})

// ── Citation helpers ──────────────────────────────────────────────────────────

function inlineCiteLabel(cit: CitationDto, style: FormatStyle, orderIndex: number): string {
  const source = sourceFromCitation(cit)
  return formatCitationGroup([{ sourceId: source.id, source }], style, [...Array.from({ length: orderIndex }, (_, index) => `prior:${index}`), source.id])
}

function getWordCount(text: string): number {
  const t = text.trim()
  return t === '' ? 0 : t.split(/\s+/).length
}

function extractNodeText(node: any): string {
  if (!node) return ''
  if (node.type === 'text') return node.text ?? ''
  if (!node.content) return ''
  return node.content.map(extractNodeText).join('')
}

// The displayed word count should reflect the document's own prose, not the auto-appended
// References list (appendReferences below always inserts it as a final "References" H2 heading
// plus its entries) — otherwise every citation added inflates a count the user reads as "how
// long is what I wrote," and the figure would stop matching the backend's own WordCount (computed
// from the generated prose before references are appended, never with reference text at all).
function getWordCountExcludingReferences(editorJson: any): number {
  const nodes: any[] = editorJson?.content ?? []
  const referencesIndex = nodes.findIndex(
    n => n.type === 'heading' && /^references$/i.test(extractNodeText(n).trim()),
  )
  const proseNodes = referencesIndex === -1 ? nodes : nodes.slice(0, referencesIndex)
  return getWordCount(proseNodes.map(extractNodeText).join(' '))
}

// Converts a section's blank-line-separated text into paragraph HTML. `allowSubheadings` scopes
// the short-line thematic-subheading heuristic to MAIN BODY only — Title/Introduction/Conclusion
// headings are now rendered directly from WriteWithAiResponse.sections (backend-owned, see
// WorkbenchService.ParseEssaySections) rather than guessed from raw prose.
// Display headings for CaseStudySections — WriteWithAiResponse only carries section content, not
// the case-type-adaptive heading labels the backend used while drafting (WorkbenchService.
// BuildCaseStructure), so this is a fixed, generic label per section key rather than a duplicate
// of that per-case-type mapping.
const CASE_SECTION_HEADINGS: Record<string, string> = {
  executiveSummary: 'EXECUTIVE SUMMARY',
  introduction: 'INTRODUCTION',
  caseBackground: 'CASE BACKGROUND',
  problemIdentification: 'PROBLEM IDENTIFICATION',
  analysis: 'ANALYSIS',
  alternatives: 'ALTERNATIVES',
  recommendations: 'RECOMMENDATIONS',
  implementationConsiderations: 'IMPLEMENTATION CONSIDERATIONS',
  conclusion: 'CONCLUSION',
  appendices: 'APPENDICES',
}

function renderEssayParagraphs(text: string, allowSubheadings: boolean): string {
  return text
    .split(/\n\n+/)
    .map(p => {
      const trimmed = p.trim()
      if (allowSubheadings && trimmed.split(/\s+/).length <= 10 && !/[.!?]$/.test(trimmed)) return `<h3>${trimmed}</h3>`
      return `<p>${p.replace(/\n/g, '<br>')}</p>`
    })
    .join('')
}


// ── Editor CSS ────────────────────────────────────────────────────────────────

const EDITOR_STYLES = `
  .essay-citation { color:#6d28d9; font-style:normal; cursor:pointer; border-radius:3px; padding:1px 2px; }
  .essay-citation:hover { background:#f5f3ff; }
  .essay-citation:focus-visible, .essay-citation.ProseMirror-selectednode { background:#ede9fe; outline:2px solid #a78bfa; outline-offset:2px; }
  .essay-reference { margin:0 0 0.75em; font-size:10pt; line-height:1.6; }
  .essay-citation-popover button:focus-visible, .essay-citation-popover a:focus-visible { outline:2px solid #8b5cf6; outline-offset:2px; }
  @media (max-width:639px) { .essay-citation-popover { width:calc(100vw - 16px); border-radius:16px 16px 8px 8px; } }

  .tiptap-paper .ProseMirror {
    outline: none;
    min-height: 720px;
    font-size: 11pt;
    line-height: 1.15;
    font-family: 'Arial', sans-serif;
    color: #1a1a1a;
  }
  .tiptap-paper .ProseMirror p { margin: 0 0 0.5em 0; }
  .tiptap-paper .ProseMirror h1 { font-size: 20pt; font-weight: 700; margin: 0.67em 0; }
  .tiptap-paper .ProseMirror h2 { font-size: 15pt; font-weight: 700; margin: 0.83em 0; }
  .tiptap-paper .ProseMirror h3 { font-size: 12pt; font-weight: 700; margin: 1em 0; }
  .tiptap-paper .ProseMirror ul, .tiptap-paper .ProseMirror ol { padding-left: 1.5em; margin: 0.5em 0; }
  .tiptap-paper .ProseMirror li + li { margin-top: 0.25em; }
  .tiptap-paper .ProseMirror blockquote { border-left: 3px solid #ddd; padding-left: 1em; color: #555; margin: 0.5em 0; }
  .tiptap-paper .ProseMirror hr { border: none; border-top: 1px solid #ccc; margin: 1em 0; }
  .tiptap-paper .ProseMirror a { color: #2563eb; text-decoration: underline; cursor: pointer; }
  .tiptap-paper .ProseMirror img { max-width: 100%; height: auto; border-radius: 4px; }
  .tiptap-paper .ProseMirror p.is-editor-empty:first-child::before {
    color: #aaa; content: attr(data-placeholder); float: left; height: 0; pointer-events: none;
  }
  .tiptap-paper mark { background: #ffee88; border-radius: 2px; padding: 0 1px; }
  .tiptap-paper .ProseMirror .tableWrapper { overflow-x: auto; margin: 0.5em 0 1em; }
  .tiptap-paper .ProseMirror table { border-collapse: collapse; width: 100%; table-layout: fixed; }
  .tiptap-paper .ProseMirror th, .tiptap-paper .ProseMirror td {
    border: 1px solid #d0d0d0; padding: 6px 8px; font-size: 10pt; vertical-align: top; text-align: left;
  }
  .tiptap-paper .ProseMirror th { background: #f5f5f5; font-weight: 700; }
`

// ── Debounce ──────────────────────────────────────────────────────────────────

function useDebounce<T extends (...args: any[]) => void>(fn: T, ms: number) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  return useCallback((...args: Parameters<T>) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => fn(...args), ms)
  }, [fn, ms])
}

// ── Toolbar helpers ───────────────────────────────────────────────────────────

function TBtn({ onClick, active, disabled, title, children }: {
  onClick: () => void; active?: boolean; disabled?: boolean; title?: string; children: React.ReactNode
}) {
  return (
    <button
      onMouseDown={e => { e.preventDefault(); onClick() }}
      disabled={disabled}
      title={title}
      className={cn(
        'h-7 min-w-[28px] px-1 rounded flex items-center justify-center text-[13px] transition-colors',
        active   ? 'bg-slate-200 text-slate-900' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
        disabled && 'opacity-30 cursor-not-allowed',
      )}
    >
      {children}
    </button>
  )
}
function TDivider() { return <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" /> }

const TEXT_COLORS = ['#1a1a1a', '#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0891b2', '#2563eb', '#7c3aed', '#db2777', '#64748b']
const HIGHLIGHT_COLORS = ['#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8', '#fed7aa', '#e9d5ff']

function ColorMenu({
  open, onToggle, onClose, colors, onPick, onClear, icon, title, swatch,
}: {
  open: boolean; onToggle: () => void; onClose: () => void
  colors: string[]; onPick: (color: string) => void; onClear: () => void
  icon: React.ReactNode; title: string; swatch: string
}) {
  return (
    <div className="relative">
      <button
        onMouseDown={e => { e.preventDefault(); onToggle() }}
        title={title}
        className="h-7 min-w-[28px] px-1 rounded flex flex-col items-center justify-center gap-0.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
      >
        {icon}
        <span className="w-4 h-[3px] rounded-sm" style={{ background: swatch }} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={onClose} />
          <div className="absolute left-0 top-full mt-1 p-2 bg-white border border-slate-200 rounded-xl shadow-xl z-20 grid grid-cols-5 gap-1.5 w-40">
            {colors.map(c => (
              <button key={c}
                onMouseDown={e => { e.preventDefault(); onPick(c); onClose() }}
                className="w-6 h-6 rounded-full border border-slate-200 hover:scale-110 transition-transform"
                style={{ background: c }}
              />
            ))}
            <button
              onMouseDown={e => { e.preventDefault(); onClear(); onClose() }}
              className="col-span-5 mt-1 text-[11px] text-slate-500 hover:text-slate-800 border-t border-slate-100 pt-1.5"
            >
              Clear
            </button>
          </div>
        </>
      )}
    </div>
  )
}

// ── Cite Panel (right sidebar) ────────────────────────────────────────────────

function CitePicker({
  citations, style, onInsert, onInsertSaved, onClose,
}: {
  citations:  CitationDto[]
  style:      FormatStyle
  onInsert:   (cit: CitationDto) => void
  onInsertSaved: (doc: ResearchDocument) => void
  onClose:    () => void
}) {
  const [search, setSearch] = useState('')
  // Saved Sources is the library students fill from Find Papers; "Citations" is the older list from the Citations tool.
  const [tab, setTab] = useState<'saved' | 'citations'>('saved')
  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return q
      ? citations.filter(c =>
          c.title.toLowerCase().includes(q) ||
          c.authors.some(a => a.lastName.toLowerCase().includes(q)) ||
          String(c.publicationYear ?? '').includes(q)
        )
      : citations
  }, [citations, search])

  return (
    <div className="w-72 shrink-0 bg-white border-l border-slate-200 flex flex-col h-full">
      {/* Header */}
      <div className="h-10 flex items-center gap-2 px-3 border-b border-slate-100 shrink-0">
        <BookOpen size={14} className="text-violet-500" />
        <span className="text-[13px] font-semibold text-slate-700 flex-1">Reference Manager</span>
        <button onClick={onClose} className="text-slate-400 hover:text-slate-700 transition-colors">
          <X size={14} />
        </button>
      </div>

      <div className="flex border-b border-slate-100 shrink-0" role="tablist" aria-label="Reference source">
        {([['saved', 'Saved sources'], ['citations', 'Citations']] as const).map(([id, label]) => (
          <button
            key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`flex-1 border-b-2 px-3 py-2 text-[12px] font-medium transition-colors ${tab === id ? 'border-violet-500 text-violet-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'saved' && (
        <div className="flex-1 overflow-y-auto p-3">
          <SavedSourcePicker onPick={onInsertSaved} pickLabel="Insert" listClassName="max-h-[calc(100vh-18rem)]" />
        </div>
      )}

      {/* Search */}
      {tab === 'citations' && <div className="px-3 py-2 border-b border-slate-100 shrink-0">
        <div className="relative">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search citations…"
            className="w-full pl-7 pr-3 py-1.5 text-[12px] rounded-lg bg-slate-50 border border-slate-200 outline-none focus:border-violet-300 text-slate-700 placeholder-slate-400"
          />
        </div>
      </div>}

      {/* Citation list */}
      {tab === 'citations' && <div className="flex-1 overflow-y-auto py-1">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 gap-2 text-center px-4">
            <p className="text-[12px] text-slate-500">
              {citations.length === 0
                ? 'No saved citations. Add citations from the Citations tool first.'
                : 'No citations match your search.'}
            </p>
          </div>
        ) : (
          filtered.map((cit, idx) => {
            const firstAuthor = cit.authors[0]
            const authorStr = firstAuthor
              ? `${firstAuthor.lastName}${cit.authors.length > 1 ? ' et al.' : ''}`
              : 'Unknown'
            const label = inlineCiteLabel(cit, style, idx)
            return (
              <button
                key={cit.id}
                onClick={() => onInsert(cit)}
                className="w-full text-left px-3 py-2.5 hover:bg-violet-50 border-b border-slate-50 transition-colors group"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] text-slate-800 font-medium leading-snug line-clamp-2">{cit.title}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{authorStr} · {cit.publicationYear ?? 'n.d.'}</p>
                    {cit.journalName && (
                      <p className="text-[11px] text-slate-400 italic truncate">{cit.journalName}</p>
                    )}
                  </div>
                  <span className="shrink-0 text-[11px] text-violet-600 bg-violet-50 group-hover:bg-violet-100 px-1.5 py-0.5 rounded font-mono transition-colors">
                    {label}
                  </span>
                </div>
              </button>
            )
          })
        )}
      </div>}

      {/* Footer hint */}
      <div className="px-3 py-2 border-t border-slate-100 shrink-0">
        <p className="text-[10px] text-slate-400 text-center">
          {tab === 'saved'
            ? 'Insert puts the citation at your cursor. The paper stays in Saved Sources if you remove the citation later.'
            : 'Click a citation to insert it at your cursor. Add new citations from the Citations page.'}
        </p>
      </div>
    </div>
  )
}

// ── Main editor page ──────────────────────────────────────────────────────────

type SyncState = 'saved' | 'saving' | 'error' | 'unsaved'

export default function DocumentEditorPage({ documentId }: { documentId: string }) {
  const navigate = useNavigate()
  const { documents, createDocument, updateDocument, hasLoaded: libraryLoaded } = useLibraryStore()
  const { citations } = useCitationStore()
  useCitation() // ensure citations are fetched from API on editor mount
  const { confirm: ask, dialog: confirmDialog } = useConfirm()

  const [syncState,      setSyncState]      = useState<SyncState>('saved')
  const [creatingNew,    setCreatingNew]    = useState(false)
  const [showOutline,    setShowOutline]     = useState(true)
  const [showCitePanel,  setShowCitePanel]   = useState(false)
  const [docTitle,       setDocTitle]        = useState('Untitled document')
  const [titleEditing,   setTitleEditing]    = useState(false)
  const [fileMenuOpen,   setFileMenuOpen]    = useState(false)
  const [styleMenuOpen,  setStyleMenuOpen]   = useState(false)
  const [colorMenuOpen,  setColorMenuOpen]   = useState(false)
  const [markMenuOpen,   setMarkMenuOpen]    = useState(false)
  const [imageMenuOpen,  setImageMenuOpen]   = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [citationStyle,  setCitationStyle]   = useState<FormatStyle>('apa7')
  const [editorVersion,  setEditorVersion]   = useState(0) // bump to re-derive citedIds
  const [showWriteAiModal, setShowWriteAiModal] = useState(false)
  const [aiBusy, setAiBusy] = useState<{ busy: boolean; label: string }>({ busy: false, label: '' })
  const [recovering, setRecovering] = useState<string | null>(null)
  // Section-by-section writing: the session the server prepared, and whether its panel is showing.
  const [coWriteSession, setCoWriteSession] = useState<CoWriteSession | null>(null)
  const coWriteHasAcceptedSection = useRef(false)
  const [coWriteOpen, setCoWriteOpen] = useState(true)
  const handleAiBusyChange = useCallback((busy: boolean, label: string) => setAiBusy({ busy, label }), [])
  // An essay draft is shown as soon as it is written and stays read-only while its citations are checked (see handleAiGenerated).
  const [checkingDraft, setCheckingDraft] = useState(false)
  // A kept essay draft whose citations were never fully checked: shown above the paper until a checked (Complete) result replaces it.
  const [uncheckedDraft, setUncheckedDraft] = useState(() => !!documentId && documentId !== 'new' && hasUncheckedDraft(documentId))
  useEffect(() => { setUncheckedDraft(!!documentId && documentId !== 'new' && hasUncheckedDraft(documentId)) }, [documentId])
  // Generation can take minutes; closing the tab mid-run would lose the paid result.
  useEffect(() => {
    if (!aiBusy.busy) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [aiBusy.busy])
  // AI action consolidation (prompt #5, Phase A) — "Continue writing" (formerly the standalone
  // "Write On" button) lives in this small dropdown off the primary AI button for now. Its real
  // home is the AI side panel Phase B builds; this is the minimal interim spot that keeps it
  // reachable without a second colored header button.
  const [writeAiMenuOpen, setWriteAiMenuOpen] = useState(false)
  const [aiWritingFailure, setAiWritingFailure] = useState<{ documentId: string | undefined; message: string } | null>(null)
  const [draftPrefill, setDraftPrefill] = useState<{
    topic: string; documentType: WriteWithAiDocumentType; citationStyle: EssayCitationStyle; thesisChapter?: ThesisChapterKind
    questionHints?: QuestionHints
    essayTypeSuggestion?: EssayTypeSuggestion
  } | null>(null)
  const [writeOnLoading, setWriteOnLoading]     = useState(false)
  const [reviewLoading,  setReviewLoading]      = useState(false)
  const [reviewResult,   setReviewResult]       = useState<ReviewDocumentResponse | null>(null)
  const [showReviewModal, setShowReviewModal]   = useState(false)

  const doc = documents.find(d => d.id === documentId)

  // Same resolver AppNavbar's (now-hidden-on-desktop) breadcrumb used — this row is
  // the sole header on desktop now, so it needs the same loading-aware title instead
  // of docTitle's own default, which would otherwise flash "Untitled document" for a
  // named document while the library is still loading on a fresh deep link/refresh.
  const resolvedTitle = resolveEditorHeaderTitle(documentId, libraryLoaded, documents)

  // Guards against StrictMode's dev-only double-invoke of this effect, which would
  // otherwise create two documents per "New document" click and orphan one of them.
  const createdNewDocRef = useRef(false)

  useEffect(() => {
    if (documentId === 'new') {
      if (createdNewDocRef.current) return
      createdNewDocRef.current = true
      void (async () => {
        try {
          const newDoc = await createDocument({ title: 'Untitled document' })
          navigate(`/app/editor/${newDoc.id}`, { replace: true })
        } catch {
          // createDocument already toasts on failure — just re-arm the guard so a
          // retry (re-visiting /new) isn't silently blocked, and bail to the library.
          createdNewDocRef.current = false
          navigate('/app/library')
        }
      })()
      return
    }
    // Once we've moved off 'new' onto a real id, re-arm the guard so the next
    // navigation to /app/editor/new (this component doesn't remount between routes)
    // is treated as a fresh visit rather than blocked as a repeat.
    createdNewDocRef.current = false
    if (!documentId) return
    // The library loads asynchronously from the API now — don't declare "not found"
    // until that load has actually finished.
    if (!libraryLoaded) return
    if (!doc) {
      toast.error('Document not found')
      navigate('/app/library')
    } else {
      setDocTitle(doc.title)
      // New-document creation card (prompt #3) — persisted per-document now instead of always
      // resetting to the hardcoded default. Undefined for every document saved before this field
      // existed, so those still fall back to 'apa7' exactly as before.
      setCitationStyle(doc.citationStyle ?? 'apa7')
    }
  }, [documentId, doc, libraryLoaded])

  // "Create with draft" hand-off (prompt #3) — consume() clears the pending entry on read, so
  // this only ever fires once per creation, even though this effect itself can re-run (e.g. once
  // the library finishes loading and `doc` changes identity).
  useEffect(() => {
    if (!documentId || documentId === 'new') return
    const pending = useDraftHandoffStore.getState().consume(documentId)
    if (!pending) return
    setDraftPrefill({
      topic: pending.topic,
      documentType: documentGenreToWriteWithAiDocumentType(pending.documentType),
      citationStyle: formatStyleToEssayCitationStyle(pending.citationStyle),
      thesisChapter: pending.thesisChapter,
      questionHints: pending.questionHints,
      essayTypeSuggestion: pending.essayTypeSuggestion,
    })
    setShowWriteAiModal(true)
  }, [documentId])

  // ── Save ──────────────────────────────────────────────────────────────────────

  // Authorship Evidence: while this editor is open, its AI calls are recorded against this document.
  useEffect(() => {
    setAuthorshipDocument(documentId)
    return () => setAuthorshipDocument(null)
  }, [documentId])

  // Authorship Evidence: only how much was pasted is counted, never what was pasted.
  const pastedCharsRef = useRef(0)
  // Counted only while this document is being recorded, so nothing about pasting is sent before consent.
  const recordingRef = useRef(false)
  const onRecordingChange = useCallback((recording: boolean) => { recordingRef.current = recording; if (!recording) pastedCharsRef.current = 0 }, [])

  const save = useCallback(async (content: string) => {
    if (!documentId) return
    setSyncState('saving')
    try {
      // The length of anything pasted since the last save goes with the save, then starts again from zero.
      const pastedChars = pastedCharsRef.current
      pastedCharsRef.current = 0
      await updateDocument(documentId, { content }, { pastedChars })
      setSyncState('saved')
    } catch {
      setSyncState('error')
    }
  }, [documentId, updateDocument])

  const debouncedSave = useDebounce(save, 800)

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (syncState === 'unsaved') { e.preventDefault(); e.returnValue = '' }
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [syncState])

  // ── Editor ────────────────────────────────────────────────────────────────────

  // Sentences whose claims failed checking in the last generation (highlighted, never saved). See ClaimReviewHighlight.
  const claimReviewRef = useRef<ClaimReviewItem[]>([])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      Link.configure({ openOnClick: false, autolink: true }),
      Image,
      Highlight.configure({ multicolor: true }),
      Placeholder.configure({ placeholder: 'Start typing your document…' }),
      EssayCitationNode,
      CitationReferenceNode,
      // Case Study Phase 2, Part 2 — same TableKit + resizable:false config already established
      // in DocumentSurface.tsx (research-agent). This editor is HTML-native (setContent/getHTML,
      // not the Markdown extension DocumentSurface uses), so TableKit's own HTML parseHTML/
      // renderHTML rules are what let a real <table> survive setContent/insertContent and come
      // back out of getHTML() unchanged for export — no extra glue needed for that half; the
      // other half (turning a case-study draft's GitHub-Flavored-Markdown table text into actual
      // <table> HTML before it reaches the editor) is renderCaseStudyParagraphs, below.
      TableKit.configure({ table: { resizable: false } }),
      ClaimReviewHighlight.configure({ items: claimReviewRef }),
    ],
    content: doc?.content
      ? (() => { try { return upgradeLegacyCitations(JSON.parse(doc.content!), citations, doc.citationStyle ?? citationStyle) } catch { return doc.content } })()
      : '',
    editorProps: {
      handlePaste: (_view, event) => {
        if (recordingRef.current) pastedCharsRef.current += event.clipboardData?.getData('text/plain').length ?? 0
        return false // the editor handles the paste itself as before
      },
    },
    onUpdate: ({ editor }) => {
      setSyncState('unsaved')
      debouncedSave(JSON.stringify(editor.getJSON()))
      setEditorVersion(v => v + 1)
    },
  })

  // Read imperatively inside flushPendingSave rather than closed over directly, so that
  // function doesn't need to change identity (and re-register) on every keystroke —
  // syncState flips constantly while typing.
  const syncStateRef = useRef(syncState)
  useEffect(() => { syncStateRef.current = syncState }, [syncState])

  // Single implementation of "save whatever's pending before leaving the editor" —
  // the in-editor "← Back to Library" button below calls this directly; the global
  // "Documents" breadcrumb (AppNavbar, which has no access to this component's state)
  // calls the same function via useEditorFlushStore instead of a second copy.
  // Mirrors save()'s own never-throws behaviour: a failed save still resolves (save
  // catches internally and just sets syncState to 'error'), so a caller that awaits
  // this always proceeds to navigate, exactly like the back button does today.
  const flushPendingSave = useCallback(async () => {
    if (editor && syncStateRef.current === 'unsaved') {
      await save(JSON.stringify(editor.getJSON()))
    }
  }, [editor, save])

  useEffect(() => {
    useEditorFlushStore.getState().register(flushPendingSave)
    return () => useEditorFlushStore.getState().unregister()
  }, [flushPendingSave])

  // The library now loads asynchronously from the API, so on a hard refresh of an
  // existing document the editor can mount before `doc` is available (initializing
  // empty). Once the real doc arrives, hydrate it in — but only the first time, and
  // only if nothing's been typed yet, so this never clobbers live edits or a save
  // that already landed.
  const hydratedContentRef = useRef(false)
  useEffect(() => {
    if (!editor || !doc || hydratedContentRef.current) return
    hydratedContentRef.current = true
    if (doc.content && editor.isEmpty) {
      try {
        editor.commands.setContent(upgradeLegacyCitations(JSON.parse(doc.content), citations, doc.citationStyle ?? citationStyle), { emitUpdate: false })
      } catch {
        editor.commands.setContent(doc.content, { emitUpdate: false })
      }
    }
  }, [editor, doc])

  // Ctrl+S
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        if (editor) save(JSON.stringify(editor.getJSON()))
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [save, editor])

  // ── Citation style → update all inline labels ─────────────────────────────────

  useEffect(() => {
    if (!editor) return
    const tr = editor.state.tr
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== 'citation') return
      const items = citationItems(node.attrs, citations)
      if (JSON.stringify(items) !== JSON.stringify(node.attrs.items)) tr.setNodeMarkup(pos, undefined, { ...node.attrs, items })
    })
    refreshCitationLabels(tr, citationStyle)
    if (tr.docChanged) editor.view.dispatch(tr)
  }, [citationStyle, editor, citations, editorVersion])

  const citedRefs = useMemo(() => {
    if (!editor) return [] as EditorSource[]
    const inBibliography = new Set<string>()
    editor.state.doc.descendants(node => {
      if (node.type.name === 'citationReference' && node.attrs.source) inBibliography.add(node.attrs.source.id)
    })
    const sources = new Map<string, EditorSource>()
    editor.state.doc.descendants(node => {
      if (node.type.name !== 'citation') return
      for (const item of citationItems(node.attrs, citations)) {
        if (item.source && !inBibliography.has(item.sourceId)) sources.set(item.sourceId, item.source)
      }
    })
    return [...sources.values()]
  }, [editor, editorVersion, citations])

  const wordCount = useMemo(() => {
    if (!editor) return 0
    return getWordCountExcludingReferences(editor.getJSON())
  }, [editor, editorVersion])

  const headings = useMemo(() => {
    if (!editor) return []
    return editor.getJSON().content?.flatMap(node => {
      if (node.type === 'heading') {
        const text = node.content?.map((c: any) => c.text ?? '').join('') ?? ''
        return [{ text, level: node.attrs?.level ?? 1 }]
      }
      return []
    }) ?? []
  }, [editor, editorVersion])

  // ── Helpers ───────────────────────────────────────────────────────────────────

  const handleNewDocument = useCallback(async () => {
    if (creatingNew) return // guards a double-click; createDocument's clientRequestId is the server-side backstop
    setCreatingNew(true)
    try {
      if (syncState === 'unsaved' && editor) await save(JSON.stringify(editor.getJSON()))
      const newDoc = await createDocument({ title: 'Untitled document' })
      navigate(`/app/editor/${newDoc.id}`)
    } finally {
      setCreatingNew(false)
    }
  }, [creatingNew, syncState, editor, save, createDocument, navigate])

  const handleTitleSave = () => {
    if (!documentId) return
    void updateDocument(documentId, { title: docTitle || 'Untitled document' })
    setTitleEditing(false)
  }

  // New-document creation card (prompt #3) — the style picker previously only held local state
  // that reset to 'apa7' on every reload; now it round-trips through the document itself.
  const handleCitationStyleChange = (style: FormatStyle) => {
    setCitationStyle(style)
    setStyleMenuOpen(false)
    if (documentId) void updateDocument(documentId, { citationStyle: style })
  }

  const insertCitation = useCallback((cit: CitationDto) => {
    if (!editor) return
    const allIds = sourceOrder(editor.state.doc)
    const existingIdx = allIds.indexOf(`library:${cit.id}`)
    const idx = existingIdx >= 0 ? existingIdx : allIds.length
    const label = inlineCiteLabel(cit, citationStyle, idx)
    editor.chain().focus().insertContent({
      type: 'citation',
      attrs: { citationId: cit.id, occurrenceId: crypto.randomUUID(), items: [{ sourceId: `library:${cit.id}`, source: sourceFromCitation(cit) }], label },
    }).run()
    toast.success(`Citation inserted: ${label}`)
  }, [editor, citationStyle])

  const insertSavedSource = useCallback((doc: ResearchDocument) => {
    if (!editor) return
    const fresh = editorSourceFromSaved(doc)
    // A paper already cited in this document keeps the details the document holds for it, so one source never
    // carries two different sets of metadata here.
    let source: EditorSource = fresh
    editor.state.doc.descendants(node => {
      if (node.type.name !== 'citation') return
      const existing = citationItems(node.attrs).find(item => item.sourceId === fresh.id)?.source
      if (existing) source = existing
    })
    const order = sourceOrder(editor.state.doc)
    const item = { sourceId: source.id, source }
    const label = formatCitationGroup([item], citationStyle, order.includes(source.id) ? order : [...order, source.id])
    editor.chain().focus().insertContent({
      type: 'citation',
      attrs: { citationId: null, occurrenceId: crypto.randomUUID(), items: [item], label },
    }).run()
    toast.success(`Citation inserted: ${label}`)
  }, [editor, citationStyle])

  // Uppercase to match every other section heading (INTRODUCTION, CASE BACKGROUND, MAIN BODY, …).
  const REFERENCES_HEADING = '<h2>REFERENCES</h2>'

  const appendReferences = (
    bodyHtml: string,
    references: WriteWithAiReference[],
    style: EssayCitationStyleName,
    namespace: string,
  ) => {
    if (references.length === 0) return bodyHtml
    const refsHtml = references
      .map((r, i) => referenceHtml({ ...r, id: `${namespace}:${r.sourceId}`, canonicalId: r.canonicalId ?? undefined, openAlexWorkId: r.openAlexWorkId ?? undefined, documentId: r.documentId ?? undefined } as EditorSource, ({ Harvard: 'harvard', Apa7: 'apa7', Ieee: 'ieee', Chicago: 'chicago', Vancouver: 'vancouver' } as const)[style], i))
      .join('')
    return appendGeneratedReferenceSection(bodyHtml, refsHtml)
  }

  // Write On inserts continuation content at
  // the document's end — naively appending would leave a prior generation's References heading
  // sitting in the middle of the document, with the new body prose landing after it and a second
  // References heading tacked onto the true end (confirmed live: 3 separate References sections
  // after 2 Write On calls). Instead: find the LAST References section, insert the new body ahead
  // of it, and merge both reference lists into one section at the true end — skipping any new
  // entry whose formatted text already appears in the existing list, so re-citing the same source
  // across calls doesn't duplicate the entry.
  const insertBodyMergingReferences = (
    bodyHtml: string,
    references: WriteWithAiReference[],
    style: EssayCitationStyleName,
    namespace: string,
  ) => {
    if (!editor) return
    const currentHtml = editor.getHTML()
    const headingIndex = currentHtml.lastIndexOf(REFERENCES_HEADING)
    const hasExistingReferences = headingIndex !== -1
    const bodyWithoutReferences = hasExistingReferences ? currentHtml.slice(0, headingIndex) : currentHtml
    const existingReferencesHtml = hasExistingReferences
      ? currentHtml.slice(headingIndex + REFERENCES_HEADING.length) : ''

    const newReferencesHtml = references
      .map((r, i) => referenceHtml({ ...r, id: `${namespace}:${r.sourceId}`, canonicalId: r.canonicalId ?? undefined, openAlexWorkId: r.openAlexWorkId ?? undefined, documentId: r.documentId ?? undefined } as EditorSource, ({ Harvard: 'harvard', Apa7: 'apa7', Ieee: 'ieee', Chicago: 'chicago', Vancouver: 'vancouver' } as const)[style], i))
      .filter(entryHtml => !existingReferencesHtml.includes(entryHtml))
      .join('')

    const combinedReferencesSection = existingReferencesHtml || newReferencesHtml
      ? `${REFERENCES_HEADING}${existingReferencesHtml}${newReferencesHtml}`
      : ''

    editor.commands.setContent(bodyWithoutReferences + bodyHtml + combinedReferencesSection, { emitUpdate: true })
  }

  const handleAiGenerated = useCallback((result: WriteWithAiResponse, essayCitationStyle: EssayCitationStyle) => {
    setAiWritingFailure(null)
    // Throwing keeps the dialog open with the error shown; silently returning used to close it and leave an empty document.
    if (!editor) throw new Error('The editor was not ready to receive the draft. Please try again.')
    // A draft shown before checking finished stays read-only until the checked version arrives; any other result ends that state.
    const preview = isDraftPreview(result)
    setCheckingDraft(preview)
    editor.setEditable(!preview)

    // Section-by-section: nothing is written yet. Keep the prepared outline, set the style and title, and open the writing panel.
    if (result.coWrite) {
      const session = result.coWrite
      const style = FORMAT_STYLE_OF[session.citationStyle]
      // Keep the old draft until the first section is accepted; accepting that section
      // replaces it, including its references, instead of appending a second essay.
      coWriteHasAcceptedSection.current = false
      setCoWriteSession(session); setCoWriteOpen(true)
      setCitationStyle(style)
      if (documentId) void updateDocument(documentId, { citationStyle: style })
      if (!docTitle.trim() || docTitle === 'Untitled document') {
        setDocTitle(session.title)
        if (documentId) void updateDocument(documentId, { title: session.title })
      }
      toast.success('Research and outline ready. Write it one section at a time.')
      return
    }

    setCoWriteSession(null)
    coWriteHasAcceptedSection.current = false

    // result.content / result.sections / result.caseSections contain [S1]-style internal
    // scholarly-source tokens (see WorkbenchService.WriteWithAiAsync) — never the actual display
    // form. Replace each with a real citation in the requested style before the text becomes
    // document content. Complete essays reject inconsistent citation data before insertion;
    // unresolved sources in partial drafts remain explicit review items. Case studies additionally carry
    // [CF#] case-fact grounding tokens (WorkbenchService.WriteCaseStudyAsync) — an internal
    // verification marker only, never meant to be a visible citation, so it's stripped rather
    // than resolved to display text.
    // Alphabetical (author-date) or first-cited (numbered) order, with 2020a/2020b labels for
    // same-author same-year works. In-text numbers index into this same array, so a numbered
    // citation and its reference-list position can never disagree.
    const references = orderEssayReferences(result.references, essayCitationStyle, [
      result.content,
      ...(result.researchPaperSectionResults ?? []).map(s => s.content ?? ''),
      ...(result.literatureReviewSections ?? []).map(s => s.content),
    ].join(' '))
    // Token -> display-citation resolution lives in lib/essayCitationTokens.ts (tested): it never leaves a narrative citation empty, and
    // handles the grouped "[S1, S12]" form, [CF#] markers and a citation that touches the word before it.
    const generationNamespace = result.generationAuditId || crypto.randomUUID()
    const generatedStyle: FormatStyle = ({ Harvard: 'harvard', Apa7: 'apa7', Ieee: 'ieee', Chicago: 'chicago', Vancouver: 'vancouver' } as const)[essayCitationStyle] ?? 'harvard'
    const resolveCitations = (text: string) => interactiveCitationTokens(text, references, generatedStyle, generationNamespace)

    // Structural headings come from the backend's own parse (WorkbenchService.ParseEssaySections/
    // ParseCaseSections), guaranteed present by the structural validation gate before this
    // response is ever returned — no more guessing section boundaries from raw prose with a
    // marker regex here.
    // An incomplete essay keeps its sections and headings when its text, sections and references agree; its flagged sentences are
    // highlighted (claimReviewRef below). Only when they disagree does it fall back to plain paragraphs, as before.
    const incompleteEssayHtml = (() => {
      if (!result.isEssay || result.completionStatus !== 'Incomplete' || !result.sections) return null
      try { return renderGeneratedEssay(result, resolveCitations) } catch { return null }
    })()
    const bodyHtml = result.isEssay && result.completionStatus !== 'Incomplete'
      ? renderGeneratedEssay(result, resolveCitations)
      : incompleteEssayHtml !== null
        ? incompleteEssayHtml
      : result.isCaseStudy && result.caseSections
        ? Object.entries(result.caseSections)
            .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim().length > 0)
            .map(([key, text]) => `<h2>${CASE_SECTION_HEADINGS[key] ?? key}</h2>${renderCaseStudyParagraphs(resolveCitations(text), true)}`)
            .join('')
        : result.isResearchPaper && result.researchPaperSectionResults?.length
          ? result.researchPaperSectionResults
              .map(section => section.status === 'Generated' && section.content
                ? `<h2>${section.heading}</h2>${renderLiteratureReviewParagraphs(resolveCitations(section.content))}`
                : section.status === 'EvidenceRequired'
                  ? `<h2>${section.heading}</h2><p><em>Evidence required: ${section.reason ?? 'Required research evidence is unavailable.'} ${section.requiredAction ?? ''}</em></p>`
                  : '')
              .join('')
        : result.isResearchPaper && result.researchPaperSections
          ? ([
              ['Abstract', result.researchPaperSections.abstract],
              ['Introduction', result.researchPaperSections.introduction],
              ['Literature Review', result.researchPaperSections.literatureReview],
              ['Methods', result.researchPaperSections.methods],
              ['Results', result.researchPaperSections.results],
              ['Discussion', result.researchPaperSections.discussion],
              ['Conclusion', result.researchPaperSections.conclusion],
            ] as [string, string | null | undefined][])
              .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim().length > 0)
              .map(([heading, text]) => `<h2>${heading}</h2>${renderLiteratureReviewParagraphs(resolveCitations(text))}`)
              .join('')
        : result.isLiteratureReview && result.literatureReviewSections?.length
          ? result.literatureReviewSections
              .filter(section => section.content.trim().length > 0)
              .map(section => `<h2>${section.heading}</h2>${renderLiteratureReviewParagraphs(resolveCitations(section.content))}`)
              .join('')
        : renderEssayParagraphs(resolveCitations(result.content), false)
    const titledBody = result.isEssay || result.isCaseStudy || result.isResearchPaper || result.isLiteratureReview ? `<h1>${result.title}</h1>${bodyHtml}` : bodyHtml

    // A full generation replaces the previous draft and its references. Only Write On
    // appends content; merging here would accumulate a complete essay on every retry.
    // Render/validate first so a refused response cannot even change the saved style.
    setCitationStyle(generatedStyle)
    if (documentId) void updateDocument(documentId, { citationStyle: generatedStyle })
    // B0b: a draft still being checked is shown, not saved; a reload then collects the run again instead of finding an unchecked draft
    // saved as the document. If checking stops, the effect below saves it and marks it unchecked.
    editor.commands.setContent(appendReferences(titledBody, references, essayCitationStyle, generationNamespace), { emitUpdate: !preview })

    if (!docTitle.trim() || docTitle === 'Untitled document') {
      setDocTitle(result.title)
      if (documentId) void updateDocument(documentId, { title: result.title })
    }

    // PR20 — write-once link back to the WorkbenchGenerationAudit row this content came from
    // (citation floor achieved/target, any integrity flags — see LibraryDocument's doc comment).
    // Only set on a successful generation (see WriteWithAiResponse.generationAuditId's doc
    // comment for why a blocked one never reaches here at all) and only from this save path —
    // never from the general title/content edit flow.
    if (documentId && result.generationAuditId)
      void updateDocument(documentId, { workbenchGenerationAuditId: result.generationAuditId })

    if (!preview) {
      setSyncState('unsaved')
      debouncedSave(JSON.stringify(editor.getJSON()))
    }
    if (documentId) {
      const unchecked = resultLeavesUnchecked(result)
      if (unchecked === true) { markUncheckedDraft(documentId); setUncheckedDraft(true) }
      else if (unchecked === false) { clearUncheckedDraft(documentId); setUncheckedDraft(false) }
    }
    setEditorVersion(v => v + 1)
    // Sentences whose claims failed checking are highlighted with the reason, instead of the essay only being called incomplete.
    claimReviewRef.current = preview ? [] : reviewItems(result)
    editor.view.dispatch(editor.state.tr.setMeta(claimReviewKey, true))
    if (preview) toast('Your draft is ready to read. Citations are still being checked.', { icon: '✓', duration: 6000 })
    else if (claimReviewRef.current.length > 0)
      toast(`${claimReviewRef.current.length} ${claimReviewRef.current.length === 1 ? 'sentence needs' : 'sentences need'} review. They are highlighted; hover for the reason.`, { icon: '!', duration: 10000 })
    else toast.success('Content generated')
  }, [editor, docTitle, documentId, updateDocument, debouncedSave])

  // A literature review keeps running on the server when this page loses its stream (reload, navigation, the stream's time cap).
  // Collect the finished review for this document instead of leaving it empty. Latest handler through a ref so polling never restarts on typing.
  const handleAiGeneratedRef = useRef(handleAiGenerated)
  handleAiGeneratedRef.current = handleAiGenerated

  // The run ended (failed, cancelled, or lost) while its early draft was still being checked: the checked version is not coming.
  // Keep the draft, unlock it, and say plainly that it was not fully checked.
  useEffect(() => {
    // Collecting a run after a reload counts as busy too: its early draft stays locked until the checked version arrives.
    if (!editor || !checkingDraftEnded(checkingDraft, aiBusy.busy || recovering !== null)) return
    setCheckingDraft(false)
    editor.setEditable(true)
    // The draft was shown but not saved while it was checked: keep it now, marked as unchecked.
    if (documentId) markUncheckedDraft(documentId)
    setUncheckedDraft(true)
    setSyncState('unsaved')
    debouncedSave(JSON.stringify(editor.getJSON()))
    toast(CHECK_STOPPED_MESSAGE, { icon: '!', duration: 10000 })
  }, [editor, checkingDraft, aiBusy.busy, recovering, documentId, debouncedSave])

  // B0b: a reload never turns an unchecked draft into a checked-looking one; the marker set above survives it.
  useEffect(() => {
    if (!documentId || documentId === 'new' || !editor) return
    if (hasUncheckedDraft(documentId)) toast(UNCHECKED_DRAFT_MESSAGE, { icon: '!', duration: 10000, id: `unchecked-${documentId}` })
  }, [documentId, editor])

  // A checked review opened from Literature Review Studio: applied once, through the same path as a generated review,
  // so its citations become the editor's citation nodes tied to their sources.
  useEffect(() => {
    if (!documentId || documentId === 'new' || !editor) return
    const handOff = takeStudioHandOff<WriteWithAiResponse>(documentId)
    if (handOff) handleAiGeneratedRef.current(handOff.result, handOff.citationStyle as EssayCitationStyle)
  }, [documentId, editor])
  useEffect(() => {
    if (!documentId || documentId === 'new' || !editor || aiBusy.busy) return
    const pending = loadPendingGeneration(documentId)
    if (!pending) return
    let cancelled = false
    const controller = new AbortController()
    const finish = () => clearPendingGeneration(documentId)
    const what = pending.kind === 'essay' ? 'essay' : 'literature review'
    // The early draft of an essay still being checked, shown once (read-only) while this page waits; the checked version replaces it without asking.
    let shownDraft = false
    void (async () => {
      setRecovering(`Collecting your ${what}…`)
      while (!cancelled) {
        try {
          const out = await fetchLiteratureReviewOutcome(pending.projectId, controller.signal, pending.kind)
          if (cancelled) return
          if (out.status === 'complete') {
            finish()
            if (!editor.isEmpty && !shownDraft) {
              const ok = await ask({
                title: `Your ${what} is ready`,
                message: 'It finished while you were away. Replace the current document with it?',
                confirmLabel: 'Replace document',
                cancelLabel: 'Keep current',
                tone: 'warning',
              })
              if (cancelled || !ok) break
            }
            handleAiGeneratedRef.current(out.result, pending.citationStyle as EssayCitationStyle)
            break
          }
          if (out.status === 'failed') { finish(); toast.error(`Your ${what} did not finish: ${out.message}`); break }
          if (out.status === 'unavailable') { finish(); toast(`The earlier ${what} could not be recovered. Please start it again.`); break }
          if (out.draft && !shownDraft && editor.isEmpty) { shownDraft = true; handleAiGeneratedRef.current(out.draft, pending.citationStyle as EssayCitationStyle) }
          setRecovering(out.stage ? `Still writing your ${what} (${out.stage})…` : `Still writing your ${what}…`)
        } catch {
          if (cancelled) return // a network blip: keep trying until the marker expires
        }
        if (Date.now() - pending.startedAt > PENDING_MAX_AGE_MS) { finish(); break }
        await new Promise(resolve => setTimeout(resolve, 10_000))
      }
      if (!cancelled) setRecovering(null)
    })()
    return () => { cancelled = true; controller.abort(); setRecovering(null) }
  }, [documentId, editor, aiBusy.busy, ask])

  // A new essay replaces the previous draft on its first acceptance. Later sections append.
  const coWriteInsert = useCallback((html: string) => {
    if (!editor) return
    insertCoWriteSection(editor, html, !coWriteHasAcceptedSection.current)
    coWriteHasAcceptedSection.current = true
    setSyncState('unsaved')
    debouncedSave(JSON.stringify(editor.getJSON()))
    setEditorVersion(v => v + 1)
  }, [editor, debouncedSave])

  // Adds the reference list: only the sources actually cited in the document, so a skipped section leaves no uncited entry behind.
  const coWriteFinish = useCallback(() => {
    if (!editor || !coWriteSession) return
    const html = editor.getHTML()
    const cited = coWriteSession.references.filter(r => new RegExp(`${coWriteSession.sessionId}:${r.sourceId}(?![0-9A-Za-z])`).test(html))
    insertBodyMergingReferences('', cited, coWriteSession.citationStyle, coWriteSession.sessionId)
    setSyncState('unsaved')
    debouncedSave(JSON.stringify(editor.getJSON()))
    setEditorVersion(v => v + 1)
    setCoWriteSession(null)
    toast.success('References added. Read the essay through and edit it as you like.')
  }, [editor, coWriteSession, debouncedSave])

  // Full generation replaces existing prose and references. Warn before opening the
  // generator when there is a draft to replace.
  const handleOpenWriteAiModal = useCallback(async () => {
    if (editor && !editor.isEmpty) {
      const proceed = await ask({
        title: 'Replace this document?',
        message: 'A newly generated draft will replace the entire document, including its existing content and references.',
        confirmLabel: 'Continue',
        tone: 'warning',
      })
      if (!proceed) return
    }
    setShowWriteAiModal(true)
  }, [editor, ask])

  const handleWriteOn = useCallback(async () => {
    if (!editor || writeOnLoading) return
    const existingText = editor.getText()
    if (!existingText.trim()) {
      toast.error('Add some content first, then click Write On to continue it')
      return
    }
    setWriteOnLoading(true)
    try {
      const result = await workbenchApi.continueWriting({
        existingContent: existingText,
        topic: docTitle !== 'Untitled document' ? docTitle : undefined,
      })
      const namespace = crypto.randomUUID()
      const bodyHtml = interactiveCitationTokens(result.content, result.references, citationStyle, namespace)
        .split(/\n\n+/)
        .map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`)
        .join('')
      insertBodyMergingReferences(bodyHtml, result.references, essayStyle(citationStyle), namespace)
      setSyncState('unsaved')
      debouncedSave(JSON.stringify(editor.getJSON()))
      setEditorVersion(v => v + 1)
      toast.success('Continued writing')
    } catch {
      toast.error('Write On failed — please try again')
    } finally {
      setWriteOnLoading(false)
    }
  }, [editor, writeOnLoading, docTitle, debouncedSave, citationStyle])

  const handleReviewOn = useCallback(async () => {
    if (!editor || reviewLoading) return
    const text = editor.getText()
    if (!text.trim()) {
      toast.error('Add some content first, then click Review On for feedback')
      return
    }
    setReviewLoading(true)
    try {
      const result = await workbenchApi.reviewDocument({ content: text })
      setReviewResult(result)
      setShowReviewModal(true)
    } catch {
      toast.error('Review failed — please try again')
    } finally {
      setReviewLoading(false)
    }
  }, [editor, reviewLoading])

  // Download (Word / PDF): the server renders the SAVED document, so any pending edit is flushed
  // first, and the reference list is formatted here from the same citation library the editor uses.
  const { download, busyFormat } = useDocumentDownload()
  const handleDownload = (format: ExportFormat) => {
    if (!editor || documentId === 'new') return
    const json = JSON.stringify(editor.getJSON())
    void download(
      { id: documentId, title: docTitle },
      format,
      buildExportReferences(json, citations, citationStyle),
      flushPendingSave,
    )
  }
  const downloadDisabled = !editor || documentId === 'new' || wordCount === 0

  const MAX_IMAGE_BYTES = 3 * 1024 * 1024 // documents are stored in localStorage — keep embedded images small

  const handleImageFile = (file: File | undefined) => {
    if (!file || !editor) return
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error('Image too large — please use one under 3 MB')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') editor.chain().focus().setImage({ src: reader.result }).run()
    }
    reader.readAsDataURL(file)
  }

  const syncDisplay: Record<SyncState, { label: string; icon: React.ReactNode; color: string }> = {
    saved:   { label: 'All changes saved', icon: <span className="w-2 h-2 rounded-full bg-emerald-400" />,                      color: 'text-emerald-400' },
    saving:  { label: 'Saving…',           icon: <Loader2 size={12} className="animate-spin text-slate-400" />,                 color: 'text-slate-400'  },
    unsaved: { label: 'Unsaved changes',   icon: <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />,          color: 'text-amber-400'  },
    error:   { label: 'Save failed',       icon: <CloudOff size={13} className="text-red-400" />,                               color: 'text-red-400'    },
  }
  const sync = syncDisplay[syncState]

  return (
    <div className="flex flex-col h-full overflow-hidden bg-[#f8f9fa]">
      <style dangerouslySetInnerHTML={{ __html: EDITOR_STYLES }} />

      {/* ── Top bar ───────────────────────────────────────────────────────────── */}
      <div className="shrink-0 bg-white border-b border-slate-200">

        {/* Row 1: navigation + title + actions. AppNavbar (the global header) hides
            itself on this route from `md` up, so from `md` this row is the sole
            header — the "Documents /" breadcrumb below takes over its job; the plain
            back-chevron stays for mobile, where AppNavbar's own breadcrumb is still
            showing above this row. */}
        <div className="h-12 flex items-center px-4 gap-2">
          <button
            onClick={() => { void flushPendingSave(); navigate('/app/library') }}
            title="Back to Library"
            className="md:hidden w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors shrink-0"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            onClick={async () => { await flushPendingSave(); navigate('/app/library') }}
            className="hidden md:inline text-[15px] font-medium text-slate-400 hover:text-slate-600 hover:underline transition-colors shrink-0"
          >
            Documents
          </button>
          <span className="hidden md:inline text-[15px] text-slate-300 shrink-0">/</span>
          <button
            onClick={() => void handleNewDocument()}
            disabled={creatingNew}
            title="New document"
            className="flex items-center gap-1 h-7 px-2.5 rounded-lg text-[12px] text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors border border-slate-200 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <FilePlus size={13} /> New
          </button>

          {/* Title */}
          {titleEditing ? (
            <input
              autoFocus value={docTitle}
              onChange={e => setDocTitle(e.target.value)}
              onBlur={handleTitleSave}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') handleTitleSave() }}
              className="text-[15px] font-semibold text-slate-800 outline-none border-b border-slate-300 bg-transparent px-0.5 min-w-0 max-w-[220px]"
            />
          ) : resolvedTitle.breadcrumbTitle === null ? (
            <span
              className="inline-block h-4 w-32 rounded bg-slate-200 animate-pulse"
              aria-label="Loading document title"
            />
          ) : (
            <button onClick={() => setTitleEditing(true)} className="text-[15px] font-semibold text-slate-800 hover:text-slate-900 truncate max-w-[220px]">
              {resolvedTitle.breadcrumbTitle}
            </button>
          )}

          {/* Sync */}
          <div className={cn('flex items-center gap-1 text-[12px] font-medium shrink-0', sync.color)}>
            {sync.icon} {sync.label}
          </div>
          <RecordingIndicator documentId={documentId} onRecordingChange={onRecordingChange} />

          <div className="flex-1" />

          {/* Word count */}
          <span className="text-[12px] text-slate-400 shrink-0">{wordCount.toLocaleString()} words</span>

          {/* Export */}
          <DownloadMenu
            busyFormat={busyFormat}
            disabled={downloadDisabled}
            disabledReason="Nothing to download yet — this document is empty"
            onDownload={handleDownload}
          />

          {/* AI actions (prompt #5, Phase A) — one primary purple action ("Write with AI", the
              full generation wizard) and one secondary action ("Review", renamed from "Review
              On" since it runs once and shows results rather than toggling a persistent state).
              No orange/cyan — only one primary color per canvas. "Continue writing" (the old
              standalone "Write On" button, confirmed via discovery to be a direct continue-the-
              document call, not a dialog) moves into the small dropdown below instead of staying
              a third header button. */}
          <div className="relative flex shrink-0">
            <button
              onClick={handleOpenWriteAiModal}
              title="Write with AI — generate a new section or full draft from a prompt"
              className="flex items-center gap-1.5 pl-3 pr-2.5 py-1.5 rounded-l-full bg-purple-600 hover:bg-purple-700 text-white text-[12px] font-medium transition-colors"
            >
              Write with AI
            </button>
            <button
              onClick={() => setWriteAiMenuOpen(v => !v)}
              aria-label="More AI actions"
              aria-haspopup="menu"
              aria-expanded={writeAiMenuOpen}
              className="flex items-center justify-center px-1.5 rounded-r-full bg-purple-600 hover:bg-purple-700 text-white border-l border-purple-500/50 transition-colors"
            >
              <ChevronDown size={12} className={cn('transition-transform', writeAiMenuOpen && 'rotate-180')} />
            </button>
            {writeAiMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setWriteAiMenuOpen(false)} />
                <div className="absolute right-0 top-full mt-1 w-52 bg-white border border-slate-200 rounded-xl shadow-xl z-20 py-1 overflow-hidden">
                  <button
                    onClick={() => { setWriteAiMenuOpen(false); void handleWriteOn() }}
                    disabled={writeOnLoading}
                    title="Continue writing — extends the document from where it currently ends"
                    className="flex items-center gap-2 w-full px-3 py-2 text-left text-[12px] text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
                  >
                    {writeOnLoading ? <Loader2 size={12} className="animate-spin" /> : null}
                    Continue writing
                  </button>
                </div>
              </>
            )}
          </div>
          <button
            onClick={handleReviewOn}
            disabled={reviewLoading}
            title="Review — get AI feedback on this document"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50 text-[12px] font-medium transition-colors shrink-0 disabled:opacity-60"
          >
            {reviewLoading ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle size={12} />} Review
          </button>

          {/* AppNavbar hides its own AccountMenu on this route from `md` up (see above) —
              render it here instead so desktop doesn't lose plan badge / avatar access.
              Mobile keeps using AppNavbar's copy, which is still fully visible there. */}
          <div className="hidden md:block shrink-0 pl-1">
            <AccountMenu />
          </div>
        </div>

        {/* Row 2: menu bar */}
        <div className="h-8 flex items-center px-4 gap-0.5 border-t border-slate-100">
          {/* File */}
          <div className="relative">
            <button onClick={() => setFileMenuOpen(v => !v)}
              className="h-7 px-2.5 rounded text-[12px] text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors">
              File
            </button>
            {fileMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setFileMenuOpen(false)} />
                <div className="absolute left-0 top-full mt-0.5 w-52 bg-white border border-slate-200 rounded-xl shadow-xl z-20 py-1 overflow-hidden">
                  {[
                    { label: 'New document',  shortcut: '',       action: () => { setFileMenuOpen(false); handleNewDocument() },                                                                          icon: <FilePlus size={13} /> },
                    { label: 'Save now',       shortcut: 'Ctrl+S', action: () => { setFileMenuOpen(false); if (editor) save(JSON.stringify(editor.getJSON())) },                                          icon: <Cloud size={13} /> },
                    ...(downloadDisabled || busyFormat ? [] : [
                      { label: 'Download as Word', shortcut: '', action: () => { setFileMenuOpen(false); handleDownload('docx') }, icon: <Download size={13} /> },
                      { label: 'Download as PDF', shortcut: '', action: () => { setFileMenuOpen(false); handleDownload('pdf') }, icon: <Download size={13} /> },
                    ]),
                    { label: 'Go to Library', shortcut: '',       action: () => { setFileMenuOpen(false); if (editor && syncState === 'unsaved') save(JSON.stringify(editor.getJSON())); navigate('/app/library') }, icon: <ChevronLeft size={13} /> },
                  ].map(({ label, shortcut, action, icon }) => (
                    <button key={label} onClick={action}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors">
                      <span className="text-slate-400">{icon}</span>
                      <span className="flex-1 text-left">{label}</span>
                      {shortcut && <span className="text-[11px] text-slate-400">{shortcut}</span>}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {['Edit', 'View', 'Insert', 'Format', 'Tools'].map(item => (
            <button key={item} onClick={() => toast(`${item} menu — coming soon`)}
              className="h-7 px-2.5 rounded text-[12px] text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors">
              {item}
            </button>
          ))}
        </div>

        {/* Row 3: formatting toolbar */}
        {editor && (
          <div className="h-9 flex items-center px-4 gap-0.5 border-t border-slate-100 overflow-x-auto">
            <TBtn onClick={() => editor.chain().focus().undo().run()} title="Undo" disabled={!editor.can().undo()}><Undo size={14} /></TBtn>
            <TBtn onClick={() => editor.chain().focus().redo().run()} title="Redo" disabled={!editor.can().redo()}><Redo size={14} /></TBtn>
            <TDivider />

            {/* Heading style */}
            <select
              value={editor.isActive('heading', { level: 1 }) ? '1' : editor.isActive('heading', { level: 2 }) ? '2' : editor.isActive('heading', { level: 3 }) ? '3' : '0'}
              onChange={e => {
                const l = parseInt(e.target.value)
                if (l === 0) editor.chain().focus().setParagraph().run()
                else editor.chain().focus().setHeading({ level: l as 1|2|3 }).run()
              }}
              className="h-7 pl-2 pr-6 rounded text-[12px] text-slate-600 hover:bg-slate-100 outline-none border border-transparent hover:border-slate-200 appearance-none bg-white cursor-pointer"
            >
              <option value="0">Normal text</option>
              <option value="1">Heading 1</option>
              <option value="2">Heading 2</option>
              <option value="3">Heading 3</option>
            </select>
            <TDivider />

            {/* Font family */}
            <select
              value={editor.getAttributes('textStyle').fontFamily || ''}
              onChange={e => {
                const v = e.target.value
                if (!v) editor.chain().focus().unsetFontFamily().run()
                else editor.chain().focus().setFontFamily(v).run()
              }}
              className="h-7 pl-2 pr-6 rounded text-[12px] text-slate-600 hover:bg-slate-100 outline-none border border-transparent hover:border-slate-200 appearance-none bg-white cursor-pointer w-[92px]"
            >
              <option value="">Arial</option>
              <option value="'Times New Roman', serif">Times New Roman</option>
              <option value="Georgia, serif">Georgia</option>
              <option value="'Courier New', monospace">Courier New</option>
              <option value="Verdana, sans-serif">Verdana</option>
              <option value="Calibri, sans-serif">Calibri</option>
            </select>

            {/* Font size */}
            <select
              value={editor.getAttributes('textStyle').fontSize || ''}
              onChange={e => {
                const v = e.target.value
                if (!v) editor.chain().focus().setMark('textStyle', { fontSize: null }).run()
                else editor.chain().focus().setMark('textStyle', { fontSize: v }).run()
              }}
              className="h-7 pl-2 pr-5 rounded text-[12px] text-slate-600 hover:bg-slate-100 outline-none border border-transparent hover:border-slate-200 appearance-none bg-white cursor-pointer w-[52px]"
            >
              <option value="">11</option>
              {[8, 9, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36].map(s => (
                <option key={s} value={`${s}pt`}>{s}</option>
              ))}
            </select>
            <TDivider />

            <TBtn onClick={() => editor.chain().focus().toggleBold().run()}      active={editor.isActive('bold')}      title="Bold (Ctrl+B)"><Bold size={14} /></TBtn>
            <TBtn onClick={() => editor.chain().focus().toggleItalic().run()}    active={editor.isActive('italic')}    title="Italic (Ctrl+I)"><Italic size={14} /></TBtn>
            <TBtn onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive('underline')} title="Underline (Ctrl+U)"><UnderlineIcon size={14} /></TBtn>
            <TBtn onClick={() => editor.chain().focus().toggleStrike().run()}    active={editor.isActive('strike')}    title="Strikethrough"><Strikethrough size={14} /></TBtn>
            <TDivider />

            <ColorMenu
              open={colorMenuOpen}
              onToggle={() => { setColorMenuOpen(v => !v); setMarkMenuOpen(false) }}
              onClose={() => setColorMenuOpen(false)}
              colors={TEXT_COLORS}
              onPick={c => editor.chain().focus().setColor(c).run()}
              onClear={() => editor.chain().focus().unsetColor().run()}
              icon={<Palette size={14} />}
              title="Text color"
              swatch={editor.getAttributes('textStyle').color || '#1a1a1a'}
            />
            <ColorMenu
              open={markMenuOpen}
              onToggle={() => { setMarkMenuOpen(v => !v); setColorMenuOpen(false) }}
              onClose={() => setMarkMenuOpen(false)}
              colors={HIGHLIGHT_COLORS}
              onPick={c => editor.chain().focus().toggleHighlight({ color: c }).run()}
              onClear={() => editor.chain().focus().unsetHighlight().run()}
              icon={<Highlighter size={14} />}
              title="Highlight"
              swatch={editor.isActive('highlight') ? (editor.getAttributes('highlight').color || '#fef08a') : 'transparent'}
            />
            <TDivider />

            <TBtn onClick={() => editor.chain().focus().setTextAlign('left').run()}    active={editor.isActive({ textAlign: 'left' })}    title="Align left"><AlignLeft size={14} /></TBtn>
            <TBtn onClick={() => editor.chain().focus().setTextAlign('center').run()}  active={editor.isActive({ textAlign: 'center' })}  title="Align center"><AlignCenter size={14} /></TBtn>
            <TBtn onClick={() => editor.chain().focus().setTextAlign('right').run()}   active={editor.isActive({ textAlign: 'right' })}   title="Align right"><AlignRight size={14} /></TBtn>
            <TBtn onClick={() => editor.chain().focus().setTextAlign('justify').run()} active={editor.isActive({ textAlign: 'justify' })} title="Justify"><AlignJustify size={14} /></TBtn>
            <TDivider />

            <TBtn onClick={() => editor.chain().focus().toggleBulletList().run()}  active={editor.isActive('bulletList')}  title="Bullet list"><List size={14} /></TBtn>
            <TBtn onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')} title="Numbered list"><ListOrdered size={14} /></TBtn>
            <TDivider />

            <TBtn
              onClick={() => {
                if (editor.isActive('link')) { editor.chain().focus().unsetLink().run(); return }
                const url = window.prompt('Link URL')
                if (url) editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
              }}
              active={editor.isActive('link')}
              title={editor.isActive('link') ? 'Remove link' : 'Insert link'}
            ><LinkIcon size={14} /></TBtn>
            <div className="relative">
              <TBtn onClick={() => setImageMenuOpen(v => !v)} active={imageMenuOpen} title="Insert image"><ImageIcon size={14} /></TBtn>
              {imageMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setImageMenuOpen(false)} />
                  <div className="absolute left-0 top-full mt-1 w-48 bg-white border border-slate-200 rounded-xl shadow-xl z-20 py-1 overflow-hidden">
                    <button
                      onClick={() => { setImageMenuOpen(false); fileInputRef.current?.click() }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors"
                    >
                      <Upload size={13} className="text-slate-400" />
                      Upload from computer
                    </button>
                    <button
                      onClick={() => {
                        setImageMenuOpen(false)
                        const url = window.prompt('Image URL')
                        if (url) editor.chain().focus().setImage({ src: url }).run()
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors"
                    >
                      <Globe size={13} className="text-slate-400" />
                      By URL
                    </button>
                  </div>
                </>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={e => { handleImageFile(e.target.files?.[0]); e.target.value = '' }}
            />
            <TBtn onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()} title="Clear formatting"><RemoveFormatting size={14} /></TBtn>
            <TDivider />
            <TBtn onClick={() => editor.chain().focus().setHorizontalRule().run()} title="Horizontal rule"><Minus size={14} /></TBtn>

            <div className="ml-auto flex items-center gap-1">
              {/* Citation style selector */}
              <div className="relative">
                <button
                  onClick={() => setStyleMenuOpen(v => !v)}
                  className="flex items-center gap-1 h-7 px-2 rounded text-[12px] text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors border border-slate-200"
                >
                  {FORMAT_LABELS[citationStyle]} <ChevronDown size={11} />
                </button>
                {styleMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setStyleMenuOpen(false)} />
                    <div className="absolute right-0 top-full mt-0.5 w-32 bg-white border border-slate-200 rounded-xl shadow-xl z-20 py-1 overflow-hidden">
                      {FORMAT_STYLES.map(s => (
                        <button key={s} onClick={() => handleCitationStyleChange(s)}
                          className={cn('w-full text-left px-3 py-1.5 text-[12px] transition-colors',
                            s === citationStyle ? 'text-violet-600 bg-violet-50 font-medium' : 'text-slate-600 hover:bg-slate-50')}>
                          {FORMAT_LABELS[s]}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Cite button */}
              <button
                onClick={() => setShowCitePanel(v => !v)}
                className={cn(
                  'flex items-center gap-1 h-7 px-2.5 rounded text-[12px] font-medium transition-colors',
                  showCitePanel
                    ? 'bg-violet-600 text-white'
                    : 'text-violet-600 bg-violet-50 hover:bg-violet-100 border border-violet-200',
                )}
              >
                <Quote size={13} /> Cite
              </button>

              {/* Outline toggle */}
              <button
                onClick={() => setShowOutline(v => !v)}
                className={cn('h-7 px-2 rounded flex items-center gap-1 text-[12px] transition-colors', showOutline ? 'bg-slate-100 text-slate-800' : 'text-slate-500 hover:bg-slate-100')}
              >
                <PanelLeft size={14} /> Outline
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Body: outline + canvas + cite panel ──────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden">

        {/* Outline */}
        {showOutline && (
          <div className="hidden md:block bg-white border-r border-slate-200 overflow-y-auto py-4 px-3 w-48 shrink-0">
            <p className="text-[10px] text-slate-400 uppercase tracking-widest font-semibold mb-3 px-2">Outline</p>
            {headings.length === 0 ? (
              <p className="text-[12px] text-slate-400 px-2">Add headings to create an outline.</p>
            ) : (
              <div className="space-y-0.5">
                {headings.map((h, i) => (
                  <p key={i} style={{ paddingLeft: `${(h.level - 1) * 12}px` }}
                    className="text-[12px] text-slate-600 hover:text-slate-900 py-1 px-2 rounded hover:bg-slate-100 cursor-pointer truncate transition-colors">
                    {h.text}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Scrollable paper canvas. On 2xl screens it leaves a column for the section-by-section writing panel (420px + 16px margin + 16px gap) so the paper is not hidden under it. */}
        <div className={`flex-1 overflow-y-auto flex flex-col items-center py-8 px-4 bg-[#f0f2f5] transition-[padding] duration-200 ${coWriteSession && coWriteOpen ? '2xl:pr-[452px]' : ''}`}>
          {/* Ruler */}
          <div className="w-[1000px] max-w-full h-6 bg-white border-x border-t border-slate-200 rounded-t-sm flex items-center px-24 shrink-0">
            <div className="flex-1 border-t border-slate-300 relative">
              {[0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7].map(v => (
                <span key={v} style={{ left: `${(v / 8.33) * 100}%` }}
                  className="absolute -top-3 -translate-x-1/2 text-[9px] text-slate-400 select-none">{v}</span>
              ))}
            </div>
          </div>

          {/* Paper */}
          <div
            className="tiptap-paper w-[1000px] max-w-full bg-white shadow-lg border-x border-slate-200"
            style={{ padding: '96px 96px 60px' }}
          >
            {(checkingDraft || uncheckedDraft) && (
              <div role="note" data-testid="unchecked-draft-notice" className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-950">
                <span className="font-semibold">{checkingDraft ? 'Unchecked draft. ' : 'Citations not fully checked. '}</span>
                {checkingDraft ? CHECKING_BANNER : UNCHECKED_DRAFT_MESSAGE}
              </div>
            )}
            <EditorContent editor={editor} />

            {/* References section — auto-generated */}
            {citedRefs.length > 0 && (
              <div className="mt-12 pt-6 border-t border-slate-200">
                <h2 className="text-[14pt] font-bold text-slate-900 mb-4">REFERENCES</h2>
                <ol className="space-y-2 text-[10pt] text-slate-700 leading-relaxed list-decimal pl-5">
                  {citedRefs.map((cit) => (
                    <li key={cit.id} className="pl-1">
                      <span>{formatEssayReferenceListEntry(cit, essayStyle(citationStyle), sourceOrder(editor!.state.doc).indexOf(cit.id))}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>

          <div className="h-16" />
        </div>

        {/* Citation panel */}
        {showCitePanel && (
          <CitePicker
            citations={citations}
            style={citationStyle}
            onInsert={insertCitation}
            onInsertSaved={insertSavedSource}
            onClose={() => setShowCitePanel(false)}
          />
        )}
      </div>

      <EssayCitationPopover editor={editor} style={citationStyle} />

      {coWriteSession && (
        <>
          <EssayCoWritePanel key={coWriteSession.sessionId} session={coWriteSession} open={coWriteOpen} editor={editor} onInsertHtml={coWriteInsert}
            onFinish={coWriteFinish} onClose={() => setCoWriteOpen(false)} />
          {!coWriteOpen && (
            <button type="button" onClick={() => setCoWriteOpen(true)}
              className="fixed bottom-6 right-6 z-40 rounded-full bg-purple-accent px-4 py-2.5 text-[13px] font-semibold text-white shadow-xl hover:bg-purple-deep">
              Continue writing with AI
            </button>
          )}
        </>
      )}

      {recovering && !aiBusy.busy && (
        <div role="status" className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-purple-200 bg-white px-4 py-3 text-[13px] text-slate-700 shadow-xl">
          <span className="h-2 w-2 animate-pulse rounded-full bg-purple-accent" />
          <span>{recovering}{checkingDraft ? ' The draft shown is not checked yet.' : ''}</span>
        </div>
      )}
      {aiWritingFailure?.documentId === documentId && aiWritingFailure && !aiBusy.busy && !showWriteAiModal && (
        <div role="alert" className="fixed bottom-6 left-1/2 z-40 w-[min(90vw,42rem)] -translate-x-1/2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-950 shadow-xl">
          <p className="font-semibold">Writing did not finish</p>
          <p className="mt-1">{aiWritingFailure.message}</p>
          <button type="button" onClick={() => setShowWriteAiModal(true)} className="mt-2 font-semibold underline">Review details and retry</button>
        </div>
      )}
      {aiBusy.busy && !showWriteAiModal && (
        <div role="status" className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-purple-200 bg-white px-4 py-3 text-[13px] text-slate-700 shadow-xl">
          <span className="h-2 w-2 animate-pulse rounded-full bg-purple-accent" />
          <span>{checkingDraft ? CHECKING_BANNER : `${aiBusy.label} Keep this page open.`}</span>
          <button type="button" onClick={() => setShowWriteAiModal(true)} className="font-semibold text-purple-text hover:underline">Show progress</button>
        </div>
      )}
      {confirmDialog}
      {editor && <ResearchPaperRecovery documentId={documentId} busy={aiBusy.busy} onRecovered={async (result, style) => {
        if (!editor.isEmpty && !(await ask({ title: 'Replace this document?', message: 'The recovered research paper will replace the current document.', confirmLabel: 'Replace document', cancelLabel: 'Keep current', tone: 'warning' }))) return false
        handleAiGeneratedRef.current(result, style)
        return true
      }} />}
      <WriteWithAiModal
        isOpen={showWriteAiModal}
        onClose={() => setShowWriteAiModal(false)}
        onGenerated={handleAiGenerated}
        onDraftReady={handleAiGenerated}
        onFailure={message => setAiWritingFailure({ documentId, message })}
        onBusyChange={handleAiBusyChange}
        excludeDocumentId={documentId}
        initialTopic={draftPrefill?.topic}
        initialDocumentType={draftPrefill?.documentType}
        initialThesisChapter={draftPrefill?.thesisChapter}
        initialCitationStyle={draftPrefill?.citationStyle}
        initialQuestionHints={draftPrefill?.questionHints}
        initialEssayTypeSuggestion={draftPrefill?.essayTypeSuggestion}
      />
      <ReviewResultsModal
        isOpen={showReviewModal}
        onClose={() => setShowReviewModal(false)}
        result={reviewResult}
      />
    </div>
  )
}
