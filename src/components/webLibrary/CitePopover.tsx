import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, BookPlus, Check, Copy, Download, Quote, X } from 'lucide-react'
import { Select } from '../ui/Select'
import { citationApi } from '../../api/citation'
import { useCitationStyle } from '../../hooks/useCitationStyle'
import { useEnrichedPaper, type CitablePaper } from '../../hooks/useEnrichedPaper'
import { FORMAT_LABELS, FORMAT_STYLES, type FormatStyle } from '../../types/citation'
import { copyFormatted } from '../../lib/citationClipboard'
import { findDuplicate } from '../../lib/citationChecks'
import { downloadText } from '../../lib/citationExport'
import { papersToBibTex, papersToRis } from '../../lib/paper/bulk'
import { formatInText, formatReference, getCompleteness, missingLabel, paperSaveRequest, paperToDraft, type InTextVariant } from '../../lib/paper/formatPaper'
import type { Paper } from '../../lib/paper/canonicalPaper'
export type { CitablePaper } from '../../hooks/useEnrichedPaper'

const WIDTH = 440
const MARGIN = 12
const GAP = 10
const COPIED_MS = 1500

/** Where the popover goes: flip above when there is more room there, shift to stay on screen, and point the arrow at the trigger. */
export function popoverPlacement(trigger: { left: number; right: number; top: number; bottom: number }, size: { width: number; height: number }, viewport: { width: number; height: number }) {
  const below = viewport.height - trigger.bottom - GAP - MARGIN
  const above = trigger.top - GAP - MARGIN
  const placeBelow = below >= Math.min(size.height, 320) || below >= above
  const room = Math.max(160, placeBelow ? below : above)
  const height = Math.min(size.height, room)
  const left = Math.min(Math.max(trigger.left, MARGIN), Math.max(MARGIN, viewport.width - size.width - MARGIN))
  const top = placeBelow ? trigger.bottom + GAP : Math.max(MARGIN, trigger.top - GAP - height)
  const arrow = Math.min(Math.max((trigger.left + trigger.right) / 2 - left, 18), size.width - 18)
  return { left, top, maxHeight: room, placeBelow, arrow }
}

function CopyButton({ label, copied, onClick, disabled, primary }: { label: string; copied: boolean; onClick: () => void; disabled?: boolean; primary?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`inline-flex min-h-[28px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 disabled:opacity-40 ${
        copied ? 'bg-green-tint text-green-text' : primary ? 'bg-purple-accent text-white hover:bg-purple-deep' : 'border border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
      {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}{copied ? 'Copied' : label}
    </button>
  )
}

/** Reference, in-text citation and copy actions for one paper. Deterministic: the formatter is the shared CSL layer, never an LLM. */
export function CitePopover({ paper: citable, workId, warning, triggerClassName }: { paper: CitablePaper; workId?: string; warning?: string | null; triggerClassName?: string }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [style, setStyle] = useCitationStyle()
  const [variant, setVariant] = useState<InTextVariant>('parenthetical')
  const [copied, setCopied] = useState<'reference' | 'inText' | 'both' | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [adding, setAdding] = useState<'idle' | 'busy' | 'done'>('idle')
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [placement, setPlacement] = useState<ReturnType<typeof popoverPlacement> | null>(null)

  const { paper, loading } = useEnrichedPaper(citable, workId, open)
  const formatted = useMemo(() => open ? formatReference(paper, style) : null, [open, paper, style])
  const parenthetical = useMemo(() => open ? formatInText(paper, style, 'parenthetical') : null, [open, paper, style])
  const narrative = useMemo(() => open ? formatInText(paper, style, 'narrative') : null, [open, paper, style])
  const shownVariant: InTextVariant = variant === 'narrative' && narrative ? 'narrative' : 'parenthetical'
  const inText = shownVariant === 'narrative' ? narrative : parenthetical
  const completeness = useMemo(() => getCompleteness(paper), [paper])
  const gaps = missingLabel(completeness)

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false); setPlacement(null); setAdding('idle'); setCopied(null)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  const reposition = useCallback(() => {
    const trigger = triggerRef.current?.getBoundingClientRect()
    const el = popoverRef.current
    if (!trigger || !el) return
    const width = Math.min(WIDTH, window.innerWidth - MARGIN * 2)
    // Measure the content's natural height, not the height it was capped to last time.
    const natural = el.scrollHeight
    setPlacement(popoverPlacement(trigger, { width, height: natural }, { width: window.innerWidth, height: window.innerHeight }))
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    reposition()
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    return () => { window.removeEventListener('resize', reposition); window.removeEventListener('scroll', reposition, true) }
  }, [open, reposition, loading, formatted, shownVariant, gaps])

  // Focus moves into the popover when it opens; Esc and a click elsewhere dismiss it without a backdrop that would swallow the click.
  useEffect(() => {
    if (!open) return
    popoverRef.current?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true) } }
    const down = (e: PointerEvent) => {
      const target = e.target as Node
      if (!popoverRef.current?.contains(target) && !triggerRef.current?.contains(target)) close(false)
    }
    document.addEventListener('keydown', key, true)
    document.addEventListener('pointerdown', down)
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', down) }
  }, [open, close])

  useEffect(() => () => clearTimeout(timer.current), [])

  const flash = (what: 'reference' | 'inText' | 'both', message: string) => {
    setCopied(what); setAnnouncement(''); setTimeout(() => setAnnouncement(message), 20)
    clearTimeout(timer.current); timer.current = setTimeout(() => setCopied(null), COPIED_MS)
  }
  const fail = () => { setAnnouncement(''); setTimeout(() => setAnnouncement('Could not copy. Select the text and copy it by hand.'), 20) }
  const copyReference = () => formatted && copyFormatted(formatted.text, formatted.html).then(() => flash('reference', 'Reference copied.'), fail)
  const copyInText = () => inText && copyFormatted(inText).then(() => flash('inText', 'In-text citation copied.'), fail)
  const copyBoth = () => formatted && inText && copyFormatted(`${inText}\n\n${formatted.text}`, `<p>${inText.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p><p>${formatted.html}</p>`)
    .then(() => flash('both', 'Reference and in-text citation copied.'), fail)

  const editDetails = () => { close(false); navigate('/app/citations', { state: { prefill: paperToDraft(paper) } }) }

  const addToReferences = async () => {
    const request = paperSaveRequest(paper)
    if (!request) { setAnnouncement('This paper needs a title before it can be added.'); return }
    setAdding('busy')
    try {
      const existing = findDuplicate({ ...paperToDraft(paper) }, await citationApi.getLibrary())
      if (existing) { setAdding('done'); setAnnouncement('Already in your references.'); return }
      await citationApi.save(request)
      setAdding('done'); setAnnouncement('Added to your references.')
    } catch { setAdding('idle'); setAnnouncement('Could not add it to your references. Try again.') }
  }

  const linkedHtml = formatted?.html.replace(/<a /g, '<a target="_blank" rel="noopener noreferrer" ')
  const referenceWord = (p: Paper) => p.title ? '' : 'Reference needs a title.'

  return (
    <div className="relative">
      <button ref={triggerRef} type="button" onClick={() => open ? close(false) : setOpen(true)} aria-haspopup="dialog" aria-expanded={open}
        className={triggerClassName ?? 'flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12px] text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40'}>
        <Quote size={12} aria-hidden /> Cite
      </button>
      {open && createPortal(
        <div ref={popoverRef} role="dialog" aria-label="Cite this paper" tabIndex={-1} aria-busy={loading}
          className="fixed z-[71] flex flex-col overflow-y-auto rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl outline-none"
          style={{ left: placement?.left ?? MARGIN, top: placement?.top ?? MARGIN, width: Math.min(WIDTH, window.innerWidth - MARGIN * 2), maxHeight: placement?.maxHeight, visibility: placement ? 'visible' : 'hidden' }}>
          {placement && (
            <span aria-hidden className="absolute h-3 w-3 rotate-45 border-slate-200 bg-white"
              style={{ left: placement.arrow - 6, ...(placement.placeBelow ? { top: -6, borderTopWidth: 1, borderLeftWidth: 1 } : { bottom: -6, borderBottomWidth: 1, borderRightWidth: 1 }) }} />
          )}
          <div className="mb-2.5 flex items-center gap-2">
            <p className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-slate-600">Cite this paper</p>
            <Select value={style} aria-label="Citation style" wrapperClassName="w-auto" className="py-1 text-[12px]" onChange={e => setStyle(e.target.value as FormatStyle)}>
              {FORMAT_STYLES.map(s => <option key={s} value={s}>{FORMAT_LABELS[s]}</option>)}
            </Select>
            <button type="button" onClick={() => close(true)} aria-label="Close" title="Close (Esc)"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"><X size={15} /></button>
          </div>

          {warning && <p role="note" className="mb-2.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[12px] leading-snug text-amber-800">{warning}</p>}

          <section aria-label="Reference">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h3 className="text-[12px] font-semibold text-slate-800">Reference</h3>
              <CopyButton label="Copy" copied={copied === 'reference'} onClick={() => void copyReference()} disabled={!formatted} />
            </div>
            {formatted
              ? <p className="break-words rounded-lg bg-slate-50 px-2.5 py-2 font-serif text-[13px] leading-relaxed text-slate-900" data-testid="cite-reference" dangerouslySetInnerHTML={{ __html: linkedHtml! }} />
              : <p className="rounded-lg bg-slate-50 px-2.5 py-2 text-[13px] text-slate-700">{referenceWord(paper) || 'This reference could not be formatted. Check the paper details.'}</p>}
            {loading && <p className="mt-1 text-[11.5px] text-slate-600">Checking volume, issue and pages…</p>}
          </section>

          <section aria-label="In-text citation" className="mt-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h3 className="text-[12px] font-semibold text-slate-800">In-text</h3>
              <div role="radiogroup" aria-label="In-text form" className="flex rounded-lg border border-slate-200 p-0.5 text-[11.5px]">
                {(['parenthetical', 'narrative'] as const).map(v => (
                  <button key={v} type="button" role="radio" aria-checked={shownVariant === v} disabled={v === 'narrative' && !narrative} title={v === 'narrative' && !narrative ? 'Numbered styles have no narrative form' : undefined}
                    onClick={() => setVariant(v)}
                    className={`rounded-md px-2 py-0.5 capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 disabled:opacity-40 ${shownVariant === v ? 'bg-purple-tint font-medium text-purple-text' : 'text-slate-700 hover:bg-slate-50'}`}>{v}</button>
                ))}
              </div>
              <CopyButton label="Copy" copied={copied === 'inText'} onClick={() => void copyInText()} disabled={!inText} />
            </div>
            <p className="rounded-lg bg-slate-50 px-2.5 py-2 text-[13px] text-slate-900" data-testid="cite-in-text">{inText ?? 'Not available'}</p>
          </section>

          {gaps && (
            <p role="note" className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[12px] leading-snug text-amber-800">
              <AlertTriangle size={13} aria-hidden className="shrink-0" />
              <span>Incomplete: missing {gaps}</span>
              <button type="button" onClick={editDetails} className="ml-auto font-medium underline underline-offset-2 hover:text-amber-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50">Edit details</button>
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <CopyButton primary label="Copy reference + in-text" copied={copied === 'both'} onClick={() => void copyBoth()} disabled={!formatted || !inText} />
            <button type="button" onClick={() => void addToReferences()} disabled={adding === 'busy' || adding === 'done' || !formatted}
              className="inline-flex min-h-[28px] items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-[12px] font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 disabled:opacity-60">
              {adding === 'done' ? <Check size={13} aria-hidden /> : <BookPlus size={13} aria-hidden />}{adding === 'done' ? 'In your references' : adding === 'busy' ? 'Adding…' : 'Add to references'}
            </button>
            <span className="ml-auto flex items-center gap-1" role="group" aria-label="Export this paper">
              {([['BibTeX', 'references.bib', papersToBibTex, 'text/plain;charset=utf-8'], ['RIS', 'references.ris', papersToRis, 'application/x-research-info-systems']] as const).map(([label, file, write, mime]) => (
                <button key={label} type="button" disabled={!paper.title.trim()} onClick={() => downloadText(write([paper]), file, mime)}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 disabled:opacity-40">
                  <Download size={12} aria-hidden />{label}
                </button>
              ))}
            </span>
          </div>
          <div role="status" aria-live="polite" className="sr-only">{announcement}</div>
        </div>, document.body)}
    </div>
  )
}
