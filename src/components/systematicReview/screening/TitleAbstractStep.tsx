import type { SystematicReviewDetail } from '../../../types/systematicReview'
import LedgerScreeningSection from '../../app/screening/LedgerScreeningSection'
import { useSaveTracker } from '../saveTracker'
import { AiScreeningMatrix } from './AiScreeningMatrix'

/**
 * Step 5 of a systematic review. In reviewer-led screening (the default for new reviews) you decide each record yourself, one at
 * a time, with your own Include and Exclude terms marked and every decision kept in the record; the AI only suggests. Reviews
 * started before reviewer-led screening existed keep the AI matrix and can switch. The AI controls say what a run will cost.
 */
export function TitleAbstractStep({ detail }: { detail: SystematicReviewDetail }) {
  const tracker = useSaveTracker()
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[20px] font-bold text-slate-900">Title and abstract screening</h2>
        <p className="mt-0.5 text-[14px] text-slate-800">
          Read each record's title and abstract and decide whether it could meet your criteria. Records you include go on to full text.
        </p>
      </div>

      {detail.criteria.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-14 text-center">
          <p className="text-[14px] font-semibold text-slate-900">No eligibility criteria yet.</p>
          <p className="mt-1 text-[13px] text-slate-700">Add at least one in Eligibility Criteria before screening.</p>
        </div>
      ) : (
        <LedgerScreeningSection reviewId={detail.id} stage="TitleAbstract" onChanged={tracker.markSaved}>
          {mode => <AiScreeningMatrix reviewId={detail.id} detail={detail} onSaved={tracker.markSaved} mode={mode} />}
        </LedgerScreeningSection>
      )}
    </div>
  )
}
