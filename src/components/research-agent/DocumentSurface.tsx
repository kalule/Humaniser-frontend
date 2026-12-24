import { forwardRef, useEffect, useImperativeHandle, useMemo, useReducer, useRef, useState } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { MINIMAL_INTERACTION } from '../../config/features'
import StarterKit from '@tiptap/starter-kit'
import TextAlign from '@tiptap/extension-text-align'
import Placeholder from '@tiptap/extension-placeholder'
import TiptapImage from '@tiptap/extension-image'
import { TableKit } from '@tiptap/extension-table'
import { Markdown } from 'tiptap-markdown'
import {
  Bold, Italic, Underline as UnderlineIcon, Strikethrough,
  ChevronDown, Link as LinkIcon,
  List, ListOrdered, Quote,
  AlignLeft, AlignCenter, AlignRight, AlignJustify,
  Undo2, Redo2,
  PenLine, RotateCcw, Loader2,
  ShieldCheck, Upload, Globe, AlertTriangle, BookMarked, MoreHorizontal,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import { CREDIT_COSTS } from '../../config/creditCosts'
import { countBodyWords, splitTrailingReferences } from '../../lib/wordCount'
import { deriveSaveStatus, type SaveStatusKind } from '../../lib/saveStatus'
import type { ApprovalState } from '../../lib/approvalState'
import { ToolbarButton } from './ToolbarButton'
import { ApprovalStatus } from './ApprovalStatus'
import { SaveStatus } from './SaveStatus'
import { SectionGuidance } from './SectionGuidance'
import { SectionMetaChips } from './SectionMetaChips'
import type { SectionStatus, SectionImprovementState, CitationFixAction, CitationStyle, CitationFlag, FetchedLiterature } from '../../types/research'
import { IMPROVING_DETAIL, IMPROVING_LABEL, isImprovementActive } from '../../lib/sectionImprovement'
import type { ParsedReference } from '../../lib/citationFormat'
import {
  scanTextForCitations, resolveHitAgainstLiterature, resolveIeeeHit, findFlagForHit,
  type CitationHit, type ResolvedCitation,
} from '../../lib/citationMatch'
import { extractSurnamesFromAuthors } from '../../lib/citationFormat'
import { CitationPopover } from './CitationPopover'
import { useUiStore, type DocEditorFontSize } from '../../store/uiStore'
import toast from 'react-hot-toast'
import { AgentActivity } from '../proposal-agent/AgentActivityList'

const DOC_EDITOR_FONT_SIZES: DocEditorFontSize[] = [14, 16, 18]

interface DocumentSurfaceProps {
  sectionCode:       string
  sectionTitle:      string
  sectionDescription:string
  content:           string
  status:            SectionStatus | 'NotStarted'
  wordCount:         number
  aiDetectionScore?: number
  isGenerating:      boolean
  // Text streamed so far from ResearchController.StreamSectionDraft while isGenerating is true —
  // empty until the first SSE chunk arrives (or if the stream never connects), in which case the
  // skeleton below is shown instead. Not fed into the TipTap editor itself: `content` syncs into
  // the real editor only once generation finishes (see the content-sync effect's `isGenerating`
  // guard below), so a partial/invalid-Markdown mid-stream string never reaches TipTap's parser.
  streamingContent?: string
  isStalled?:        boolean
  isSaving:          boolean
  /** Save status shown in the header. Defaults to Saving…/Saved from `isSaving`. */
  saveStatus?:       SaveStatusKind
  onRetrySave?:      () => void
  /** Approval as the page derives it (approved text compared with the live text). Defaults to the section status. */
  approvalState?:    ApprovalState
  /** This section's word target, when it has one (shown as "229 / 250 words"). */
  wordTarget?:       number
  onOpenHistory?:    () => void
  onOpenEvidence?:   () => void
  hasContent:        boolean
  citationStyle:     CitationStyle
  literature:        FetchedLiterature[] | null   // null = not yet loaded
  bibliography:      ParsedReference[] | null      // null = not yet compiled (IEEE index source)
  citationFlags?:    CitationFlag[]                // open citation-integrity flags for this section
  // True while this section's claim-support citation check (OpenAlex + Claude comparison) is
  // still running in the background — see ResearchService.CitationsPendingVerification's own
  // doc comment. Deterministic checks (unresolved citations, bibliographic corrections) have
  // already run by the time this is ever true; only claim/journal/author mismatch flags can
  // still land after this clears.
  citationsPendingVerification?: boolean
  /** Background improvement of a draft saved early (citation fixes, sources, length); the draft is open meanwhile. */
  improvementState?: SectionImprovementState | null
  isUnderReferenced?: boolean
  citationTarget?: number
  resolvedCitationCount?: number
  // docs/OPEN_ITEMS.md #42 piece (b) — non-null only for a hardcoded, temporary set of known
  // (project, section) pairs; see ResearchService.MethodologyReviewAdvisory's own doc comment.
  methodologyReviewAdvisory?: string | null
  /** A thesis export stops on a missing citation; a proposal export does not. */
  isThesis?: boolean
  /** When set, the research agent's activity for this section is listed (nothing shows while the agent is off). */
  agentProjectId?: string
  onContentChange:   (content: string) => void
  /** Called once typing pauses, with the text to save. */
  onSave:            (content: string) => void
  onGenerate:        (wordCount: number) => void
  /** This section's share of the document length (for a proposal: src/data/proposalLengthBudget.ts). */
  sectionWordLimit:  number
  onRegenerate:      () => void
  onApprove:         () => void
  isApproving?:      boolean
  onCitationInserted?: (text: string) => void
  onRequestBibliography?: () => void
  // Opens the References drawer so the student can pick a source to insert — the drawer's own
  // "Insert" button already calls insertCitationAtCursor via the exposed ref; this just gives
  // the toolbar a real, already-working entry point instead of leaving citation insertion
  // discoverable only from the context-strip's separate "References" button (Research Agent UX
  // audit, 2026-10-03). Optional: if a caller doesn't pass it, the button simply doesn't render
  // rather than wiring to nothing.
  onOpenReferences?: () => void
  // Called (at most once per popover open) when a clicked citation resolves to "Unmatched" —
  // literature is only refetched on mount and after this section finishes generating, so a
  // source added to the project's pool any other way (background enrichment, a different
  // section's generation run) leaves an already-fetched `literature` array stale: the modal
  // shows "no matching source" even though the source exists server-side. This gives the popover
  // a chance to pick up the latest pool before settling on "genuinely unmatched".
  onRequestLiteratureRefresh?: () => void
  onResolveCitationGap?: () => void
  busyCitationFlagId?: string | null
  onRepairCitationFlag?: (flagId: string, action: CitationFixAction, replacementLiteratureId?: string) => void
  onRemoveCitationClaim?: (flagId: string) => void
  onDismissCitationFlag?: (flagId: string, reason?: string) => void
  onChooseCitationSource?: (flagId: string, literatureId: string) => void
}

export interface DocumentSurfaceHandle {
  insertCitationAtCursor: (text: string) => void
}

function getChapterLabel(code: string): string {
  const n = parseInt(code.split('.')[0], 10)
  return isNaN(n) ? '' : `Chapter ${n}`
}

// ── Citation flash extension ─────────────────────────────────────────────────
// Purely visual decoration for the "just inserted this citation" flash. Deliberately
// NOT a real text selection: if the flash held an actual selection, a keystroke during
// the ~700ms window would replace the inserted citation instead of typing after it.
// Decorations never touch document content, so the plain-text sync via getText() is
// unaffected regardless of when flashRange()/clearFlash() fire.
const citationFlashKey = new PluginKey('citationFlash')

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    citationFlash: {
      flashRange: (range: { from: number; to: number }) => ReturnType
      clearFlash: () => ReturnType
    }
  }
  // tiptap-markdown's own .d.ts doesn't augment Storage — added here so
  // editor.storage.markdown.getMarkdown() below is typed.
  interface Storage {
    markdown: { getMarkdown(): string }
  }
}

const CitationFlash = Extension.create({
  name: 'citationFlash',
  addCommands() {
    return {
      flashRange: (range: { from: number; to: number }) => ({ dispatch, state }) => {
        if (dispatch) dispatch(state.tr.setMeta(citationFlashKey, { range }))
        return true
      },
      clearFlash: () => ({ dispatch, state }) => {
        if (dispatch) dispatch(state.tr.setMeta(citationFlashKey, { range: null }))
        return true
      },
    }
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: citationFlashKey,
        state: {
          init: () => ({ range: null as { from: number; to: number } | null }),
          apply(tr, value) {
            const meta = tr.getMeta(citationFlashKey)
            if (meta !== undefined) return meta
            if (!tr.docChanged || !value.range) return value
            return { range: { from: tr.mapping.map(value.range.from), to: tr.mapping.map(value.range.to) } }
          },
        },
        props: {
          decorations(state) {
            const { range } = citationFlashKey.getState(state) as { range: { from: number; to: number } | null }
            if (!range) return DecorationSet.empty
            return DecorationSet.create(state.doc, [
              Decoration.inline(range.from, range.to, { class: 'citation-flash-highlight' }),
            ])
          },
        },
      }),
    ]
  },
})

// ── Citation click detection ─────────────────────────────────────────────────
// Decorates citation-shaped text (see scanTextForCitations) as clickable spans.
// Reads live style/data through a ref rather than TipTap options so DocumentSurface
// can update it every render without recreating the extension/editor; callers must
// dispatch a transaction after mutating the ref for decorations() to recompute.
interface CitationLinkData {
  style:            CitationStyle
  knownMlaSurnames: Set<string>
  literature:       FetchedLiterature[]
  bibliography:     ParsedReference[]
  citationFlags:    CitationFlag[]
  referenceList:    string
}

const citationLinkKey = new PluginKey('citationLink')

const CitationLink = Extension.create<{ dataRef: { current: CitationLinkData } }>({
  name: 'citationLink',
  addOptions() {
    return {
      dataRef: {
        current: {
          style: 'apa7' as CitationStyle, knownMlaSurnames: new Set<string>(),
          literature: [], bibliography: [], citationFlags: [], referenceList: '',
        },
      },
    }
  },
  addProseMirrorPlugins() {
    const { dataRef } = this.options
    return [
      new Plugin({
        key: citationLinkKey,
        props: {
          decorations(state) {
            const { style, knownMlaSurnames, literature, bibliography, citationFlags, referenceList } = dataRef.current
            const decos: Decoration[] = []
            state.doc.descendants((node, pos) => {
              if (!node.isText || !node.text) return
              for (const hit of scanTextForCitations(node.text, style, knownMlaSurnames)) {
                // Only resolve to check for a citation-integrity flag when there are flags to
                // find at all — skips the resolve cost entirely for sections with none.
                const resolvedList = citationFlags.length === 0 ? null
                  : style === 'ieee'
                    ? (() => { const r = resolveIeeeHit(hit, bibliography, literature); return r ? [r] : null })()
                    : resolveHitAgainstLiterature(hit, style, literature, referenceList)
                const flagged = resolvedList?.some(resolved => resolved.matchedSource
                  && citationFlags.some(f => f.status === 'Open' && f.doi.toLowerCase() === (resolved.doi ?? '').toLowerCase()))

                decos.push(Decoration.inline(pos + hit.from, pos + hit.to, {
                  class: flagged ? 'citation-ref citation-ref--flagged' : 'citation-ref',
                  'data-citation-inner': hit.inner,
                }))
              }
            })
            return DecorationSet.create(state.doc, decos)
          },
        },
      }),
    ]
  },
})

// No margin of its own — spacing comes from the toolbar row's flex `gap`,
// same as between any two buttons, so it isn't double-spaced against them.
function TDivider() {
  return <div className="w-px h-6 bg-slate-200 shrink-0" />
}

// AI generation sometimes prepends a redundant "# Section Title" heading line
// despite the prompt instructing prose only — the backend already strips this
// for .docx export (see ResearchService.StripLeadingHeadings). Mirrored here so
// the live editor doesn't show a heading that duplicates the card header title
// above it, and so a subsequent auto-save drops it from storage too.
function stripLeadingHeadingLines(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  let i = 0
  while (i < lines.length) {
    if (lines[i].trimStart().startsWith('#')) {
      i++
      while (i < lines.length && lines[i].trim() === '') i++
    } else break
  }
  return lines.slice(i).join('\n').replace(/^\n+/, '')
}

// ── Component ───────────────────────────────────────────────────────────────

export const DocumentSurface = forwardRef<DocumentSurfaceHandle, DocumentSurfaceProps>(function DocumentSurface({
  sectionCode,
  sectionTitle,
  sectionDescription,
  content,
  status,
  wordCount: _wordCount,
  aiDetectionScore,
  isGenerating,
  streamingContent,
  isStalled,
  isSaving,
  saveStatus: saveStatusProp,
  onRetrySave,
  approvalState: approvalStateProp,
  wordTarget,
  onOpenHistory,
  onOpenEvidence,
  hasContent,
  citationStyle,
  literature,
  bibliography,
  citationFlags,
  citationsPendingVerification,
  improvementState,
  isUnderReferenced,
  citationTarget,
  resolvedCitationCount,
  methodologyReviewAdvisory,
  isThesis = false,
  agentProjectId,
  onContentChange,
  onSave,
  onGenerate,
  sectionWordLimit,
  onRegenerate,
  onApprove,
  isApproving = false,
  onCitationInserted,
  onRequestBibliography,
  onOpenReferences,
  onRequestLiteratureRefresh,
  onResolveCitationGap,
  busyCitationFlagId,
  onRepairCitationFlag,
  onRemoveCitationClaim,
  onDismissCitationFlag,
  onChooseCitationSource,
}, ref) {
  const docEditorFontSize    = useUiStore(s => s.docEditorFontSize)
  const setDocEditorFontSize = useUiStore(s => s.setDocEditorFontSize)
  const saveTimerRef       = useRef<ReturnType<typeof setTimeout>>()
  // Suppresses onUpdate callbacks that originate from programmatic editor mutations
  // (setContent, setEditable) so they are never mistaken for user keystrokes.
  const isProgrammatic     = useRef(false)
  // TipTap v3 compares ALL options on every re-render via its internal onRender effect,
  // and calls setOptions (→ view.updateState) when any option value changes. Locking the
  // initial content via useRef makes compareOptions always see the same value so TipTap
  // never calls setOptions for content changes. Our sync effect below owns all updates.
  const initialContent     = useRef(stripLeadingHeadingLines(content))
  // The text each editor instance already holds, so the sync effect below only calls setContent for text
  // that came from somewhere else. Compared against the raw `content` prop (pre-strip). A new instance
  // (a remount) starts from `mountContent`, the text it was created with.
  const mountContent       = useRef(content)
  const heldContent        = useRef<{ editor: unknown; content: string }>({ editor: null, content })
  // Text this editor emitted that the parent has not handed back yet: a render that is one key behind must
  // not be mistaken for new content either.
  const awaitingEcho       = useRef(new Set<string>())
  // Stable ref so CitationLink's decorations() (created once, at editor init) always
  // reads the latest style/known-surnames/literature/flags — see the CitationLink doc comment above.
  const citationLinkDataRef = useRef<CitationLinkData>({
    style: citationStyle, knownMlaSurnames: new Set(),
    literature: [], bibliography: [], citationFlags: [], referenceList: '',
  })

  const editor = useEditor({
    extensions: [
      StarterKit,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({
        placeholder: 'Press / for commands, or start writing here…',
        emptyEditorClass: 'tiptap-is-empty',
      }),
      CitationFlash,
      CitationLink.configure({ dataRef: citationLinkDataRef }),
      // allowBase64: the embedded data-URI images this app inserts (see
      // handleImageFile below) get stripped by the default parse rule
      // (`img[src]:not([src^="data:"])`) every time content round-trips
      // through the Markdown extension's HTML re-parse.
      TiptapImage.configure({ allowBase64: true }),
      // GFM Markdown tables (`| Col | Col |` + `|---|---|` separator row) are valid CommonMark-
      // adjacent syntax that markdown-it (tiptap-markdown's underlying parser) already renders
      // correctly into real <table>/<tr>/<th>/<td> HTML — but without this extension the editor's
      // own ProseMirror schema has no node type to hold that HTML back into, so it silently
      // collapsed into flattened, delimiter-less text (every generated Section 5.7 "Study
      // Variables" table hit exactly this). tiptap-markdown ships its own markdown serialize/parse
      // rule for a node literally named "table" (see its src/extensions/nodes/table.js) and
      // matches it onto whichever extension the app registers under that name — so no extra glue
      // code is needed here beyond registering TableKit. resizable: false — keeps this the plain
      // read/generate/edit table AI content arrives as, not a spreadsheet-editing surface; add
      // column resize UI only if a real need for it shows up.
      TableKit.configure({ table: { resizable: false } }),
      // Serializes/parses editor content as Markdown instead of HTML — matches the
      // backend's existing convention (ProjectSection.Content is fed straight into
      // Pandoc for .docx export and into LLM prompts as Markdown; see
      // ResearchService.StripLeadingHeadings). `html: false` keeps marks without a
      // Markdown equivalent (e.g. underline) from round-tripping as raw HTML.
      // `breaks: true` matches legacy plain-text content's convention of a bare
      // newline as a line break within a paragraph, not a new paragraph.
      Markdown.configure({ html: false, breaks: true, transformCopiedText: false }),
    ],
    content: initialContent.current,
    editable: !isGenerating,
    onUpdate: ({ editor }) => {
      if (isProgrammatic.current) return
      const markdown = editor.storage.markdown.getMarkdown()
      heldContent.current = { editor, content: markdown }
      awaitingEcho.current.add(markdown)
      onContentChange(markdown)
      clearTimeout(saveTimerRef.current)
      // The text goes with the call: this closure is from the render before the key was typed, so the
      // parent's own copy of the text is one edit behind here.
      saveTimerRef.current = setTimeout(() => onSave(markdown), 1000)
    },
  })

  // Sync external content into editor (e.g. after AI generation, tab switch).
  // `editor` must be in deps: if TipTap initializes after `content` has already
  // updated to the generated value, this effect needs to re-run when it becomes ready.
  // We compare against `heldContent` (what we last pushed in, or the user last typed) rather than
  // `editor.storage.markdown.getMarkdown()` to avoid reserializing on every render. Pushing the user's
  // own text back re-parses the Markdown, which drops a trailing space and moves the caret (PS-01).
  // No cleanup: undoing the record here would make the first key after a load look like new content. A
  // StrictMode remount that creates a new editor is covered by keying the record on the instance.
  useEffect(() => {
    if (!editor || isGenerating) return
    const held = heldContent.current.editor === editor ? heldContent.current.content : mountContent.current
    if (content === held) {
      heldContent.current = { editor, content }
      awaitingEcho.current.clear()
      return
    }
    if (awaitingEcho.current.has(content)) return
    awaitingEcho.current.clear()
    heldContent.current = { editor, content }
    isProgrammatic.current = true
    editor.commands.setContent(stripLeadingHeadingLines(content), { emitUpdate: false })
    isProgrammatic.current = false
  }, [content, isGenerating, editor])

  // Sync editable state; wrap in isProgrammatic so any transaction TipTap dispatches
  // during setEditable is not mistaken for a user edit.
  useEffect(() => {
    if (!editor) return
    isProgrammatic.current = true
    editor.setEditable(!isGenerating)
    isProgrammatic.current = false
  }, [isGenerating, editor])

  // editor.can().undo()/redo() aren't reactive on their own — force a re-render on every
  // transaction so the toolbar buttons' disabled state stays in sync with history state.
  const [, forceRerender] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    if (!editor) return
    editor.on('transaction', forceRerender)
    return () => { editor.off('transaction', forceRerender) }
  }, [editor])
  const canUndo = editor?.can().undo() ?? false
  const canRedo = editor?.can().redo() ?? false
  const missingCitationCount = content.match(/\[\s*CITATION\s+NEEDED\s*\\?\]/gi)?.length ?? 0

  // ── Clickable citations ─────────────────────────────────────────────────────
  // MLA has no year marker, so decoration is gated on the surname actually
  // appearing in this project's literature — see scanTextForCitations.
  const knownMlaSurnames = useMemo(
    () => new Set((literature ?? []).map(l => extractSurnamesFromAuthors(l.authors)[0]).filter((s): s is string => !!s)),
    [literature],
  )

  const referenceList = useMemo(() => splitTrailingReferences(content.replace(/\r\n/g, '\n')).tail, [content])

  // Push the latest style/surnames/literature/flags into the ref CitationLink's decorations()
  // reads, then dispatch a no-op transaction so ProseMirror recomputes them immediately —
  // decorations() only re-runs on a new editor state, not on plain prop changes.
  useEffect(() => {
    citationLinkDataRef.current = {
      style: citationStyle, knownMlaSurnames,
      literature: literature ?? [], bibliography: bibliography ?? [], citationFlags: citationFlags ?? [], referenceList,
    }
    if (!editor) return
    isProgrammatic.current = true
    editor.view.dispatch(editor.state.tr.setMeta('citationDataRefresh', true))
    isProgrammatic.current = false
  }, [citationStyle, knownMlaSurnames, literature, bibliography, citationFlags, referenceList, editor])

  const [activeCitation, setActiveCitation] = useState<{
    hit:    CitationHit
    style:  CitationStyle
    anchor: { x: number; y: number }
  } | null>(null)

  // Decorated citation spans carry their matched text in data-citation-inner (see
  // CitationLink) — a plain DOM listener is simpler than ProseMirror's handleClick
  // here since we just need the element, not a hit-tested doc position.
  useEffect(() => {
    if (!editor) return
    const dom = editor.view.dom
    const handleClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest('[data-citation-inner]') as HTMLElement | null
      if (!el) return
      const inner = el.getAttribute('data-citation-inner')
      if (inner === null) return
      const from = editor.view.posAtDOM(el, 0)
      const to   = from + (el.textContent?.length ?? 0)
      const rect = el.getBoundingClientRect()
      setActiveCitation({
        hit:    { from, to, inner },
        style:  citationLinkDataRef.current.style,
        anchor: { x: rect.left, y: rect.bottom },
      })
      if (citationLinkDataRef.current.style === 'ieee' && !bibliography) onRequestBibliography?.()
    }
    dom.addEventListener('click', handleClick)
    return () => dom.removeEventListener('click', handleClick)
  }, [editor, bibliography, onRequestBibliography])

  // A clicked span can hold a grouped Harvard/APA citation ("(Alabi, 2020; Moodley, 2024)") —
  // resolveHitAgainstLiterature now resolves each `;`-separated clause independently, so this
  // is always a list (one entry for a single citation, several for a grouped one).
  const citationPopoverData: ResolvedCitation[] | 'loading' | null = (() => {
    if (!activeCitation) return null
    if (activeCitation.style === 'ieee') {
      if (!bibliography) return 'loading'
      const resolved = resolveIeeeHit(activeCitation.hit, bibliography, literature ?? [])
      return [resolved ?? { displayTitle: `[${activeCitation.hit.inner}]`, matchedSource: false }]
    }
    if (!literature) return 'loading'
    return resolveHitAgainstLiterature(activeCitation.hit, activeCitation.style, literature, referenceList)
      ?? [{ displayTitle: `(${activeCitation.hit.inner})`, matchedSource: false }]
  })()

  // A popover open on an Unmatched citation may just be looking at a stale `literature` array
  // (see onRequestLiteratureRefresh's own doc comment) rather than a genuinely absent source.
  // Ask the parent to refetch once per popover-open — keyed on the clicked span's position so
  // re-opening the same citation (e.g. after the refetch still leaves it unmatched) doesn't loop.
  const refreshedForCitationRef = useRef<number | null>(null)
  useEffect(() => {
    if (!activeCitation) { refreshedForCitationRef.current = null; return }
    if (citationPopoverData === 'loading' || !citationPopoverData) return
    if (refreshedForCitationRef.current === activeCitation.hit.from) return
    if (citationPopoverData.some(entry => !entry.matchedSource)) {
      refreshedForCitationRef.current = activeCitation.hit.from
      onRequestLiteratureRefresh?.()
    }
  }, [activeCitation, citationPopoverData, onRequestLiteratureRefresh])

  // Best-effort: when a resolved source carries an open integrity flag, surface it in the
  // popover next to that specific entry. Disambiguates by proximity when the same source is
  // cited more than once in this section (see findFlagForHit) using the text immediately
  // around the clicked occurrence. Indexed by position in citationPopoverData so a grouped
  // citation can show a flag on just the clause it belongs to.
  const activeCitationFlags: (CitationFlag | undefined)[] = (() => {
    if (!activeCitation || !editor || !citationFlags?.length) return []
    if (citationPopoverData === 'loading' || !citationPopoverData) return []
    const docSize = editor.state.doc.content.size
    const from = Math.max(0, activeCitation.hit.from - 300)
    const to   = Math.min(docSize, activeCitation.hit.to + 300)
    const surrounding = editor.state.doc.textBetween(from, to, ' ')
    return citationPopoverData.map(entry =>
      entry.matchedSource ? findFlagForHit(entry.doi, surrounding, citationFlags) : undefined)
  })()

  const handleRemoveCitation = () => {
    if (!editor || !activeCitation) return
    editor.chain().focus().deleteRange({ from: activeCitation.hit.from, to: activeCitation.hit.to }).run()
    setActiveCitation(null)
  }

  useImperativeHandle(ref, () => ({
    insertCitationAtCursor: (text: string) => {
      if (!editor) return
      const { selection, doc } = editor.state
      // A selection at/near doc start with no prior interaction reads as "never focused" —
      // fall back to appending at the end of the document rather than inserting at position 0.
      const untouched = selection.from <= 1 && selection.to <= 1
      const insertPos = untouched ? doc.content.size - 1 : selection.to
      const precedingChar = doc.textBetween(Math.max(0, insertPos - 1), insertPos)
      const insertText = (precedingChar && !/\s/.test(precedingChar) ? ' ' : '') + text

      editor.chain().focus().insertContentAt(insertPos, insertText).run()
      const to = insertPos + insertText.length
      editor.commands.flashRange({ from: insertPos, to })
      setTimeout(() => editor.commands.clearFlash(), 700)
      onCitationInserted?.(text)
    },
  }), [editor, onCitationInserted])

  const chapterLabel   = getChapterLabel(sectionCode)
  // Computed from the raw markdown `content` prop (not editor.getText()) so a trailing
  // "### References (N)" heading — a real Heading node once parsed into the editor, with
  // no surviving "#" markers in getText() — can still be detected and excluded. `content`
  // stays in sync with every keystroke via onContentChange, so this doesn't lag typing.
  const wordCount      = countBodyWords(content)
  const isApproved     = status === 'Approved'
  const approvalState: ApprovalState = approvalStateProp ?? (isApproved ? 'approved' : 'not_approved')
  const saveStatus: SaveStatusKind = saveStatusProp ?? deriveSaveStatus({ isSaving, isDirty: false, failed: false })
  const openFlags      = (citationFlags ?? []).filter(f =>
    f.status === 'Open' &&
    f.mismatchTypes.some(m =>
      m === 'ClaimContentMismatch' || m === 'ImplausibleYear' || m === 'UnresolvedCitation'
      || m === 'GeographicMismatch' || m === 'GeneralizationBeyondSample'
      || m === 'PopulationScopeViolation'
      // A reference-list line with no author/prose around it (see ResearchService's
      // ExtractAndResolveCitations) — the pre-approval signal that was missing entirely before
      // the 2026-08 "3.1 Problem Statement" remediation: this section's body may be reference-list
      // shaped rather than prose, and the student should see a warning before clicking Approve.
      || m === 'MalformedCitationShape')
  )
  const hasOpenFlags   = openFlags.length > 0 || content.includes('[CITATION NEEDED]')

  // ── Text Style dropdown (Zone 2 — replaces separate H1/H2/H3/paragraph buttons) ──
  const [textStyleMenuOpen, setTextStyleMenuOpen] = useState(false)

  // ── Image insert ─────────────────────────────────────────────────────────────
  // Embedded as a base64 data URI directly in the saved Markdown (matches the
  // pattern already used in DocumentEditorPage.tsx) — the .docx export renderer
  // (MarkdownDocxRenderer.DocxImage) decodes and embeds these as real OpenXML
  // pictures. Restricted to png/jpeg/gif — the only types that renderer handles.
  const MAX_IMAGE_BYTES = 3 * 1024 * 1024
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleImageFile = (file: File | undefined) => {
    if (!file || !editor) return
    if (!['image/png', 'image/jpeg', 'image/gif'].includes(file.type)) {
      toast.error('Please use a PNG, JPEG, or GIF image')
      return
    }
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

  // ── Link insert (Zone 5) — StarterKit bundles the Link mark by default ──────
  const handleSetLink = () => {
    if (!editor) return
    const existingUrl = editor.getAttributes('link').href as string | undefined
    const url = window.prompt('Link URL', existingUrl ?? '')
    if (url === null) return
    if (url === '') { editor.chain().focus().extendMarkRange('link').unsetLink().run(); return }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
  }

  // ── Text Style dropdown options (Zone 2) ─────────────────────────────────────
  const textStyleOptions = [
    { label: 'Normal Text', active: !!editor?.isActive('paragraph'), action: () => editor?.chain().focus().setParagraph().run() },
    { label: 'Heading 1',   active: !!editor?.isActive('heading', { level: 1 }), action: () => editor?.chain().focus().toggleHeading({ level: 1 }).run() },
    { label: 'Heading 2',   active: !!editor?.isActive('heading', { level: 2 }), action: () => editor?.chain().focus().toggleHeading({ level: 2 }).run() },
    { label: 'Heading 3',   active: !!editor?.isActive('heading', { level: 3 }), action: () => editor?.chain().focus().toggleHeading({ level: 3 }).run() },
  ]
  const currentTextStyleLabel = textStyleOptions.find(o => o.active)?.label ?? 'Normal Text'

  return (
    <div className="doc-surface-wrapper">
      {/* ── Citation reference popover — opens when a resolved in-text citation is clicked */}
      {activeCitation && citationPopoverData && (
        <CitationPopover
          anchor={activeCitation.anchor}
          data={citationPopoverData}
          flags={activeCitationFlags}
          literature={literature ?? []}
          busyFlagId={busyCitationFlagId}
          onClose={() => setActiveCitation(null)}
          onRemove={handleRemoveCitation}
          onRepairFlag={onRepairCitationFlag}
          onRemoveClaim={onRemoveCitationClaim}
          onDismissFlag={onDismissCitationFlag}
          onChooseSource={onChooseCitationSource}
        />
      )}

      {/* ── White document card (fills remaining height, scrolls internally) ── */}
      <div className="doc-page-surface">

        {/* ── Sticky top: card header + toolbar ──────────────────────────── */}
        <div className="doc-card-sticky">

          {/* Card header row — the single canonical title/guidance for this section. Right side: the word count,
              References and History chips on top, then save status, Rewrite and approval. */}
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-6 py-4 border-b border-slate-100 bg-white">
            <div className="min-w-0 flex-1 basis-72">
              {chapterLabel && (
                <p className="text-[11px] font-bold uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {chapterLabel}
                </p>
              )}
              <h2 className="text-[20px] font-bold text-slate-800">
                {sectionCode}: {sectionTitle}
              </h2>
              <SectionGuidance text={sectionDescription} approved={approvalState !== 'not_approved'} />
            </div>

            <div className="flex flex-col items-end gap-2 max-w-full">
              <SectionMetaChips
                wordCount={wordCount}
                target={wordTarget}
                onOpenReferences={onOpenReferences}
                onOpenHistory={onOpenHistory}
                onOpenEvidence={onOpenEvidence}
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <SaveStatus status={saveStatus} onRetry={onRetrySave} />
                {isGenerating ? (
                  <button disabled className="flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-accent text-white text-[13px] font-semibold opacity-80 cursor-not-allowed">
                    <Loader2 size={13} className="animate-spin" /> Generating…
                  </button>
                ) : hasContent ? (
                  <>
                    {!MINIMAL_INTERACTION && <button
                      type="button"
                      onClick={() => onRegenerate()}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-[12px] font-medium hover:bg-slate-50 transition-colors"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <RotateCcw size={12} aria-hidden /> Rewrite
                    </button>}
                    {/* "Approved" is a status badge: no handler exists anywhere in the app to un-approve a section
                        (it needs a backend endpoint), so there is no menu of actions to offer on it. */}
                    <ApprovalStatus state={approvalState} hasOpenFlags={hasOpenFlags} onApprove={onApprove} improving={isImprovementActive(improvementState)} approving={isApproving} />
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onGenerate(sectionWordLimit)}
                    title={`Up to ${sectionWordLimit.toLocaleString()} words · ${CREDIT_COSTS.proposalSectionGeneration} credits. The length is this section's share of the document, so the whole document stays within its word limit.`}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-accent hover:bg-purple-deep text-white text-[13px] font-semibold whitespace-nowrap transition-colors"
                  >
                    <PenLine size={13} aria-hidden /> Write section
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* docs/OPEN_ITEMS.md #42 piece (b) — non-null only for a hardcoded, temporary set of
              known (project, section) pairs; see ResearchService.MethodologyReviewAdvisory. No
              dismiss action: the underlying issue is resolved by regenerating the section, not by
              acknowledging this banner. */}
          {agentProjectId && (
            <div className="px-6 py-2 border-b border-slate-100">
              <AgentActivity projectId={agentProjectId} section={sectionCode} active={isGenerating} />
            </div>
          )}

          {methodologyReviewAdvisory && (
            <div className="flex items-start gap-2 px-6 py-3 border-b border-amber-200 bg-amber-50">
              <AlertTriangle size={15} className="text-amber-500 mt-0.5 shrink-0" />
              <p className="text-[12.5px] text-amber-800 leading-relaxed">{methodologyReviewAdvisory}</p>
            </div>
          )}

          {missingCitationCount > 0 && (
            <div role="status" aria-label="Missing citations" className="flex items-center justify-between gap-4 px-6 py-3 border-b border-red-200 bg-red-50">
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle size={15} className="text-red-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-[12.5px] font-semibold text-red-800">
                    {missingCitationCount === 1 ? '1 citation is missing from this section' : `${missingCitationCount} citations are missing from this section`}
                  </p>
                  <p className="text-[11.5px] text-red-700 leading-relaxed">
                    Replace each [CITATION NEEDED] with a verified project reference. {isThesis
                      ? 'You can still approve this section, but the thesis cannot be exported until they are replaced.'
                      : 'You can still approve this section and export the proposal.'}
                  </p>
                </div>
              </div>
              {onResolveCitationGap && (
                <button
                  type="button"
                  onClick={() => onResolveCitationGap()}
                  className="shrink-0 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-[11.5px] font-semibold text-red-700 hover:bg-red-100 transition-colors"
                >
                  Open references
                </button>
              )}
            </div>
          )}
        </div>

        {/* Formatting toolbar — a single row, grouped into zones by vertical dividers. It is a direct child of the
            card so it stays pinned at the top of the page's one scroll area while the text scrolls under it. No
            floating/bubble menu: nothing renders on top of the document body. */}
        {!isGenerating && (
            <div role="toolbar" aria-label="Text formatting" onKeyDown={e => { if (e.key === 'Escape') { setTextStyleMenuOpen(false); setMoreMenuOpen(false) } }} className="doc-toolbar-sticky flex items-center justify-between gap-1 px-2 py-2 border-b border-slate-100 bg-white flex-wrap">
              <div className="flex items-center gap-0.5 flex-wrap">
                {/* Zone 1 — History */}
                <ToolbarButton onClick={() => editor?.chain().focus().undo().run()} disabled={!canUndo} label="Undo" shortcut="Ctrl+Z">
                  <Undo2 size={18} />
                </ToolbarButton>
                <ToolbarButton onClick={() => editor?.chain().focus().redo().run()} disabled={!canRedo} label="Redo" shortcut="Ctrl+Y">
                  <Redo2 size={18} />
                </ToolbarButton>

                <TDivider />

                {/* Zone 2 — Hierarchy: single Text Style dropdown (replaces separate
                    H1/H2/H3/Paragraph buttons), label tracks the cursor's block type */}
                <div className="relative">
                  <button
                    type="button"
                    onMouseDown={e => e.preventDefault()} onClick={() => { setTextStyleMenuOpen(v => !v) }}
                    title="Text style"
                    aria-label="Text style"
                    aria-haspopup="menu"
                    aria-expanded={textStyleMenuOpen}
                    className="flex items-center gap-0.5 h-9 px-1.5 text-[13px] font-medium rounded-lg hover:bg-slate-100 text-slate-700 transition-colors whitespace-nowrap"
                  >
                    <span>{currentTextStyleLabel}</span>
                    <ChevronDown size={13} className="text-slate-400 shrink-0" />
                  </button>
                  {textStyleMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-30" onClick={() => setTextStyleMenuOpen(false)} />
                      <div className="absolute left-0 top-full mt-1 w-36 bg-white border border-slate-200 rounded-xl shadow-xl z-40 py-1 overflow-hidden">
                        {textStyleOptions.map(opt => (
                          <button
                            key={opt.label}
                            onMouseDown={e => e.preventDefault()} onClick={() => { setTextStyleMenuOpen(false); opt.action() }}
                            className={cn(
                              'w-full text-left px-3 py-2 text-[13px] transition-colors',
                              opt.active ? 'bg-slate-100 font-medium text-slate-900' : 'text-slate-600 hover:bg-slate-50',
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <TDivider />

                {/* Zone 3 — Typography */}
                <ToolbarButton onClick={() => editor?.chain().focus().toggleBold().run()} active={!!editor?.isActive('bold')} label="Bold" shortcut="Ctrl+B">
                  <Bold size={18} />
                </ToolbarButton>
                <ToolbarButton onClick={() => editor?.chain().focus().toggleItalic().run()} active={!!editor?.isActive('italic')} label="Italic" shortcut="Ctrl+I">
                  <Italic size={18} />
                </ToolbarButton>
                <ToolbarButton onClick={() => editor?.chain().focus().toggleUnderline().run()} active={!!editor?.isActive('underline')} label="Underline" shortcut="Ctrl+U">
                  <UnderlineIcon size={18} />
                </ToolbarButton>
                <ToolbarButton onClick={() => editor?.chain().focus().toggleStrike().run()} active={!!editor?.isActive('strike')} label="Strikethrough" shortcut="Ctrl+Shift+S">
                  <Strikethrough size={18} />
                </ToolbarButton>

                <TDivider />

                {/* Zone 4 — Lists (alignment moved into More — rarely changed in academic
                    prose, per the toolbar audit) */}
                <ToolbarButton onClick={() => editor?.chain().focus().toggleBulletList().run()} active={!!editor?.isActive('bulletList')} label="Bullet List" shortcut="Ctrl+Shift+8">
                  <List size={18} />
                </ToolbarButton>
                <ToolbarButton onClick={() => editor?.chain().focus().toggleOrderedList().run()} active={!!editor?.isActive('orderedList')} label="Numbered List" shortcut="Ctrl+Shift+7">
                  <ListOrdered size={18} />
                </ToolbarButton>

                <TDivider />

                {/* Insert citation — opens the References drawer, which already has a real
                    Insert handler per source; this just gives it toolbar visibility instead of
                    being discoverable only via the separate context-strip button (Research
                    Agent UX audit, 2026-10-03). Distinct icon from Blockquote's Quote glyph so
                    the two aren't mistaken for each other. */}
                {onOpenReferences && (
                  <ToolbarButton onClick={onOpenReferences} label="Insert citation" ariaLabel="Cite: insert citation" text="Cite">
                    <BookMarked size={18} />
                  </ToolbarButton>
                )}

                <TDivider />

                {/* More — alignment, blockquote, image, link and text size: all real, all
                    rarely used in a single academic-prose section, so they're a menu instead
                    of six more always-visible icons. */}
                <div className="relative">
                  <ToolbarButton onClick={() => setMoreMenuOpen(v => !v)} active={moreMenuOpen} expanded={moreMenuOpen} label="More formatting">
                    <MoreHorizontal size={18} />
                  </ToolbarButton>
                  {moreMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-30" onClick={() => setMoreMenuOpen(false)} />
                      <div className="absolute left-0 top-full mt-1 w-56 bg-white border border-slate-200 rounded-xl shadow-xl z-40 py-1 overflow-hidden">
                        <p className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Alignment</p>
                        {([
                          ['left', 'Align Left', AlignLeft, 'Ctrl+Shift+L'],
                          ['center', 'Align Center', AlignCenter, 'Ctrl+Shift+E'],
                          ['right', 'Align Right', AlignRight, 'Ctrl+Shift+R'],
                          ['justify', 'Justify', AlignJustify, 'Ctrl+Shift+J'],
                        ] as const).map(([value, label, Icon, shortcut]) => (
                          <button
                            key={value}
                            onMouseDown={e => e.preventDefault()} onClick={() => { editor?.chain().focus().setTextAlign(value).run() }}
                            className={cn(
                              'w-full flex items-center gap-2.5 px-3 py-2 text-[13px] transition-colors',
                              editor?.isActive({ textAlign: value }) ? 'bg-purple-tint text-purple-accent font-medium' : 'text-slate-600 hover:bg-slate-50',
                            )}
                          >
                            <Icon size={14} /> {label} <span className="ml-auto text-[10px] text-slate-500">{shortcut}</span>
                          </button>
                        ))}
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          onMouseDown={e => e.preventDefault()} onClick={() => { setMoreMenuOpen(false); editor?.chain().focus().toggleBlockquote().run() }}
                          className={cn(
                            'w-full flex items-center gap-2.5 px-3 py-2 text-[13px] transition-colors',
                            editor?.isActive('blockquote') ? 'bg-purple-tint text-purple-accent font-medium' : 'text-slate-600 hover:bg-slate-50',
                          )}
                        >
                          <Quote size={14} /> Blockquote <span className="ml-auto text-[10px] text-slate-500">Ctrl+Shift+B</span>
                        </button>
                        <button
                          onMouseDown={e => e.preventDefault()} onClick={() => { setMoreMenuOpen(false); fileInputRef.current?.click() }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-slate-600 hover:bg-slate-50 transition-colors"
                        >
                          <Upload size={14} /> Upload image
                        </button>
                        <button
                          onMouseDown={e => e.preventDefault()}
                          onClick={() => {
                            const url = window.prompt('Image URL')
                            setMoreMenuOpen(false)
                            if (url) editor?.chain().focus().setImage({ src: url }).run()
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-slate-600 hover:bg-slate-50 transition-colors"
                        >
                          <Globe size={14} /> Image by URL
                        </button>
                        <button
                          onMouseDown={e => e.preventDefault()} onClick={() => { setMoreMenuOpen(false); handleSetLink() }}
                          className={cn(
                            'w-full flex items-center gap-2.5 px-3 py-2 text-[13px] transition-colors',
                            editor?.isActive('link') ? 'bg-purple-tint text-purple-accent font-medium' : 'text-slate-600 hover:bg-slate-50',
                          )}
                        >
                          <LinkIcon size={14} /> Insert Link <span className="ml-auto text-[10px] text-slate-500">Ctrl+K</span>
                        </button>
                        <div className="my-1 border-t border-slate-100" />
                        <p className="px-3 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Text size</p>
                        <div className="flex items-center gap-1 px-3 pb-2">
                          {DOC_EDITOR_FONT_SIZES.map(size => (
                            <button
                              key={size}
                              onMouseDown={e => e.preventDefault()} onClick={() => { setDocEditorFontSize(size) }}
                              aria-pressed={docEditorFontSize === size}
                              className={cn(
                                'flex-1 py-1.5 rounded-lg text-[12px] font-medium transition-colors border',
                                docEditorFontSize === size ? 'bg-purple-tint text-purple-accent border-purple-accent' : 'text-slate-500 border-slate-200 hover:bg-slate-50',
                              )}
                            >
                              {size === 14 ? 'Small' : size === 18 ? 'Large' : 'Default'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/gif"
                  className="hidden"
                  onChange={e => { handleImageFile(e.target.files?.[0]); e.target.value = '' }}
                />
              </div>
            </div>
        )}

        {/* ── Editor body: the page scrolls, not this ─────────────────────────── */}
        <div className="doc-editor-scroll">

          {/* Generating skeleton */}
          {isGenerating && (
            <div className="doc-generating" style={{ padding: '28px 48px' }}>
              <div className="generating-indicator">
                <span className="generating-dot" />
                <span className="generating-dot" />
                <span className="generating-dot" />
                <span className="generating-label">Writing {sectionTitle}…</span>
              </div>
              {isStalled && (
                <p className="text-[12px] text-amber-600 -mt-2 mb-4">
                  This is taking longer than usual. It should recover automatically within a
                  few minutes — no need to leave this page.
                </p>
              )}
              {streamingContent ? (
                <div className="streaming-preview" data-testid="streaming-preview">
                  {streamingContent}
                  <span className="streaming-cursor" />
                </div>
              ) : (
                <div className="skeleton-lines">
                  {[92, 87, 95, 60, 89, 91, 83, 97, 55].map((w, i) => (
                    <div key={i} className={`skeleton-line${i === 4 ? ' skeleton-gap' : ''}`} style={{ width: `${w}%` }} />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TipTap editor */}
          {!isGenerating && (
            <div style={{ padding: '28px 48px', '--editor-font-size': `${docEditorFontSize}px` } as React.CSSProperties}>
              <EditorContent editor={editor} className="tiptap-doc-editor" />
            </div>
          )}

          {/* Page footer — inside scroll so it lives below the content */}
          <div className="doc-page-footer" style={{ padding: '0 48px 24px' }}>
            {aiDetectionScore !== undefined && aiDetectionScore >= 0 && (
              <span className={`doc-ai-badge ${
                aiDetectionScore < 25 ? 'doc-ai-safe'
                : aiDetectionScore < 60 ? 'doc-ai-warn'
                : 'doc-ai-danger'
              }`}>
                <ShieldCheck size={12} />
                AI score {aiDetectionScore}%
              </span>
            )}

            {isImprovementActive(improvementState) ? (
              <span className="flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-secondary)' }} title={IMPROVING_DETAIL}>
                <Loader2 size={10} className="animate-spin" /> {IMPROVING_LABEL}…
              </span>
            ) : citationsPendingVerification && (
              <span
                className="flex items-center gap-1 text-[11px]"
                style={{ color: 'var(--text-secondary)' }}
                title="Checking each citation's claim, journal, and authors against the real source — mismatches (if any) will appear as flags in a few seconds."
              >
                <Loader2 size={10} className="animate-spin" /> Verifying citations…
              </span>
            )}

            {isUnderReferenced && (
              <span
                className="flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700"
                title="A bounded regeneration retry still did not reach this section's configured distinct-source target. Review citation fit before approval."
              >
                <AlertTriangle size={11} /> Under-referenced: {resolvedCitationCount ?? 0}/{citationTarget ?? 0}
              </span>
            )}

          </div>

        </div>
      </div>
    </div>
  )
})
