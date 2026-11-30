import { useState, type ReactNode } from 'react'
import { Check, ExternalLink, Loader2 } from 'lucide-react'
import { cn } from '../../lib/utils'
import { authorLine } from '../../lib/deepResearch'
import { joinMeta, type SourceGroup } from '../../lib/deepResearchView'
import { exceptionLabels, quoteUnder } from '../../lib/deepResearchResultsView'

/**
 * The one source list on the results page. The drawer, the "Evidence by question" rows and the References block all render
 * it, so a source looks and reads the same wherever it appears.
 *
 *  - `compact`: one line (number, title, year, venue), with the quote underneath only when there is one. Used under a question.
 *  - `full`: adds authors, DOI and the whole quote. Used in the drawer and References.
 *
 * A label is shown only for an exception (Contradicts, No effect, Abstract only); a plain supporting source has none.
 */

export interface SourceListProps {
  items: SourceGroup[]
  numbers: Map<string, number>
  variant: 'compact' | 'full'
  /** Prefix for the DOM ids, so one source shown in two places never gets the same id twice. */
  idPrefix: string
  /** The source to mark as the current one (the one a citation chip opened). */
  highlightId?: string | null
  /** Narrows quotes and labels to one question (the accordion rows). */
  questionId?: string
  /** What a title click does: open that source in the drawer. */
  onOpen?: (id: string) => void
  /** A line under the facts, such as why a source was left out. */
  note?: (g: SourceGroup) => string | undefined
  /** Cite button and details, for the drawer. */
  actions?: {
    isAdded: (g: SourceGroup) => boolean
    busyId: string | null
    onCite: (g: SourceGroup) => void
    renderDetail: (g: SourceGroup) => ReactNode
  }
  label?: string
}

function Quote({ text, clampAt = 200 }: { text: string; clampAt?: number }) {
  const [open, setOpen] = useState(false)
  const long = text.length > clampAt
  return (
    <span className="mt-1 block">
      <span className={cn('block text-[13px] italic leading-relaxed text-slate-600', long && !open && 'line-clamp-2')}>&ldquo;{text}&rdquo;</span>
      {long && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}
          className="mt-0.5 rounded text-[12px] font-medium text-purple-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
          {open ? 'Show less' : 'Show more'}
        </button>
      )}
    </span>
  )
}

export function SourceList({ items, numbers, variant, idPrefix, highlightId, questionId, onOpen, note, actions, label }: SourceListProps) {
  const [detailId, setDetailId] = useState<string | null>(null)
  const full = variant === 'full'
  return (
    <ul aria-label={label ?? 'Sources'} className="divide-y divide-slate-100">
      {items.map(g => {
        const n = numbers.get(g.id)
        const quote = full ? (g.links.find(l => l.decision === 'Accepted' && l.quote)?.quote ?? g.links.find(l => l.quote)?.quote ?? null) : quoteUnder(g, questionId ?? '')
        const labels = exceptionLabels(g, questionId)
        const extra = note?.(g)
        const current = highlightId === g.id
        const added = actions?.isAdded(g) ?? false
        return (
          <li key={g.id} id={`${idPrefix}-${g.id}`} data-source-id={g.id} aria-current={current ? 'true' : undefined}
            className={cn('py-2.5', current && '-mx-2 rounded-lg bg-purple-tint/60 px-2')}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[14px] leading-snug text-slate-900">
                  {n ? <span className="mr-1.5 tabular-nums text-slate-600">[{n}]</span> : null}
                  {onOpen
                    ? <button type="button" onClick={() => onOpen(g.id)} className="rounded text-left font-medium text-slate-900 hover:text-purple-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">{g.title}</button>
                    : <span className="font-medium">{g.title}</span>}
                </p>
                {full && <p className="mt-0.5 text-[12px] text-slate-600">{authorLine(g)}</p>}
                <p className="mt-0.5 text-[12px] text-slate-600">
                  {joinMeta(full ? '' : String(g.year ?? 'n.d.'), g.journal)}
                  {labels.map((l, i) => (
                    <span key={l} className={cn(l === 'Contradicts' ? 'text-amber-800' : l === 'No effect' ? 'text-sky-800' : 'text-slate-600', (i > 0 || !full || g.journal) && 'ml-2', 'font-medium')}>{l}</span>
                  ))}
                </p>
                {full && g.doi && (
                  <a href={`https://doi.org/${g.doi}`} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-[12px] text-slate-600 hover:text-purple-deep hover:underline">
                    DOI {g.doi} <ExternalLink size={11} aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span>
                  </a>
                )}
                {extra && <p className="mt-0.5 text-[12px] text-slate-600">{extra}</p>}
                {quote && <Quote text={quote} />}
              </div>
              {actions && (
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {added
                    ? <span className="inline-flex min-h-8 items-center gap-1 text-[12px] font-medium text-slate-600"><Check size={13} aria-hidden="true" /> Added</span>
                    : g.bucket === 'used' && g.verification === 'Verified' && (
                      <button type="button" disabled={actions.busyId === g.id} onClick={() => actions.onCite(g)} title="Add to your references"
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-[12px] font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 disabled:opacity-60">
                        {actions.busyId === g.id && <Loader2 size={12} className="animate-spin" aria-hidden="true" />} Cite
                      </button>
                    )}
                  <button type="button" aria-expanded={detailId === g.id} onClick={() => setDetailId(detailId === g.id ? null : g.id)}
                    className="min-h-8 rounded px-1 text-[12px] font-medium text-purple-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
                    {detailId === g.id ? 'Hide details' : 'Details'}
                  </button>
                </div>
              )}
            </div>
            {actions && detailId === g.id && <div className="mt-3 rounded-xl border border-slate-200 p-4">{actions.renderDetail(g)}</div>}
          </li>
        )
      })}
    </ul>
  )
}
