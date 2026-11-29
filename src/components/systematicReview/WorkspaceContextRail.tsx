import { Lock } from 'lucide-react'
import type { SystematicReviewDetail } from '../../types/systematicReview'
import { formatDate } from '../../lib/utils'
import { yearOf } from '../../lib/systematicReviewEligibility'

/**
 * Right-hand context: the research question and a read-only summary of sources and filters. Editing happens in one place only,
 * the Eligibility Criteria step; "Edit" goes there. Stacks under the main content on narrow screens.
 */
export function WorkspaceContextRail({ detail, onEditFilters }: { detail: SystematicReviewDetail; onEditFilters: () => void }) {
  const p = detail.protocol
  const from = yearOf(p.dateRangeStart)
  const to = yearOf(p.dateRangeEnd)
  const years = from == null && to == null ? 'Any' : `${from ?? 'Any'} – ${to ?? 'now'}`

  return (
    <aside aria-label="Review summary" className="space-y-5 text-[13px]">
      <section>
        <h2 className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-slate-700">Research question</h2>
        <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 leading-relaxed text-slate-900">{detail.researchQuestion || '—'}</p>
      </section>

      <section>
        <div className="mb-1.5 flex items-center justify-between">
          <h2 className="text-[12px] font-semibold uppercase tracking-wide text-slate-700">Sources and filters</h2>
          <button type="button" onClick={onEditFilters} className="rounded text-[13px] font-medium text-purple-deep underline outline-none hover:text-purple-accent focus-visible:ring-2 focus-visible:ring-purple-accent/40">
            Edit<span className="sr-only"> sources and filters</span>
          </button>
        </div>
        <dl className="space-y-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-800">
          <div>
            <dt className="text-slate-600">Sources</dt>
            <dd className="font-medium text-slate-900">
              {p.databasesSearched.length ? p.databasesSearched.join(', ') : <span className="text-amber-text">None chosen yet</span>}
            </dd>
          </div>
          <div className="flex justify-between gap-2"><dt className="text-slate-600">Years</dt><dd className="font-medium text-slate-900">{years}</dd></div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-600">Abstract required</dt><dd className="font-medium text-slate-900">{p.abstractRequired ? 'Yes' : 'No'}</dd>
          </div>
          {p.minCitations > 0 && (
            <div className="flex justify-between gap-2"><dt className="text-slate-600">Min citations</dt><dd className="font-medium text-slate-900">{p.minCitations}</dd></div>
          )}
        </dl>
      </section>

      <section>
        <h2 className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-slate-700">Protocol</h2>
        <p className="flex items-center gap-1.5 text-slate-800">
          {p.lockedAt
            ? <><Lock size={13} aria-hidden /> Locked on {formatDate(p.lockedAt)}</>
            : 'Not locked. Criteria can still change freely.'}
        </p>
      </section>
    </aside>
  )
}
