import { useState } from 'react'
import { AlertTriangle, Loader2, Lock } from 'lucide-react'
import toast from 'react-hot-toast'
import type { SystematicReviewDetail } from '../../types/systematicReview'
import { formatDate } from '../../lib/utils'
import { yearOf } from '../../lib/systematicReviewEligibility'

/**
 * Right-hand context: the research question and a read-only summary of sources and filters. Editing happens in one place only,
 * the Eligibility Criteria step; "Edit" goes there. Stacks under the main content on narrow screens.
 */
export function WorkspaceContextRail({ detail, onEditFilters, onLockProtocol }: {
  detail: SystematicReviewDetail
  onEditFilters: () => void
  /** Locks the protocol. When given, the unlocked-with-records warning offers a Lock protocol button. */
  onLockProtocol?: () => Promise<void>
}) {
  const [confirming, setConfirming] = useState(false)
  const [locking, setLocking] = useState(false)
  const lock = async () => {
    setLocking(true)
    try { await onLockProtocol?.(); setConfirming(false) } catch { toast.error("Couldn't lock the protocol. Please try again.") } finally { setLocking(false) }
  }
  const p = detail.protocol
  const dedup = detail.latestDedupeRun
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
            {p.lockedAt ? 'View' : 'Edit'}<span className="sr-only"> sources and filters</span>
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
          <div className="flex justify-between gap-2"><dt className="text-slate-600">Language</dt><dd className="font-medium text-slate-900">{p.language === 'en' ? 'English' : p.language ?? 'All'}</dd></div>
          {dedup
            // Once dedup has run the setting has been applied, so say what it removed instead of repeating the setting.
            ? <div className="flex justify-between gap-2"><dt className="text-slate-600">Excluded, no abstract</dt><dd className="font-medium text-slate-900">{dedup.excludedWithoutAbstract}</dd></div>
            : <div className="flex justify-between gap-2"><dt className="text-slate-600">Abstract required</dt><dd className="font-medium text-slate-900">{p.abstractRequired ? 'Yes' : 'No'}</dd></div>}
          {p.minCitations > 0 && (
            <div className="flex justify-between gap-2"><dt className="text-slate-600">Min citations</dt><dd className="font-medium text-slate-900">{p.minCitations}</dd></div>
          )}
        </dl>
      </section>

      <section>
        <h2 className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-slate-700">Protocol</h2>
        {p.lockedAt ? (
          <p className="flex items-center gap-1.5 text-slate-800"><Lock size={13} aria-hidden /> Locked on {formatDate(p.lockedAt)}</p>
        ) : detail.paperCount > 0 ? (
          // Records exist, so searching has begun and the protocol should be fixed. Warn rather than silently read as "free to change".
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-text">
            <p className="flex items-start gap-1.5">
              <AlertTriangle size={14} aria-hidden className="mt-0.5 shrink-0" />
              <span><strong className="font-semibold">Protocol not locked.</strong> Searches have run. Once locked, criteria edits need a logged amendment with a reason.</span>
            </p>
            {onLockProtocol && !confirming && (
              <button type="button" onClick={() => setConfirming(true)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-slate-900 outline-none hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-purple-accent/40">
                <Lock size={13} aria-hidden /> Lock protocol
              </button>
            )}
            {onLockProtocol && confirming && (
              <div className="mt-2 text-slate-900">
                <p className="text-[12.5px]">Lock now? Criteria, sources, filters and search strings become read-only unless you amend with a reason.</p>
                <div className="mt-1.5 flex gap-2">
                  <button type="button" onClick={lock} disabled={locking}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-purple-accent px-3 py-1.5 text-[12.5px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 disabled:opacity-60">
                    {locking && <Loader2 size={12} className="animate-spin" aria-hidden />} Lock protocol
                  </button>
                  <button type="button" onClick={() => setConfirming(false)} disabled={locking}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[12.5px] font-medium text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="text-slate-800">Not locked. Criteria can still change freely.</p>
        )}
      </section>
    </aside>
  )
}
