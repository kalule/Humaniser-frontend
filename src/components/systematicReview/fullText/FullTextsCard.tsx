import { useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import toast from 'react-hot-toast'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import type { LedgerCounts } from '../../../types/screeningLedger'
import type { FullTextScreeningSummary } from '../../../types/systematicReview'
import ConfirmActionModal from '../../app/ConfirmActionModal'
import OpenAccessFinder from '../../app/OpenAccessFinder'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * Where the full texts stand: how many reports are ready to assess, how many still need one, and how many could not be obtained. The
 * two bulk tools sit here: look for free copies, or assess everything still missing on its abstract only (with a confirmation that says
 * it is reported that way).
 *
 * In an AI-assisted review there are no ledger decisions, so the numbers come from the AI full-text summary (`aiSummary`): the records
 * still needing a PDF, and the rest that can be assessed.
 */
export function FullTextsCard({ reviewId, counts, aiSummary = null, onChanged }: {
  reviewId: string; counts: LedgerCounts | null; aiSummary?: FullTextScreeningSummary | null; onChanged: () => void
}) {
  const applyAbstractToAll = useSystematicReviewStore(s => s.useAbstractFallbackForAll)
  const [confirm, setConfirm] = useState(false)
  if (!counts && !aiSummary) return null
  const sought = aiSummary ? aiSummary.needsPdf : counts!.fullTextSought
  const ready = aiSummary ? Math.max(0, aiSummary.total - aiSummary.needsPdf) : counts!.fullTextAwaitingAssessment

  return (
    <section aria-labelledby="sr-ft-texts" className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 id="sr-ft-texts" className="text-[15px] font-semibold text-slate-900">Full texts</h3>
      <p className="mt-1 text-[14px] text-slate-900">
        {plural(ready, 'report')} ready to assess · {sought} still {sought === 1 ? 'needs' : 'need'} a full text
        {!aiSummary && counts && <> · {counts.fullTextUnavailable} not obtained</>}
      </p>
      {sought > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <OpenAccessFinder reviewId={reviewId} onFound={onChanged} />
          <button type="button" onClick={() => setConfirm(true)}
            className="rounded text-[13px] font-medium text-purple-deep underline outline-none hover:text-purple-accent focus-visible:ring-2 focus-visible:ring-purple-accent/40">
            Assess all {sought} on the abstract only
          </button>
          <span className="text-[13px] text-slate-700">Or upload a PDF on each record as you reach it.</span>
        </div>
      ) : (
        <p className="mt-1 text-[13px] text-slate-700">Every report in this stage has a full text, an abstract-only decision, or a recorded reason it was not obtained.</p>
      )}
      <AnimatePresence>
        {confirm && (
          <ConfirmActionModal
            title="Assess the rest on the abstract only?"
            message={`${plural(sought, 'report')} without a full text will be assessed on the abstract. They are reported as assessed on the abstract, not on the full text, and you can still upload a PDF for any of them later.`}
            confirmLabel="Assess on the abstract only"
            tone="reversible"
            onClose={() => setConfirm(false)}
            onConfirm={async () => {
              try {
                await applyAbstractToAll(reviewId)
                setConfirm(false)
                toast.success('Those reports will be assessed on their abstract.')
                onChanged()
              } catch {
                setConfirm(false)
                toast.error("Couldn't switch those reports to their abstract. Nothing was changed.")
              }
            }}
          />
        )}
      </AnimatePresence>
    </section>
  )
}
