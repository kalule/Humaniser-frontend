import { useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { systematicReviewApi } from '../../../api/systematicReview'
import type { ExtractionVariable } from '../../../types/systematicReview'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'

const apiMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? fallback

/**
 * Which extracted variables are outcomes to grade. GRADE rates certainty per outcome (a result the review measures), not per descriptive
 * field. Ticking and unticking here changes the same flag as Data Extraction; nothing is deleted when one is unticked, and its ratings come
 * back if it is ticked again.
 */
export function OutcomesPanel({ reviewId, variables, locked, onChanged, onGoToExtraction }: {
  reviewId: string
  variables: ExtractionVariable[]
  /** True while a run is grading: the list of outcomes does not change under it. */
  locked: boolean
  onChanged: () => Promise<void> | void
  onGoToExtraction: () => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const guard = async (key: string, action: () => Promise<unknown>, failure: string) => {
    setBusy(key)
    setError(null)
    try { await action(); await onChanged() } catch (err) { setError(apiMessage(err, failure)) } finally { setBusy(null) }
  }

  const outcomes = variables.filter(v => v.isOutcome)

  return (
    <section aria-labelledby="sr-gr-outcomes" className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 id="sr-gr-outcomes" className="text-[15px] font-semibold text-slate-900">Outcomes to grade</h3>
      <p className="mt-0.5 max-w-3xl text-[13px] text-slate-700">
        Tick the extracted variables that record a <strong>result</strong> the review measures (an efficacy measure, a symptom score, an event rate, an adverse
        event), not a descriptive field such as sample size. Unticking one keeps its ratings.
      </p>

      {variables.length === 0 ? (
        <div className="mt-3">
          <Notice tone="info">No extraction variables yet. Outcomes are chosen from what you extract.</Notice>
          <button type="button" className={btn.secondary + ' mt-2'} onClick={onGoToExtraction}>Go to data extraction</button>
        </div>
      ) : (
        <>
          <fieldset className="mt-3" disabled={locked || busy !== null}>
            <legend className="sr-only">Outcomes to grade</legend>
            <ul className="grid gap-1 sm:grid-cols-2">
              {variables.map(v => (
                <li key={v.id}>
                  <label className="flex items-center gap-2 text-[14px] text-slate-900">
                    <input type="checkbox" checked={v.isOutcome}
                      onChange={e => void guard(v.id, () => systematicReviewApi.updateExtractionVariable(reviewId, v.id, { isOutcome: e.target.checked }), "Couldn't save that change.")} />
                    {v.name}
                    {busy === v.id && <Loader2 size={13} className="animate-spin text-purple-accent" aria-hidden />}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" className={btn.secondary} disabled={locked || busy !== null || outcomes.length === variables.length}
              onClick={() => void guard('ai', () => systematicReviewApi.suggestOutcomeFlags(reviewId), "Couldn't get a suggestion. Tick the outcomes yourself.")}>
              {busy === 'ai' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Sparkles size={14} aria-hidden />} Let the model suggest outcomes
            </button>
            <span className="text-[13px] text-slate-700">{outcomes.length === 0 ? 'No outcome chosen yet.' : `${outcomes.length} chosen.`}</span>
          </div>
        </>
      )}
      {error && <div className="mt-3"><Notice tone="error" role="alert">{error}</Notice></div>}
    </section>
  )
}
