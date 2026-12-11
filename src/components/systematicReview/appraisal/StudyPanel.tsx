import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, RefreshCw, X } from 'lucide-react'
import { systematicReviewApi } from '../../../api/systematicReview'
import { keepEditsSentence, ratingBasis, ratingNote, ratingState, recordBasis, basisLabel } from '../../../lib/appraisalAids'
import { APPRAISAL_TOOLS, levelOf } from '../../../lib/appraisalTools'
import type { AppraisalRecord, RiskOfBiasTool } from '../../../types/systematicReview'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'
import { LevelChip } from './AppraisalTable'

const apiMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? fallback

/** The text with the first occurrence of the quote marked, or the text alone when the quote is not in it word for word. */
function Highlighted({ text, quote }: { text: string; quote: string | null }) {
  const at = quote ? text.toLowerCase().indexOf(quote.toLowerCase()) : -1
  if (!quote || at < 0) return <>{text}</>
  return <>{text.slice(0, at)}<mark ref={el => el?.scrollIntoView?.({ block: 'nearest' })} className="rounded bg-yellow-200 px-0.5 text-slate-900">{text.slice(at, at + quote.length)}</mark>{text.slice(at + quote.length)}</>
}

/**
 * One study, opened from the table: the text the model read next to each domain's rating, with the quote the rating rests on marked in that
 * text. The student sets a rating deliberately (a labelled choice, never a click that cycles), confirms the model's rating as read, puts the
 * model's rating back, or has the study assessed again, with a choice to keep the ratings they set.
 */
export function StudyPanel({ reviewId, record, tool, reviewTool, onClose, onRecord, onChanged }: {
  reviewId: string
  record: AppraisalRecord
  /** The tool this study is rated with. */
  tool: RiskOfBiasTool
  /** The review's tool: what the study goes back to when it has no tool of its own. Defaults to `tool`. */
  reviewTool?: RiskOfBiasTool
  onClose: () => void
  /** The study as the server now has it (after a re-read). */
  onRecord: (r: AppraisalRecord) => void
  /** A rating changed: reload the table and the review's counts. */
  onChanged: () => void
}) {
  const info = APPRAISAL_TOOLS[tool]
  const hasFullText = record.fullTextStatus === 'PdfUploaded'
  const [view, setView] = useState<'abstract' | 'fullText'>(hasFullText ? 'fullText' : 'abstract')
  const [fullText, setFullText] = useState<string | null | undefined>(undefined)
  const [quote, setQuote] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [askRerun, setAskRerun] = useState(false)
  // F2: the tool the reviewer is about to give this study (null: the review's), waiting for them to confirm deleting its ratings.
  const [askTool, setAskTool] = useState<{ to: RiskOfBiasTool | null } | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => { closeRef.current?.focus() }, [record.paperId])
  useEffect(() => { setView(hasFullText ? 'fullText' : 'abstract'); setFullText(undefined); setQuote(null); setAskRerun(false); setAskTool(null) }, [record.paperId, hasFullText])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (view !== 'fullText' || fullText !== undefined) return
    let live = true
    systematicReviewApi.getPaperFullText(reviewId, record.paperId)
      .then(r => { if (live) setFullText(r.fullTextContent) }).catch(() => { if (live) setFullText(null) })
    return () => { live = false }
  }, [view, fullText, reviewId, record.paperId])

  const editedCount = record.ratings.filter(r => r.isManualOverride).length
  const text = view === 'fullText' ? (fullText ?? '') : record.abstract
  const quoteMissing = useMemo(() => !!quote && !!text && !text.toLowerCase().includes(quote.toLowerCase()), [quote, text])
  const basis = recordBasis(record)

  const act = async (key: string, action: () => Promise<unknown>, failure: string) => {
    setBusy(key)
    setError(null)
    try { await action(); onChanged() } catch (err) { setError(apiMessage(err, failure)) } finally { setBusy(null) }
  }

  const ratedCount = record.ratings.filter(r => r.rating !== 'Pending').length
  const ownTool = record.toolSetForStudy ? tool : null
  const backTo = reviewTool ?? tool
  const nameOf = (t: RiskOfBiasTool | null) => APPRAISAL_TOOLS[t ?? backTo].name

  const setStudyTool = (to: RiskOfBiasTool | null, clear: boolean) => {
    setAskTool(null)
    void act('tool', async () => onRecord(await systematicReviewApi.setStudyAppraisalTool(reviewId, record.paperId, to, clear)),
      "Couldn't change this study's tool. Nothing was changed.")
  }
  // Ratings are the reviewer's work: switching a rated study asks first, and deletes this study's ratings only.
  const chooseTool = (to: RiskOfBiasTool | null) => {
    if ((to ?? backTo) === tool) return
    if (ratedCount > 0) setAskTool({ to })
    else setStudyTool(to, false)
  }

  const rerun = (keepEdits: boolean) => {
    setAskRerun(false)
    void act('rerun', async () => onRecord(await systematicReviewApi.rerunAppraisalForPaper(reviewId, record.paperId, keepEdits)),
      "Couldn't assess this study again. Your ratings were not changed.")
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30" onClick={onClose}>
      <aside role="dialog" aria-modal="true" aria-label={`Ratings for ${record.title}`} onClick={e => e.stopPropagation()}
        className="flex h-full w-full max-w-[680px] flex-col overflow-y-auto bg-white shadow-2xl">
        <header className="flex items-start gap-3 border-b border-slate-200 p-4">
          <div className="min-w-0 flex-1">
            <h3 className="text-[16px] font-semibold text-slate-900">{record.title}</h3>
            <p className="text-[13px] text-slate-700">{record.authors} · {record.publicationDate} · {record.journal}</p>
            <p className="mt-1 text-[13px] text-slate-900">Assessed on: <strong>{basisLabel(basis)}</strong>
              {basis === 'abstract' && <span className="text-slate-700"> · An abstract rarely reports blinding or allocation concealment, so expect “{levelOf(tool, info.unclear).label}” for many domains.</span>}
            </p>
          </div>
          <button ref={closeRef} type="button" className={btn.small} aria-label="Close" onClick={onClose}><X size={14} aria-hidden /></button>
        </header>

        <div className="space-y-4 p-4">
          {error && <Notice tone="error" role="alert">{error}</Notice>}

          <section aria-label="Overall judgement" className="rounded-lg border border-slate-200 p-3">
            <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-slate-900">Overall <LevelChip tool={tool} value={record.overall} /></p>
            <p className="mt-1 text-[14px] text-slate-900">{record.overallReason}</p>
            {record.overallAdvice && <p className="mt-1 text-[13px] text-slate-800">{record.overallAdvice}</p>}
          </section>

          <section aria-label="Appraisal tool for this study" className="rounded-lg border border-slate-200 p-3">
            <p className="text-[14px] text-slate-900">
              Rated with <strong>{info.name}</strong>{ownTool ? ' (chosen for this study)' : " (the review's tool)"}.
            </p>
            {record.suggestedTool && (
              <p className="mt-1 text-[13px] text-amber-950">
                Its own words point to {APPRAISAL_TOOLS[record.suggestedTool].name}{record.designEvidence ? ` (${record.designEvidence})` : ''}: {info.name} is built for {info.fitsFor}, {APPRAISAL_TOOLS[record.suggestedTool].name} for {APPRAISAL_TOOLS[record.suggestedTool].fitsFor}.
              </p>
            )}
            {askTool ? (
              <div role="group" aria-label={`Rate this study with ${nameOf(askTool.to)}?`} className="mt-2 space-y-2">
                <Notice tone="warning">
                  Rate this study with {nameOf(askTool.to)}? This deletes this study's {ratedCount} {info.name} {ratedCount === 1 ? 'rating' : 'ratings'}
                  {editedCount > 0 ? `, ${editedCount} of them set by you` : ''}. Other studies keep theirs. The next run rates it with {nameOf(askTool.to)}.
                </Notice>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btn.primary} onClick={() => setStudyTool(askTool.to, true)}>Delete its ratings and change</button>
                  <button type="button" className={btn.secondary} onClick={() => setAskTool(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {record.suggestedTool && record.suggestedTool !== tool && (
                  <button type="button" className={btn.small} disabled={busy !== null} onClick={() => chooseTool(record.suggestedTool === backTo ? null : record.suggestedTool!)}>
                    Use {APPRAISAL_TOOLS[record.suggestedTool].name} for this study
                  </button>
                )}
                {ownTool && (!record.suggestedTool || record.suggestedTool !== backTo) && (
                  <button type="button" className={btn.small} disabled={busy !== null} onClick={() => chooseTool(null)}>
                    Use the review's tool ({APPRAISAL_TOOLS[backTo].name})
                  </button>
                )}
              </div>
            )}
          </section>

          <section aria-label="Text that was read">
            <div className="flex items-center gap-2">
              <button type="button" className={view === 'abstract' ? btn.primary : btn.secondary} onClick={() => setView('abstract')}>Abstract</button>
              <button type="button" className={view === 'fullText' ? btn.primary : btn.secondary} disabled={!hasFullText}
                title={!hasFullText ? 'No full text for this study' : undefined} onClick={() => setView('fullText')}>Full text</button>
            </div>
            <div className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-[14px] leading-relaxed text-slate-900">
              {view === 'fullText' && fullText === undefined ? 'Loading the full text…'
                : text.trim() ? <Highlighted text={text} quote={quote} /> : 'No text to show.'}
            </div>
            {quoteMissing && <p className="mt-1 text-[13px] text-amber-900">This quote is not in the text shown word for word. Compare it with the study before you trust the rating.</p>}
          </section>

          <ul className="space-y-3">
            {record.ratings.map(r => {
              const state = ratingState(r)
              const note = ratingNote(state, r)
              const basisOfRating = ratingBasis(r)
              return (
                <li key={r.id} className="rounded-lg border border-slate-200 p-3">
                  <fieldset disabled={busy !== null}>
                    <legend className="text-[14px] font-semibold text-slate-900">{r.domainLabel}</legend>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                      {info.levels.map(l => (
                        <label key={l.value} className="flex items-center gap-1.5 text-[14px] text-slate-900">
                          <input type="radio" name={`rating-${r.id}`} checked={r.rating === l.value}
                            onChange={() => void act(r.id, () => systematicReviewApi.updateAppraisalRating(reviewId, r.id, { rating: l.value }), "Couldn't save that rating.")} />
                          <LevelChip tool={tool} value={l.value} />
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  {r.aiRationale && state !== 'edited' && <p className="mt-2 text-[14px] text-slate-900">{r.aiRationale}</p>}
                  {note && <p className="mt-1 text-[13px] font-medium text-slate-900">{note}</p>}
                  {state === 'edited' && r.aiRating && r.aiRating !== 'Pending' && <p className="text-[13px] text-slate-700">The model rated: {levelOf(tool, r.aiRating).label}</p>}
                  {basisOfRating === 'abstract' && <p className="text-[13px] text-slate-700">From the abstract only.</p>}
                  {r.supportingQuote && state !== 'edited' && (
                    <button type="button" className={btn.link + ' mt-1 text-[13px]'} onClick={() => { setQuote(r.supportingQuote); setView(r.readFromFullText && hasFullText ? 'fullText' : 'abstract') }}>
                      Show the quote in the text
                    </button>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {state !== 'pending' && state !== 'edited' && !r.checkedAt && (
                      <button type="button" className={btn.small} disabled={busy !== null}
                        onClick={() => void act(r.id, () => systematicReviewApi.updateAppraisalRating(reviewId, r.id, { confirm: true }), "Couldn't save that.")}>Looks right</button>
                    )}
                    {state === 'edited' && (
                      <button type="button" className={btn.small} disabled={busy !== null}
                        onClick={() => void act(r.id, () => systematicReviewApi.updateAppraisalRating(reviewId, r.id, { restoreAi: true }), "Couldn't put that back.")}>Put back the model's rating</button>
                    )}
                    {r.checkedAt && state !== 'edited' && <span className="self-center text-[13px] text-slate-700">Checked by you</span>}
                  </div>
                </li>
              )
            })}
          </ul>

          <section aria-label="Assess this study again" className="border-t border-slate-200 pt-3">
            {askRerun ? (
              <div className="space-y-2">
                <Notice tone="warning">{keepEditsSentence(editedCount)}</Notice>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btn.primary} onClick={() => rerun(true)}>Keep my ratings</button>
                  <button type="button" className={btn.secondary} onClick={() => rerun(false)}>Replace everything</button>
                  <button type="button" className={btn.secondary} onClick={() => setAskRerun(false)}>Cancel</button>
                </div>
              </div>
            ) : (
              <button type="button" className={btn.secondary} disabled={busy !== null || (record.abstract.trim() === '' && !hasFullText)}
                onClick={() => (editedCount > 0 ? setAskRerun(true) : rerun(true))}>
                {busy === 'rerun' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />} Assess this study again
              </button>
            )}
          </section>
        </div>
      </aside>
    </div>
  )
}
