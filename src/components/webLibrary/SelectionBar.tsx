import { useEffect, useMemo, useRef, useState } from 'react'
import { Bookmark, Check, ChevronDown, Copy, Download, Loader2, Quote } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Select } from '../ui/Select'
import { useCitationStyle } from '../../hooks/useCitationStyle'
import { liveSources, paperFromCitable, type CitablePaper } from '../../hooks/useEnrichedPaper'
import { FORMAT_LABELS, FORMAT_STYLES, type FormatStyle } from '../../types/citation'
import type { PaperSearchResult } from '../../types/webLibrary'
import type { Paper } from '../../lib/paper/canonicalPaper'
import { enrichPapers, formatReferenceList, papersToBibTex, papersToRis } from '../../lib/paper/bulk'
import { copyFormatted } from '../../lib/citationClipboard'
import { downloadText } from '../../lib/citationExport'
import type { EnrichmentSources } from '../../lib/paper/canonicalPaper'

/** Anything citable; a saved paper passes its canonical work id so its details can be looked up. */
export type CitableInput = CitablePaper & { canonicalId?: string }
const inputs = (results: CitableInput[]) => results.map(r => ({ paper: paperFromCitable(r), workId: r.canonicalId }))
const button = 'inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 disabled:opacity-50'

/** A combined reference list for the selected papers, in the chosen style. Details are looked up first so volume, issue and pages are in. */
export function CiteSelectionModal({ open, results, onClose, sources = liveSources }: { open: boolean; results: CitableInput[]; onClose: () => void; sources?: EnrichmentSources }) {
  const [style, setStyle] = useCitationStyle()
  const [papers, setPapers] = useState<Paper[]>([])
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const [copied, setCopied] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    if (!open) return
    let live = true
    const start = inputs(results)
    setPapers(start.map(s => s.paper)); setProgress([0, start.length])
    void enrichPapers(start, sources, (done, total) => { if (live) setProgress([done, total]) })
      .then(done => { if (live) setPapers(done) }).catch(() => undefined).finally(() => { if (live) setProgress(null) })
    return () => { live = false }
  // The selection is fixed while the modal is open.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  useEffect(() => () => clearTimeout(timer.current), [])

  const list = useMemo(() => open ? formatReferenceList(papers, style) : null, [open, papers, style])
  const skipped = papers.length - (list?.entries.length ?? 0)

  const copyAll = async () => {
    if (!list?.entries.length) return
    try {
      await copyFormatted(list.text, list.html)
      setCopied(true); setAnnouncement(''); setTimeout(() => setAnnouncement(`${list.entries.length} references copied.`), 20)
      clearTimeout(timer.current); timer.current = setTimeout(() => setCopied(false), 1500)
    } catch { setAnnouncement('Could not copy. Select the text and copy it by hand.') }
  }

  return (
    <Modal isOpen={open} onClose={onClose} title={`Cite ${results.length} paper${results.length === 1 ? '' : 's'}`} size="lg">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-[13px] text-slate-700">Style
            <Select value={style} aria-label="Citation style" wrapperClassName="w-auto" onChange={e => setStyle(e.target.value as FormatStyle)}>
              {FORMAT_STYLES.map(s => <option key={s} value={s}>{FORMAT_LABELS[s]}</option>)}
            </Select>
          </label>
          {progress && <p role="status" className="flex items-center gap-1.5 text-[12px] text-slate-600"><Loader2 size={13} className="animate-spin" aria-hidden />Checking details {progress[0]} of {progress[1]}…</p>}
        </div>
        <div className="max-h-[50vh] space-y-2 overflow-y-auto rounded-lg bg-slate-50 p-3" data-testid="cite-list">
          {list?.entries.map((e, i) => <p key={i} className="break-words font-serif text-[13px] leading-relaxed text-slate-900" dangerouslySetInnerHTML={{ __html: e.html }} />)}
          {list && list.entries.length === 0 && <p className="text-[13px] text-slate-700">None of these papers could be formatted.</p>}
        </div>
        {skipped > 0 && <p role="note" className="text-[12px] text-amber-800">{skipped} paper{skipped === 1 ? ' has' : 's have'} no title and {skipped === 1 ? 'was' : 'were'} left out.</p>}
        <div className="flex flex-wrap gap-2">
          <button className={`${button} ${copied ? 'bg-green-tint text-green-text' : ''}`} onClick={() => void copyAll()} disabled={!list?.entries.length}>
            {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}{copied ? 'Copied' : 'Copy all'}
          </button>
          <button className={button} disabled={!list?.entries.length} onClick={() => list && downloadText(list.text, 'references.txt')}><Download size={14} aria-hidden />Download .txt</button>
          <button className={button} disabled={!papers.length} onClick={() => downloadText(papersToBibTex(papers), 'references.bib')}><Download size={14} aria-hidden />BibTeX</button>
          <button className={button} disabled={!papers.length} onClick={() => downloadText(papersToRis(papers), 'references.ris', 'application/x-research-info-systems')}><Download size={14} aria-hidden />RIS</button>
        </div>
        <div role="status" aria-live="polite" className="sr-only">{announcement}</div>
      </div>
    </Modal>
  )
}

/** Sticks to the bottom of the results while anything is selected: how many, then Save, Cite and Export. */
export function SelectionBar({ results, onClear, onSave, sources = liveSources, className }: { results: PaperSearchResult[]; onClear: () => void; onSave: () => void; sources?: EnrichmentSources; className?: string }) {
  const [citing, setCiting] = useState(false)
  const [menu, setMenu] = useState(false)
  const [busy, setBusy] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menu) return
    const down = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false) }
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key) }
  }, [menu])

  if (results.length === 0) return null
  const exportAs = async (kind: 'bib' | 'ris') => {
    setMenu(false); setBusy(true)
    try {
      const papers = await enrichPapers(inputs(results), sources)
      if (kind === 'bib') downloadText(papersToBibTex(papers), 'references.bib')
      else downloadText(papersToRis(papers), 'references.ris', 'application/x-research-info-systems')
    } finally { setBusy(false) }
  }

  return (
    <div className={className ?? 'sticky bottom-0 z-20 shrink-0 border-t border-slate-200 bg-white px-5 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)]'} role="region" aria-label="Selected papers">
      <div className="flex max-w-5xl flex-wrap items-center gap-2">
        <p className="mr-auto text-[13px] font-medium text-slate-800" aria-live="polite">{results.length} selected</p>
        <button onClick={onClear} className="rounded-lg px-3 py-1.5 text-[13px] text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">Clear</button>
        <button onClick={() => setCiting(true)} className={button}><Quote size={14} aria-hidden />Cite</button>
        <div className="relative" ref={menuRef}>
          <button onClick={() => setMenu(v => !v)} aria-haspopup="menu" aria-expanded={menu} disabled={busy} className={button}>
            {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Download size={14} aria-hidden />}Export<ChevronDown size={13} aria-hidden />
          </button>
          {menu && (
            <div role="menu" className="absolute bottom-full right-0 mb-1 w-40 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
              <button role="menuitem" onClick={() => void exportAs('bib')} className="block w-full px-3 py-2 text-left text-[13px] text-slate-700 hover:bg-slate-50">BibTeX (.bib)</button>
              <button role="menuitem" onClick={() => void exportAs('ris')} className="block w-full px-3 py-2 text-left text-[13px] text-slate-700 hover:bg-slate-50">RIS (.ris)</button>
            </div>
          )}
        </div>
        <button onClick={onSave} className="flex min-h-[32px] items-center gap-2 rounded-lg bg-purple-accent px-4 py-1.5 text-[13px] font-medium text-white hover:bg-purple-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 focus-visible:ring-offset-2">
          <Bookmark size={14} aria-hidden />Save to library
        </button>
      </div>
      <CiteSelectionModal open={citing} results={results} onClose={() => setCiting(false)} sources={sources} />
    </div>
  )
}
