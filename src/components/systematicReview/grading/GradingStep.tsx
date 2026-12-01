import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Download } from 'lucide-react'
import toast from 'react-hot-toast'
import { systematicReviewApi } from '../../../api/systematicReview'
import { checkingProgress, methodsSentence, summaryOfFindings } from '../../../lib/gradingAids'
import type { StepId } from '../../../lib/systematicReviewSteps'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import type { GradingRecord, GradingSummary, SystematicReviewDetail } from '../../../types/systematicReview'
import MetaAnalysisPanel from '../../app/MetaAnalysisPanel'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'
import { useSaveTracker } from '../saveTracker'
import { OutcomePanel } from './OutcomePanel'
import { OutcomesPanel } from './OutcomesPanel'
import { OutcomeTable } from './OutcomeTable'
import { RunPanel } from './RunPanel'
import { useGradingRun } from './useGradingRun'

/**
 * Step 10 of a systematic review: evidence grading. The student chooses the outcomes, optionally pools the numbers (the meta-analysis rates
 * inconsistency and imprecision by calculation), the model rates the rest, and every certainty comes with the sentence that explains it.
 * Outcomes nobody reported on say so; outcomes whose inputs changed say so; nothing the student set is replaced without being asked; the step
 * can be skipped and un-skipped; a Summary of findings and a methods sentence are ready at the end.
 */
export function GradingStep({ detail, onGoToStep }: { detail: SystematicReviewDetail; onGoToStep: (id: StepId) => void }) {
  const tracker = useSaveTracker()
  const loadDetail = useSystematicReviewStore(s => s.loadDetail)
  const reviewId = detail.id
  const skipped = !!detail.evidenceGradingSkipped

  const [records, setRecords] = useState<GradingRecord[]>([])
  const [summary, setSummary] = useState<GradingSummary | null>(detail.gradingSummary ?? null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [openId, setOpenId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    let live = true
    setLoading(true)
    setLoadError(false)
    systematicReviewApi.getGradingRecords(reviewId)
      .then(res => { if (live) { setRecords(res.items); setSummary(res.summary) } })
      .catch(() => { if (live) setLoadError(true) })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [reviewId, refreshKey, detail.riskOfBiasTool])

  const reload = useCallback(async () => {
    setRefreshKey(k => k + 1)
    await loadDetail(reviewId).catch(() => {})
    tracker.markSaved()
  }, [loadDetail, reviewId, tracker])

  const run = useGradingRun(reviewId, () => { void reload() })

  const setSkipped = async (value: boolean) => {
    try {
      await tracker.track(() => systematicReviewApi.setGradingSkipped(reviewId, value))
      await loadDetail(reviewId)
    } catch {
      toast.error("Couldn't save that. Nothing was changed.")
    }
  }

  const noStudies = !detail.fullTextScreeningSummary || detail.fullTextScreeningSummary.included === 0
  const sentence = useMemo(() => (summary ? methodsSentence(summary) : null), [summary])
  const sof = useMemo(() => summaryOfFindings(records), [records])
  const checking = summary ? checkingProgress(summary) : null
  const stale = summary?.stale ?? 0
  const openRecord = records.find(r => r.outcomeVariableId === openId) ?? null

  const exportCsv = async () => {
    setExporting(true)
    try {
      const blob = await systematicReviewApi.exportEvidenceGradingCsv(reviewId)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'evidence-grading.csv'
      a.click()
      URL.revokeObjectURL(url)
    } catch { toast.error("Couldn't export the ratings. Try again.") } finally { setExporting(false) }
  }

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success('Copied.') } catch { toast.error("Couldn't copy. Select the text and copy it.") }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[20px] font-bold text-slate-900">Evidence grading</h2>
        <p className="mt-0.5 max-w-3xl text-[14px] text-slate-800">
          Rate how certain the evidence is for each outcome with GRADE. Randomised evidence starts High and non-randomised evidence starts Low; risk of bias,
          inconsistency, indirectness, imprecision and publication bias can lower it, and for non-randomised evidence three factors can raise it.
        </p>
      </div>

      {noStudies ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-14 text-center">
          <p className="text-[14px] font-semibold text-slate-900">No included studies yet.</p>
          <p className="mt-1 text-[13px] text-slate-700">Grading starts from the studies you include at full text screening.</p>
          <button type="button" className={btn.secondary + ' mt-3'} onClick={() => onGoToStep('screening-ft')}>Go to full text screening</button>
        </div>
      ) : skipped ? (
        <section aria-labelledby="sr-gr-skipped" className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 id="sr-gr-skipped" className="text-[15px] font-semibold text-slate-900">You chose to skip evidence grading</h3>
          <p className="mt-0.5 text-[13px] text-slate-700">The review carries on without it. Ratings already made are kept. You can change your mind at any time.</p>
          <button type="button" className={btn.secondary + ' mt-2'} onClick={() => void setSkipped(false)}>Grade the evidence after all</button>
        </section>
      ) : (
        <>
          <OutcomesPanel reviewId={reviewId} variables={detail.extractionVariables} locked={run.running} onChanged={reload} onGoToExtraction={() => onGoToStep('extraction')} />

          <section aria-label="Meta-analysis" className="rounded-xl border border-slate-200 bg-white p-4">
            <MetaAnalysisPanel reviewId={reviewId} onChanged={() => void reload()} />
          </section>

          <RunPanel summary={summary} run={run} primary={stale === 0} />

          {checking && <p role="status" className="text-[14px] text-slate-900">{checking}</p>}
          {stale > 0 && (
            <Notice tone="warning">
              {stale} {stale === 1 ? 'outcome was' : 'outcomes were'} graded before a study value or risk-of-bias rating changed. Open {stale === 1 ? 'it' : 'each'} and grade {stale === 1 ? 'it' : 'them'} again to bring {stale === 1 ? 'it' : 'them'} up to date.
            </Notice>
          )}
          {loadError && <Notice tone="error" role="alert">Couldn't load the outcomes. Reload the page to try again.</Notice>}

          {(records.length > 0 || !loading) && (
            <OutcomeTable records={records} observational={summary?.observational ?? detail.riskOfBiasTool === 'RobinsI'}
              onOpen={setOpenId} onGoToExtraction={() => onGoToStep('extraction')} />
          )}

          {(sof || sentence) && (
            <details className="rounded-xl border border-slate-200 bg-white p-4">
              <summary className="cursor-pointer rounded text-[15px] font-semibold text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
                Summary of findings and methods sentence
              </summary>
              {sof && <pre className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-slate-900">{sof}</pre>}
              {sentence && <p className="mt-3 text-[14px] leading-relaxed text-slate-900">{sentence}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {sof && <button type="button" className={btn.small} onClick={() => void copy(sof)}><Copy size={13} aria-hidden /> Copy the table</button>}
                {sentence && <button type="button" className={btn.small} onClick={() => void copy(sentence)}><Copy size={13} aria-hidden /> Copy the sentence</button>}
                <button type="button" className={btn.small} disabled={exporting} onClick={() => void exportCsv()}><Download size={13} aria-hidden /> Download the ratings (CSV)</button>
              </div>
            </details>
          )}

          <p className="text-[13px] text-slate-700">
            Evidence grading is optional. <button type="button" className={btn.link} disabled={run.running} onClick={() => void setSkipped(true)}>Skip it</button> if this review does not need it.
          </p>
        </>
      )}

      {openRecord && (
        <OutcomePanel reviewId={reviewId} record={openRecord} onClose={() => setOpenId(null)}
          onRecord={r => setRecords(prev => prev.map(p => (p.outcomeVariableId === r.outcomeVariableId ? r : p)))}
          onChanged={() => void reload()} />
      )}
    </div>
  )
}
