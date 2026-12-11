import { useCallback, useEffect, useState } from 'react'
import { Ruler } from 'lucide-react'
import { literatureReviewApi } from '../../api/literatureReview'
import { errorMessage, isRunActive, type ConstructCheck as Estimate } from '../../lib/literatureReview'
import { useRunPoll } from '../../hooks/useRunPoll'
import { Notice, RunBanner } from './ui'
import { btn } from './styles'

/**
 * "Check constructs" (review 398a5e8f, D-5): reviews extracted before the outcome-construct columns existed have studies with no recorded
 * construct, so the check cannot tell whether a figure measures the review's outcome. Reading those columns is a paid step the author
 * starts here: the estimate is shown first, confirmed, then run in the background. Hidden when nothing is left to check.
 */
export function ConstructCheck({ reviewId, onFinished }: { reviewId: string; onFinished: () => void }) {
  const [estimate, setEstimate] = useState<Estimate | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadEstimate = useCallback(() => {
    literatureReviewApi.constructCheckEstimate(reviewId).then(setEstimate).catch(() => setEstimate(null))
  }, [reviewId])
  useEffect(loadEstimate, [loadEstimate])
  const fetchRun = useCallback(() => literatureReviewApi.latestRun(reviewId, 'Constructs'), [reviewId])
  const run = useRunPoll(fetchRun, () => { loadEstimate(); onFinished() })
  const active = isRunActive(run.run)

  const start = async () => {
    if (!estimate) return
    setBusy(true); setError(null)
    try {
      run.setRun(await literatureReviewApi.startConstructCheck(reviewId, estimate.studiesToCheck))
      setConfirming(false)
    } catch (e) {
      setError(errorMessage(e, 'The construct check could not be started.'))
      loadEstimate()
    } finally { setBusy(false) }
  }

  const toCheck = estimate?.studiesToCheck ?? 0
  // Nothing to check and no run to report: show nothing.
  if (toCheck === 0 && !run.run) return null
  const n = toCheck
  const label = `Check constructs for ${n} ${n === 1 ? 'source' : 'sources'} – about ${estimate?.totalCredits ?? 0} credits`

  return (
    <section aria-label="Check constructs" className="rounded-lg border border-slate-200 bg-white p-3" data-testid="construct-check">
      {toCheck > 0 && !active ? (
        <>
          <p className="text-[13px] text-slate-700">
            {n} {n === 1 ? 'source has' : 'sources have'} no recorded outcome construct, so the check cannot tell whether {n === 1 ? 'its figures measure' : 'their figures measure'} {estimate?.outcome ?? "the review's outcome"}.
          </p>
          {estimate && !estimate.available ? <p className="mt-1 text-[12px] text-slate-600">{estimate.reason ?? 'The construct check is not available right now.'}</p> : null}
          {!confirming ? (
            <button type="button" className={`${btn.secondary} mt-2`} disabled={busy || !estimate?.available} onClick={() => setConfirming(true)}>
              <Ruler size={16} aria-hidden /> {label}
            </button>
          ) : (
            <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Confirm the construct check">
              <span className="text-[13px] text-slate-900">
                This reads the outcome construct, instruments and relation for {n} {n === 1 ? 'source' : 'sources'} at {estimate?.creditsPerStudy ?? 1} {estimate?.creditsPerStudy === 1 ? 'credit' : 'credits'} each (about {estimate?.totalCredits ?? 0} credits).
              </span>
              <button type="button" className={btn.primary} disabled={busy} onClick={() => void start()}>Run the check</button>
              <button type="button" className={btn.secondary} disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
            </div>
          )}
        </>
      ) : null}
      <div className="mt-2 space-y-2">
        <RunBanner run={run.run} label="Checking constructs" />
        {error ? <Notice tone="error">{error}</Notice> : null}
      </div>
    </section>
  )
}
