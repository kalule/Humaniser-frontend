import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, BookOpen, Check, ChevronLeft, ChevronRight, Copy, ExternalLink, FileText, Loader2, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { researchLibraryApi } from '../../api/researchLibrary'
import type { PaperDetails } from '../../types/researchLibrary'
import { workTypeLabel } from '../../lib/paperSearchLabels'
import { displayTitle } from '../../lib/paper/titleCase'
import { formatPublicationDate } from '../../lib/paper/dates'
import { CitePopover } from './CitePopover'
import type { CitablePaper } from '../../hooks/useEnrichedPaper'

export interface DrawerNavigation {
  /** 0-based position of the open paper in the list the user is moving through. */
  index: number
  total: number
  onPrev: () => void
  onNext: () => void
}

interface Props {
  workId: string | null
  onClose: () => void
  onOpenPdf: (paper: PaperDetails) => void
  /** Extra actions beside Open PDF / View source, e.g. Save from Find Papers. */
  actions?: ReactNode
  /** A plain warning shown above the title, e.g. "this looks like a book review". */
  caution?: string | null
  /** 'overlay' covers the page and traps focus. 'inline' is a side panel that leaves the list usable beside it. */
  variant?: 'overlay' | 'inline'
  /** Previous/next through a list: buttons, "3 of 20", and the arrow keys (also J and K). Wraps at the ends. */
  navigation?: DrawerNavigation
  /** False while something else (a modal) owns the keyboard. */
  keysEnabled?: boolean
  /** The caller knows the paper is saved even if the loaded record predates the save. */
  inLibrary?: boolean
}

const isTyping = (target: EventTarget | null) => {
  const el = target as HTMLElement | null
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
}

export function citableFromDetails(paper: PaperDetails): CitablePaper {
  return {
    title: paper.title, authors: paper.authors.map(a => a.name), year: paper.publicationYear, journal: paper.source?.name, doi: paper.doi,
    workType: paper.type, volume: paper.source?.volume, issue: paper.source?.issue, pages: paper.source?.pages, publisher: paper.source?.publisher,
    url: paper.identifiers?.doiUrl,
  }
}

const actionClass = 'flex min-h-[36px] items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40'
const labelClass = 'text-xs font-medium text-slate-600'

export function PaperDetailsDrawer({ workId, onClose, onOpenPdf, actions, caution, variant = 'overlay', navigation, keysEnabled = true, inLibrary }: Props) {
  const [paper, setPaper] = useState<PaperDetails | null>(null)
  const [error, setError] = useState<string | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const drawerRef = useRef<HTMLElement>(null)
  const overlay = variant === 'overlay'
  const isOpen = !!workId
  const latest = useRef({ onClose, navigation, keysEnabled })
  latest.current = { onClose, navigation, keysEnabled }

  useEffect(() => {
    if (!workId) return
    let active = true
    setPaper(null); setError(null)
    void researchLibraryApi.getPaper(workId).then(value => { if (active) setPaper(value) }).catch(() => { if (active) setError('Paper details could not be loaded.') })
    void researchLibraryApi.recordAccess(workId).catch(() => undefined)
    return () => { active = false }
  }, [workId])

  // Opening and closing, not moving between papers: the overlay locks the page and takes focus, then gives it back.
  useEffect(() => {
    if (!isOpen) return
    const previous = document.activeElement as HTMLElement | null
    if (overlay) { document.body.style.overflow = 'hidden'; closeRef.current?.focus() }
    return () => { if (overlay) { document.body.style.overflow = ''; previous?.focus() } }
  }, [isOpen, overlay])

  useEffect(() => {
    if (!isOpen) return
    const keydown = (event: KeyboardEvent) => {
      const { onClose: close, navigation: nav, keysEnabled: enabled } = latest.current
      if (!enabled || event.defaultPrevented) return
      if (event.key === 'Escape') { close(); return }
      if (overlay && event.key === 'Tab') {
        // The Cite popover is portalled outside the drawer; its own Tab order is not ours to trap.
        if (document.activeElement && document.activeElement !== document.body && !drawerRef.current?.contains(document.activeElement)) return
        const focusable = Array.from(drawerRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])') ?? [])
        if (focusable.length === 0) return
        const first = focusable[0]; const last = focusable[focusable.length - 1]
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
        return
      }
      if (!nav || nav.total < 2 || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return
      if (document.querySelector('[role="dialog"][aria-label="Cite this paper"]')) return
      if (event.key === 'ArrowRight' || event.key === 'j' || event.key === 'J') { event.preventDefault(); nav.onNext() }
      else if (event.key === 'ArrowLeft' || event.key === 'k' || event.key === 'K') { event.preventDefault(); nav.onPrev() }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [isOpen, overlay])

  const citable = useMemo(() => paper ? citableFromDetails(paper) : null, [paper])

  if (!workId) return null
  const copy = async (label: string, value?: string) => {
    if (!value) return
    try { await navigator.clipboard.writeText(value); toast.success(`${label} copied`) } catch { toast.error('Could not copy. Select the text and copy it by hand.') }
  }
  const published = paper ? formatPublicationDate(paper.publicationDate, paper.publicationYear) : null
  const collections = paper?.library.collections.map(c => c.name) ?? []
  const saved = !!paper && (paper.library.isSaved || !!inLibrary)
  const pdfLink = paper?.fullText.canOpenInViewer

  const panel = (
    <aside ref={drawerRef} aria-labelledby="paper-details-title" {...(overlay ? { role: 'dialog', 'aria-modal': true } : {})}
      className={overlay ? 'absolute inset-y-0 right-0 flex w-full max-w-[640px] flex-col bg-white shadow-2xl' : 'flex h-full w-[480px] shrink-0 flex-col border-l border-slate-200 bg-white'}>
      <header className="flex items-center gap-1 border-b border-slate-200 px-5 py-3.5">
        <h2 id="paper-details-title" className="flex-1 text-base font-semibold text-slate-900">Paper details</h2>
        {navigation && navigation.total > 1 && (
          <>
            <button onClick={navigation.onPrev} aria-label="Previous paper" title="Previous paper (← or K)" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"><ChevronLeft size={18} /></button>
            <p className="min-w-[3.5rem] text-center text-[12.5px] text-slate-700" aria-live="polite">{navigation.index + 1} of {navigation.total}</p>
            <button onClick={navigation.onNext} aria-label="Next paper" title="Next paper (→ or J)" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"><ChevronRight size={18} /></button>
          </>
        )}
        <button ref={closeRef} aria-label="Close" title="Close (Esc)" onClick={onClose} className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"><X size={18} /></button>
      </header>
      <div className="flex-1 overflow-y-auto p-5 sm:p-6">
        {!paper && !error && <div className="flex justify-center py-24"><Loader2 className="animate-spin text-purple-accent" aria-label="Loading paper details" /></div>}
        {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        {paper && citable && <div className="space-y-6">
          {caution && <p role="note" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"><AlertTriangle size={15} className="mt-0.5 shrink-0" />{caution}</p>}
          <div>
            <div className="mb-2 flex flex-wrap gap-2">
              {workTypeLabel(paper.type) && <span className="rounded-full bg-purple-tint px-2.5 py-1 text-xs text-purple-text">{workTypeLabel(paper.type)}</span>}
              {paper.openAccess?.isOpenAccess && <span className="rounded-full bg-green-tint px-2.5 py-1 text-xs text-green-text"><Check size={11} className="mr-1 inline" />Open access</span>}
            </div>
            <h3 className="text-xl font-semibold leading-snug text-slate-900">{displayTitle(paper.title)}</h3>
            {paper.subtitle && <p className="mt-1 text-sm text-slate-700">{paper.subtitle}</p>}
            <p className="mt-3 text-sm text-slate-700">{paper.authors.map(a => a.name).join(', ') || 'Author information unavailable'}</p>
            <p className="mt-2 text-[12.5px] text-slate-600" data-testid="library-status">
              {saved ? `In your Library · Collections: ${collections.length ? collections.join(', ') : 'none'}` : 'Not in your Library'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {pdfLink && <button onClick={() => onOpenPdf(paper)} className="flex min-h-[36px] items-center gap-2 rounded-lg bg-purple-accent px-4 py-2 text-sm font-medium text-white hover:bg-purple-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 focus-visible:ring-offset-2"><BookOpen size={15} />Open PDF</button>}
            <CitePopover paper={citable} triggerClassName={actionClass} />
            {paper.doi && <button onClick={() => void copy('DOI', paper.doi)} className={actionClass}><Copy size={14} aria-hidden />Copy DOI</button>}
            {paper.fullText.landingPageUrl && <a href={paper.fullText.landingPageUrl} target="_blank" rel="noopener noreferrer" className={actionClass}><ExternalLink size={15} />View source</a>}
            {!pdfLink && !paper.fullText.landingPageUrl && <button disabled title="No lawful full text was found" className="flex min-h-[36px] items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 opacity-70"><FileText size={15} />PDF unavailable</button>}
            {actions}
          </div>
          <dl className="grid grid-cols-2 gap-x-5 gap-y-4 rounded-xl border border-slate-200 p-4 text-sm">
            {published && <div><dt className={labelClass}>Published</dt><dd className="mt-1 text-slate-800">{published}</dd></div>}
            {paper.source?.name && <div><dt className={labelClass}>Source</dt><dd className="mt-1 text-slate-800">{paper.source.name}</dd></div>}
            {paper.source?.publisher && <div><dt className={labelClass}>Publisher</dt><dd className="mt-1 text-slate-800">{paper.source.publisher}</dd></div>}
            {paper.citationCount != null && <div><dt className={labelClass}>Citations</dt><dd className="mt-1 text-slate-800">{paper.citationCount.toLocaleString()}</dd></div>}
            {paper.source?.volume && <div><dt className={labelClass}>Volume</dt><dd className="mt-1 text-slate-800">{paper.source.volume}</dd></div>}
            {paper.source?.issue && <div><dt className={labelClass}>Issue</dt><dd className="mt-1 text-slate-800">{paper.source.issue}</dd></div>}
            {paper.source?.pages && <div><dt className={labelClass}>Pages</dt><dd className="mt-1 text-slate-800">{paper.source.pages}</dd></div>}
            {paper.doi && (
              <div className="col-span-2 min-w-0"><dt className={labelClass}>DOI</dt>
                <dd className="mt-1 flex items-center gap-2 text-slate-800">
                  <span className="truncate">{paper.doi}</span>
                  <button onClick={() => void copy('DOI', paper.doi)} aria-label="Copy DOI to clipboard" title="Copy DOI" className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"><Copy size={13} /></button>
                </dd>
              </div>
            )}
          </dl>
          {paper.abstract && <section><h4 className="mb-2 text-sm font-semibold text-slate-900">Abstract</h4><p className="whitespace-pre-line text-sm leading-6 text-slate-700">{paper.abstract}</p></section>}
          {(paper.topics.length > 0 || paper.keywords.length > 0) && <section><h4 className="mb-2 text-sm font-semibold text-slate-900">Topics and keywords</h4><div className="flex flex-wrap gap-2">{[...new Set([...paper.topics, ...paper.keywords])].map(t => <span key={t} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">{t}</span>)}</div></section>}
          {paper.openAlexId && <section><h4 className="mb-2 text-sm font-semibold text-slate-900">Identifiers</h4><button onClick={() => void copy('OpenAlex ID', paper.openAlexId)} className="flex max-w-full items-center gap-2 text-left text-sm text-purple-accent hover:underline"><Copy size={13} /><span className="truncate">{paper.openAlexId}</span></button></section>}
        </div>}
      </div>
    </aside>
  )

  return overlay
    ? <div className="fixed inset-0 z-50" role="presentation"><button aria-label="Close paper details" tabIndex={-1} className="absolute inset-0 bg-slate-950/30" onClick={onClose} />{panel}</div>
    : panel
}
