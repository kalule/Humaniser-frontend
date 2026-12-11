import { useEffect, useRef, useState } from 'react'
import { Loader2, RefreshCw, X } from 'lucide-react'
import { systematicReviewApi } from '../../../api/systematicReview'
import {
  gradeStyle, levelsFor, keepEditsSentence, ratingState, sourceLabel, staleNote,
} from '../../../lib/gradingAids'
import type { GradingRating, GradingRecord } from '../../../types/systematicReview'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'
import { GradeChip } from './OutcomeTable'

const apiMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? fallback

function RatingBlock({ reviewId, rating, busy, act }: {
  reviewId: string
  rating: GradingRating
  busy: string | null
  act: (key: string, action: () => Promise<unknown>, failure: string) => void
}) {
  const state = ratingState(rating)
  const levels = levelsFor(rating)
  return (
    <li className="rounded-lg border border-slate-200 p-3">
      <fieldset disabled={busy !== null}>
        <legend className="text-[14px] font-semibold text-slate-900">{rating.label}</legend>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {levels.map(l => (
            <label key={l} className="flex items-center gap-1.5 text-[14px] text-slate-900">
              <input type="radio" name={`rating-${rating.id}`} checked={rating.rating === l}
                onChange={() => act(rating.id, () => systematicReviewApi.updateGradingRating(reviewId, rating.id, { rating: l }), "Couldn't save that rating.")} />
              <GradeChip value={l} />
            </label>
          ))}
        </div>
      </fieldset>
      {rating.aiRationale && state !== 'edited' && <p className="mt-2 text-[14px] text-slate-900">{rating.aiRationale}</p>}
      <p className="mt-1 text-[13px] text-slate-700">{sourceLabel(rating)}</p>
      {state === 'edited' && rating.aiRating && rating.aiRating !== 'Pending' && (
        <p className="text-[13px] text-slate-700">Before you changed it: {gradeStyle(rating.aiRating).label}</p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {state === 'ok' && !rating.checkedAt && (
          <button type="button" className={btn.small} disabled={busy !== null}
            onClick={() => act(rating.id, () => systematicReviewApi.updateGradingRating(reviewId, rating.id, { confirm: true }), "Couldn't save that.")}>Looks right</button>
        )}
        {state === 'edited' && (
          <button type="button" className={btn.small} disabled={busy !== null}
            onClick={() => act(rating.id, () => systematicReviewApi.updateGradingRating(reviewId, rating.id, { restoreAi: true }), "Couldn't put that back.")}>
            Put back the original rating</button>
        )}
        {rating.checkedAt && state !== 'edited' && <span className="self-center text-[13px] text-slate-700">Checked by you</span>}
      </div>
    </li>
  )
}

/**
 * One outcome, opened from the table: where its certainty started and what moved it, each rating with the reason it was made and who made it,
 * a labelled choice to change a rating (never a click that cycles), confirm it or put the original back, and a way to grade the outcome again that
 * keeps the ratings the student set unless they choose to replace them.
 */
export function OutcomePanel({ reviewId, record, onClose, onRecord, onChanged }: {
  reviewId: string
  record: GradingRecord
  onClose: () => void
  /** The outcome as the server now has it (after grading it again). */
  onRecord: (r: GradingRecord) => void
  /** A rating changed: reload the table and the review's counts. */
  onChanged: () => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [askRerun, setAskRerun] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => { closeRef.current?.focus() }, [record.outcomeVariableId])
  useEffect(() => { setAskRerun(false); setError(null) }, [record.outcomeVariableId])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const act = (key: string, action: () => Promise<unknown>, failure: string) => {
    setBusy(key)
    setError(null)
    void action().then(() => onChanged()).catch(err => setError(apiMessage(err, failure))).finally(() => setBusy(null))
  }

  const all = [...record.ratings, ...record.upgradeRatings]
  const edited = all.filter(r => r.isManualOverride).length
  const rerun = (keepEdits: boolean) => {
    setAskRerun(false)
    act('rerun', async () => onRecord(await systematicReviewApi.rerunGradingOutcome(reviewId, record.outcomeVariableId, keepEdits)),
      "Couldn't grade this outcome again. Your ratings were not changed.")
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30" onClick={onClose}>
      <aside role="dialog" aria-modal="true" aria-label={`Ratings for ${record.outcomeName}`} onClick={e => e.stopPropagation()}
        className="flex h-full w-full max-w-[640px] flex-col overflow-y-auto bg-white shadow-2xl">
        <header className="flex items-start gap-3 border-b border-slate-200 p-4">
          <div className="min-w-0 flex-1">
            <h3 className="text-[16px] font-semibold text-slate-900">{record.outcomeName}</h3>
            <p className="text-[13px] text-slate-700">Reported by {record.studyCount} {record.studyCount === 1 ? 'study' : 'studies'}</p>
            {record.inProtocol === false && (
              <p className="mt-1 text-[13px] font-medium text-amber-950">
                The protocol's outcomes do not name it. Grade it only if the review means to report it; otherwise untick it under “Outcomes to grade”.
              </p>
            )}
          </div>
          <button ref={closeRef} type="button" className={btn.small} aria-label="Close" onClick={onClose}><X size={14} aria-hidden /></button>
        </header>

        <div className="space-y-4 p-4">
          {error && <Notice tone="error" role="alert">{error}</Notice>}

          <section aria-label="Certainty" className="rounded-lg border border-slate-200 p-3">
            <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-slate-900">Certainty <GradeChip value={record.overall} /></p>
            <p className="mt-1 text-[14px] text-slate-900">{record.certaintyReason}</p>
            {record.stale && <p className="mt-1 text-[13px] font-medium text-amber-950">{staleNote(record)}</p>}
          </section>

          <ul className="space-y-3">
            {record.ratings.map(r => <RatingBlock key={r.id} reviewId={reviewId} rating={r} busy={busy} act={act} />)}
            {record.upgradeRatings.map(r => <RatingBlock key={r.id} reviewId={reviewId} rating={r} busy={busy} act={act} />)}
          </ul>

          <section aria-label="Grade this outcome again" className="border-t border-slate-200 pt-3">
            {askRerun ? (
              <div className="space-y-2">
                <Notice tone="warning">{keepEditsSentence(edited)}</Notice>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btn.primary} onClick={() => rerun(true)}>Keep my ratings</button>
                  <button type="button" className={btn.secondary} onClick={() => rerun(false)}>Replace everything</button>
                  <button type="button" className={btn.secondary} onClick={() => setAskRerun(false)}>Cancel</button>
                </div>
              </div>
            ) : (
              <button type="button" className={record.stale ? btn.primary : btn.secondary} disabled={busy !== null || record.noEvidence}
                onClick={() => (edited > 0 ? setAskRerun(true) : rerun(true))}>
                {busy === 'rerun' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />} Grade this outcome again
              </button>
            )}
          </section>
        </div>
      </aside>
    </div>
  )
}
