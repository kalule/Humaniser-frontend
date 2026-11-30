import { useCallback, useEffect, useId, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { systematicReviewApi } from '../../../api/systematicReview'
import { removalReasonLabel } from '../../../lib/chainingAids'
import type { SnowballRecord, SnowballRecordsPage } from '../../../types/systematicReview'
import { Notice } from '../../literatureReview/ui'
import { btn, inputClass } from '../../literatureReview/styles'

const PAGE = 25

type StatusFilter = 'all' | 'ready' | 'removed' | 'duplicate'
type DirectionFilter = 'all' | 'backward' | 'forward'

/** Where a record came from, in words: a backward record is in an included study's reference list; a forward one cites it. */
function cameFrom(r: SnowballRecord): string {
  const study = r.foundViaTitle ?? 'an included study'
  return r.direction === 'Backward' ? `In the reference list of: ${study}` : `Cites: ${study}`
}

function statusText(r: SnowballRecord): string {
  if (r.status === 'Ready') return 'Ready to screen'
  if (r.status === 'Duplicate') return 'Removed: a copy is already in your review'
  return `Removed by your filters: ${removalReasonLabel(r.reason)}`
}

/**
 * The records citation chaining added, so the student can check them before screening: what each is, which included study led to it,
 * and whether it is ready to screen or was removed (by which rule). Read-only. The counts come from the step.
 */
export function FoundRecords({ reviewId, counts, refreshKey }: { reviewId: string; counts: SnowballRecordsPage | null; refreshKey: number }) {
  const [status, setStatus] = useState<StatusFilter>('all')
  const [direction, setDirection] = useState<DirectionFilter>('all')
  const [items, setItems] = useState<SnowballRecord[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const statusId = useId()
  const directionId = useId()

  const load = useCallback(async (skip: number) => {
    setLoading(true)
    try {
      const page = await systematicReviewApi.getSnowballRecords(reviewId, {
        status: status === 'all' ? undefined : status, direction: direction === 'all' ? undefined : direction, skip, take: PAGE,
      })
      setItems(prev => (skip === 0 ? page.items : [...prev, ...page.items]))
      setTotal(page.total)
      setError(null)
    } catch {
      setError("Couldn't load the records this search found.")
    } finally {
      setLoading(false)
    }
  }, [reviewId, status, direction])
  useEffect(() => { void load(0) }, [load, refreshKey])

  const all = counts ? counts.ready + counts.removed + counts.duplicate : 0
  if (counts && all === 0) return null

  return (
    <section aria-labelledby="sr-chain-found" className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 id="sr-chain-found" className="text-[15px] font-semibold text-slate-900">Records found{counts ? ` (${all})` : ''}</h3>
      <p className="mt-0.5 text-[13px] text-slate-700">Check what the search added before you screen it. Removed records are not screened.</p>

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={statusId} className="block text-[13px] font-medium text-slate-900">Show</label>
          <select id={statusId} className={inputClass + ' !w-auto'} value={status} onChange={e => setStatus(e.target.value as StatusFilter)}>
            <option value="all">All{counts ? ` (${all})` : ''}</option>
            <option value="ready">Ready to screen{counts ? ` (${counts.ready})` : ''}</option>
            <option value="removed">Removed by filters{counts ? ` (${counts.removed})` : ''}</option>
            <option value="duplicate">Already in your review{counts ? ` (${counts.duplicate})` : ''}</option>
          </select>
        </div>
        <div>
          <label htmlFor={directionId} className="block text-[13px] font-medium text-slate-900">Direction</label>
          <select id={directionId} className={inputClass + ' !w-auto'} value={direction} onChange={e => setDirection(e.target.value as DirectionFilter)}>
            <option value="all">Both</option>
            <option value="backward">Backward (reference lists)</option>
            <option value="forward">Forward (citing papers)</option>
          </select>
        </div>
      </div>

      {error && <div className="mt-3"><Notice tone="error" role="alert">{error}</Notice></div>}

      <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
        {items.map(r => (
          <li key={r.paperId} className="px-3 py-2.5">
            <p className="break-words text-[14px] font-semibold leading-snug text-slate-900">{r.title || 'Untitled record'}</p>
            <p className="mt-0.5 text-[13px] text-slate-800">{[r.authors, r.publicationDate, r.journal].filter(Boolean).join(' · ')}</p>
            <p className="mt-0.5 text-[13px] text-slate-700">{cameFrom(r)}</p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-900">{statusText(r)}</p>
          </li>
        ))}
        {items.length === 0 && !loading && !error && <li className="px-3 py-6 text-center text-[13px] text-slate-700">No records match.</li>}
      </ul>

      <div className="mt-2 flex items-center gap-3" aria-live="polite">
        {items.length < total && (
          <button type="button" className={btn.secondary} disabled={loading} onClick={() => void load(items.length)}>
            {loading && <Loader2 size={14} className="animate-spin" aria-hidden />} Show more
          </button>
        )}
        <p className="text-[13px] text-slate-700">Showing {items.length} of {total}</p>
      </div>
    </section>
  )
}
