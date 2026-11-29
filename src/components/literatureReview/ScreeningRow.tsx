import { memo, useEffect, useRef, type KeyboardEvent } from 'react'
import { Check, FileText, X } from 'lucide-react'
import type { Reason, ScreeningItem } from '../../lib/literatureReview'
import { SCREENING_STATES, stateLabel } from '../../lib/literatureReview'
import { verdictLabel } from '../../lib/literatureReviewScreening'
import { DECISION_LABELS, displayTitle, includeLabel, splitHighlights, studentDecision, type DecisionKind } from '../../lib/literatureReviewTriage'
import { Chip } from './ui'
import { btn, inputClass } from './styles'
import { cn } from '../../lib/utils'

/** Text with the search terms marked. A <mark> is read as "highlighted" by screen readers and is not colour alone (it is also a different background weight). */
export function Highlighted({ text, terms }: { text: string; terms: readonly string[] }) {
  const parts = splitHighlights(text, terms)
  if (parts.length === 1 && !parts[0].hit) return <>{text}</>
  return <>{parts.map((p, i) => p.hit ? <mark key={i} className="rounded-sm bg-yellow-200 px-0.5 text-slate-900">{p.text}</mark> : <span key={i}>{p.text}</span>)}</>
}

const OPTIONS: { value: DecisionKind; icon: typeof Check }[] = [
  { value: 'include', icon: Check },
  { value: 'fulltext', icon: FileText },
  { value: 'exclude', icon: X },
]

/**
 * The reviewer's decision on one paper: Include, Needs full text or Exclude, with the current one marked. A radiogroup with one tab stop;
 * the arrow keys only move focus (choosing saves a decision, so it takes Space or Enter, never a stray arrow). The chosen option is
 * shown by a filled dot, a heavier border and its aria-checked state, not by colour alone.
 */
export function DecisionControl({ value, includeText, disabled, onChoose, label }: {
  value: DecisionKind | null; includeText: string; disabled?: boolean; onChoose: (kind: DecisionKind) => void; label: string
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const move = (from: number, step: number) => refs.current[(from + step + OPTIONS.length) % OPTIONS.length]?.focus()
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(i, 1) }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(i, -1) }
    else if (e.key === 'Home') { e.preventDefault(); refs.current[0]?.focus() }
    else if (e.key === 'End') { e.preventDefault(); refs.current[OPTIONS.length - 1]?.focus() }
  }
  const tabStop = Math.max(0, OPTIONS.findIndex(o => o.value === value))
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1">
      {OPTIONS.map((o, i) => {
        const checked = o.value === value
        const Icon = o.icon
        return (
          <button key={o.value} ref={el => { refs.current[i] = el }} type="button" role="radio" aria-checked={checked} disabled={disabled}
            tabIndex={i === tabStop ? 0 : -1} onClick={() => onChoose(o.value)} onKeyDown={e => onKeyDown(e, i)}
            className={cn('inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 disabled:cursor-not-allowed disabled:opacity-50',
              checked ? 'border-2 border-purple-accent bg-purple-tint text-purple-text' : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50')}>
            <span aria-hidden>{checked ? '●' : '○'}</span>
            <Icon size={13} aria-hidden />
            {o.value === 'include' ? includeText : DECISION_LABELS[o.value]}
          </button>
        )
      })}
    </div>
  )
}

interface RowProps {
  item: ScreeningItem
  reasons: Reason[]
  bulkOn: boolean
  canChangeReview: boolean
  selected: boolean
  focused: boolean
  expanded: boolean
  busy: boolean
  reasonOpen: boolean
  terms: readonly string[]
  onToggle: (id: string, range: boolean) => void
  onFocusRow: (id: string) => void
  onToggleAbstract: (id: string) => void
  onDecide: (item: ScreeningItem, kind: DecisionKind, reasonCode?: string) => void
  onUndo: (item: ScreeningItem) => void
  onOpenReason: (id: string | null) => void
  /** Opens the Extract sub-step, where full text is fetched or uploaded. */
  onGoExtract?: () => void
}

/** One paper in the screening list. Controlled by the panel, which owns the decisions, the focused paper and the shortcuts. */
export const ScreeningRow = memo(function ScreeningRow(p: RowProps) {
  const { item, focused, expanded, busy, reasonOpen, terms } = p
  const tone = SCREENING_STATES.find(s => s.state === item.state)?.tone ?? ''
  const reasonSelect = useRef<HTMLSelectElement>(null)
  useEffect(() => { if (reasonOpen) reasonSelect.current?.focus() }, [reasonOpen])

  const mine = studentDecision(item)
  // When decisions move papers in and out of the review, a paper already in it can be decided too: excluding takes it out.
  const canDecide = !item.inPool || p.canChangeReview
  // The AI's own reason, shown when the card's text is the reviewer's decision (or the date range) rather than the AI's.
  const showAi = item.aiVerdict !== 'Pending' && !!item.aiReason && item.explanation !== item.aiReason
  const excludeReasons = p.reasons.filter(r => r.code !== 'NEEDS_FULLTEXT')
  const title = displayTitle(item.title)
  const choose = (kind: DecisionKind) => {
    if (kind === 'exclude') p.onOpenReason(reasonOpen ? null : item.candidateId)
    else p.onDecide(item, kind)
  }
  return (
    <li data-candidate={item.candidateId} aria-current={focused ? 'true' : undefined} onFocusCapture={() => { if (!focused) p.onFocusRow(item.candidateId) }}
      onClick={() => { if (!focused) p.onFocusRow(item.candidateId) }}
      className={cn('rounded-lg border p-3', p.selected ? 'border-purple-accent bg-purple-tint/30' : 'border-slate-200', focused && 'ring-2 ring-purple-accent/50')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        {p.bulkOn ? (
          <input type="checkbox" checked={p.selected} className="mt-1 h-4 w-4 shrink-0 accent-purple-accent" aria-label={`Select ${item.title}`}
            onChange={e => p.onToggle(item.candidateId, (e.nativeEvent as MouseEvent).shiftKey === true)} />
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-medium text-slate-900 [overflow-wrap:anywhere]"><Highlighted text={title} terms={terms} /></p>
          <p className="text-[12px] text-slate-600">
            {item.authors || 'Unknown authors'}{item.year ? ` · ${item.year}` : ''}{item.journal ? ` · ${item.journal}` : ''}
            {item.citations > 0 ? ` · ${item.citations} citation${item.citations === 1 ? '' : 's'}` : ''}
            {item.source ? ` · ${item.source}` : ''}
            {item.inPool ? ' · in the review' : item.removedFromReview ? ' · taken out of the review' : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {item.strength === 'Strong' ? <Chip className="border-green-300 bg-green-50 text-green-900">{item.state === 'Suggested' ? '✓ Strong suggestion' : '✓ Strong match'}</Chip> : null}
          {item.strength === 'Partial' ? <Chip className="border-amber-300 bg-amber-50 text-amber-950">◐ Partial match</Chip> : null}
          <Chip className={tone}>{stateLabel(item.state)}</Chip>
        </div>
      </div>
      {/* For the reviewer's own exclusion the explanation is the reason label itself; say it once, then the note if there is one. */}
      <p className="mt-1.5 text-[13px] text-slate-800">
        {item.reasonLabel ? <span className="font-medium">{item.reasonLabel}.</span> : null}
        {item.explanation && item.explanation !== item.reasonLabel ? <>{item.reasonLabel ? ' ' : ''}<Highlighted text={item.explanation} terms={terms} /></> : null}
        {item.studentNote ? <span className="text-slate-700"> Note: {item.studentNote}</span> : null}
      </p>
      {item.state === 'AwaitingFullText' ? (
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[12px] text-sky-900">
          <span className="font-medium">Next:</span>
          {item.inPool
            ? <span>in the review. Look up a free copy or upload the PDF in Extract.</span>
            : <span>joins the review when you continue; then look up a free copy or upload the PDF in Extract.</span>}
          {item.inPool && p.onGoExtract ? <button type="button" className="rounded font-medium underline outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40" onClick={p.onGoExtract}>Go to Extract</button> : null}
        </p>
      ) : null}
      {item.strength === 'Partial' ? (
        <p className="mt-1 text-[12px] text-amber-900">
          Only a partial match{item.abstract ? '' : ' (judged on the title only)'}: {item.state === 'Suggested' ? "read the AI's reason before including it." : 'check that it belongs in the review.'}
        </p>
      ) : null}
      {showAi ? (
        <p className="mt-1 text-[12px] text-slate-600"><span className="font-medium">AI verdict: {verdictLabel(item.aiVerdict)}.</span> <Highlighted text={item.aiReason} terms={terms} /></p>
      ) : null}
      {item.abstract ? (
        <div className="mt-1 text-[13px] text-slate-700">
          <button type="button" aria-expanded={expanded} onClick={() => p.onToggleAbstract(item.candidateId)} className="rounded font-medium text-slate-800 underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-purple-accent/40">
            {expanded ? 'Hide abstract' : 'Abstract'}
          </button>
          {expanded ? <p className="mt-1"><Highlighted text={item.abstract} terms={terms} /></p> : null}
        </div>
      ) : null}
      {canDecide ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <DecisionControl value={mine} includeText={includeLabel(item)} disabled={busy} onChoose={choose} label={`Your decision on ${title}`} />
          {mine ? <button type="button" disabled={busy} onClick={() => p.onUndo(item)} className={btn.small}>Undo my decision</button> : null}
        </div>
      ) : null}
      {reasonOpen ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label htmlFor={`lr-reason-${item.candidateId}`} className="text-[13px] text-slate-800">Why exclude it?</label>
          {/* Choosing the reason saves the exclusion, so the keyboard path is E, arrow to a reason, Enter. */}
          <select ref={reasonSelect} id={`lr-reason-${item.candidateId}`} value="" disabled={busy} className={inputClass + ' w-auto py-1'}
            onChange={e => { if (e.target.value) p.onDecide(item, 'exclude', e.target.value) }}
            onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); p.onOpenReason(null) } }}>
            <option value="">Choose a reason</option>
            {excludeReasons.map(r => <option key={r.code} value={r.code}>{r.label}</option>)}
          </select>
          <button type="button" className={btn.small} onClick={() => p.onOpenReason(null)}>Cancel</button>
        </div>
      ) : null}
    </li>
  )
})
