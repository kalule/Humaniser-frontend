import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Download } from 'lucide-react'
import toast from 'react-hot-toast'
import { systematicReviewApi } from '../../../api/systematicReview'
import { checkingProgress, methodsSentence } from '../../../lib/appraisalAids'
import { APPRAISAL_TOOLS } from '../../../lib/appraisalTools'
import { appraisalFilePrefix, buildAppraisalFigureData, fetchAllPages, hasAnyRating } from '../../../lib/robFigures'
import type { StepId } from '../../../lib/systematicReviewSteps'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import type { AppraisalRecord, AppraisalSummary, RiskOfBiasTool, SystematicReviewDetail } from '../../../types/systematicReview'
import RobFiguresSection from '../../app/RobFiguresSection'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'
import { useSaveTracker } from '../saveTracker'
import { NoTextList } from '../shared/NoTextList'
import { AppraisalTable } from './AppraisalTable'
import { RunPanel } from './RunPanel'
import { StudyPanel } from './StudyPanel'
import { ToolChoice } from './ToolChoice'
import { useAppraisalRun } from './useAppraisalRun'

const PAGE_SIZE = 20

/**
 * Step 9 of a systematic review: risk of bias. One step for both appraisal tools. The student picks the tool (the studies' designs suggest
 * one), the model rates each domain of each included study with a quote from the text, and the student checks the ratings against that text.
 * Ratings that need a look are marked; nothing the student set is replaced without being asked; changing tool says what it deletes; the step
 * can be skipped and un-skipped; a sentence for the methods section is ready at the end.
 */
export function AppraisalStep({ detail, onGoToStep }: { detail: SystematicReviewDetail; onGoToStep: (id: StepId) => void }) {
  const tracker = useSaveTracker()
  const loadDetail = useSystematicReviewStore(s => s.loadDetail)
  const reviewId = detail.id
  const tool = detail.riskOfBiasTool
  const info = APPRAISAL_TOOLS[tool]
  const skipped = !!detail.riskOfBiasSkipped

  const [records, setRecords] = useState<AppraisalRecord[]>([])
  const [total, setTotal] = useState(0)
  const [summary, setSummary] = useState<AppraisalSummary | null>(detail.appraisalSummary ?? null)
  const [mismatch, setMismatch] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [openId, setOpenId] = useState<string | null>(null)
  const [openRecord, setOpenRecord] = useState<AppraisalRecord | null>(null)
  const [exporting, setExporting] = useState(false)
  // F2: studies can use different tools; the table shows one tool's studies at a time (their domains differ).
  const [viewTool, setViewTool] = useState<RiskOfBiasTool>(tool)
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => { setViewTool(tool); setPage(1) }, [tool])
  const toolCounts = summary?.tools ?? {}
  const toolTabs = (Object.keys(APPRAISAL_TOOLS) as RiskOfBiasTool[]).filter(t => (toolCounts[t] ?? 0) > 0 || t === tool)
  const showTabs = toolTabs.some(t => t !== tool && (toolCounts[t] ?? 0) > 0)
  useEffect(() => {
    // A tab whose last study moved back to another tool is left.
    if (viewTool !== tool && summary?.tools && !(summary.tools[viewTool] ?? 0)) { setViewTool(tool); setPage(1) }
  }, [summary, viewTool, tool])

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current)
    debounce.current = setTimeout(() => { setSearch(searchInput); setPage(1) }, 350)
    return () => { if (debounce.current) clearTimeout(debounce.current) }
  }, [searchInput])

  useEffect(() => {
    let live = true
    setLoading(true)
    setLoadError(false)
    systematicReviewApi.getAppraisalRecords(reviewId, { search: search || undefined, page, pageSize: PAGE_SIZE, tool: viewTool })
      .then(res => {
        if (!live) return
        setRecords(res.items)
        setTotal(res.total)
        setSummary(res.summary)
        setMismatch(res.toolDesignMismatchWarning)
        setOpenRecord(cur => (cur ? res.items.find(r => r.paperId === cur.paperId) ?? cur : cur))
      })
      .catch(() => { if (live) setLoadError(true) })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [reviewId, search, page, refreshKey, tool, viewTool])

  const reload = useCallback(async () => {
    setRefreshKey(k => k + 1)
    await loadDetail(reviewId).catch(() => {})
    tracker.markSaved()
  }, [loadDetail, reviewId, tracker])

  const run = useAppraisalRun(reviewId, () => { void reload() })

  const setSkipped = async (value: boolean) => {
    try {
      await tracker.track(() => systematicReviewApi.setAppraisalSkipped(reviewId, value))
      await loadDetail(reviewId)
    } catch {
      toast.error("Couldn't save that. Nothing was changed.")
    }
  }

  const open = (paperId: string) => {
    setOpenId(paperId)
    setOpenRecord(records.find(r => r.paperId === paperId) ?? null)
  }

  const noStudies = !detail.fullTextScreeningSummary || detail.fullTextScreeningSummary.included === 0
  const sentence = useMemo(() => (summary ? methodsSentence(summary, tool) : null), [summary, tool])
  const checking = summary ? checkingProgress(summary) : null
  const needsLook = (summary?.toCheck ?? 0) > 0
  const hasRatings = (summary?.ratingsTotal ?? 0) > 0
  const domains = records[0]?.ratings.map(r => ({ key: r.domain, label: r.domainLabel })) ?? []

  const exportCsv = async () => {
    setExporting(true)
    try {
      const blob = await systematicReviewApi.exportRiskOfBiasCsv(reviewId)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'risk-of-bias.csv'
      a.click()
      URL.revokeObjectURL(url)
    } catch { toast.error("Couldn't export the ratings. Try again.") } finally { setExporting(false) }
  }

  const copy = async () => {
    if (!sentence) return
    try { await navigator.clipboard.writeText(sentence); toast.success('Copied.') } catch { toast.error("Couldn't copy. Select the text and copy it.") }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[20px] font-bold text-slate-900">Risk of bias</h2>
        <p className="mt-0.5 max-w-3xl text-[14px] text-slate-800">
          Judge how trustworthy each included study's result is, one domain at a time. The model rates each domain and quotes the sentence it rests
          on; you check the ratings against the text. Each study is assessed as a whole, not for one outcome.
        </p>
      </div>

      {noStudies ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-14 text-center">
          <p className="text-[14px] font-semibold text-slate-900">No included studies yet.</p>
          <p className="mt-1 text-[13px] text-slate-700">Risk of bias starts from the studies you include at full text screening.</p>
          <button type="button" className={btn.secondary + ' mt-3'} onClick={() => onGoToStep('screening-ft')}>Go to full text screening</button>
        </div>
      ) : skipped ? (
        <section aria-labelledby="sr-app-skipped" className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 id="sr-app-skipped" className="text-[15px] font-semibold text-slate-900">You chose to skip risk of bias</h3>
          <p className="mt-0.5 text-[13px] text-slate-700">The review carries on without it. Ratings already made are kept. You can change your mind at any time.</p>
          <button type="button" className={btn.secondary + ' mt-2'} onClick={() => void setSkipped(false)}>Assess risk of bias after all</button>
        </section>
      ) : (
        <>
          <ToolChoice reviewId={reviewId} tool={tool} note={detail.riskOfBiasToolNote} mismatch={mismatch} hasRatings={hasRatings} locked={run.running} onChanged={reload} />

          <RunPanel summary={summary} run={run} primary={!needsLook} toolName={info.name} />
          {summary && <NoTextList reviewId={reviewId} summary={summary} refreshKey={refreshKey} onChanged={() => void reload()} />}

          {checking && <p role="status" className="text-[14px] text-slate-900">{checking}</p>}
          {needsLook && (
            <Notice tone="warning">
              {summary?.toCheck} {summary?.toCheck === 1 ? 'rating has' : 'ratings have'} no supporting quote in the text. Open the study, compare the rating with the text, then confirm or change it.
            </Notice>
          )}

          {hasAnyRating(records) && (
            <RobFiguresSection
              loadAll={() => fetchAllPages((p, size) => systematicReviewApi.getAppraisalRecords(reviewId, { filter: 'all', page: p, pageSize: size, tool: viewTool }))}
              pageRecords={records}
              refreshKey={summary ? JSON.stringify(summary) + viewTool : ''}
              toFigure={recs => buildAppraisalFigureData(viewTool, recs)}
              filePrefix={appraisalFilePrefix(viewTool)}
            />
          )}

          {showTabs && (
            <div role="tablist" aria-label="Studies by appraisal tool" className="flex flex-wrap gap-2">
              {toolTabs.map(t => {
                const n = toolCounts[t] ?? 0
                return (
                  <button key={t} type="button" role="tab" aria-selected={viewTool === t} className={viewTool === t ? btn.primary : btn.secondary}
                    onClick={() => { setViewTool(t); setPage(1) }}>
                    {APPRAISAL_TOOLS[t].name} · {n} {n === 1 ? 'study' : 'studies'}
                  </button>
                )
              })}
            </div>
          )}

          <AppraisalTable tool={viewTool} records={records} domains={domains} total={total} page={page} pageSize={PAGE_SIZE} loading={loading} loadError={loadError}
            search={searchInput} onSearch={setSearchInput} onPage={setPage} onOpen={open} />

          {sentence && (
            <details className="rounded-xl border border-slate-200 bg-white p-4">
              <summary className="cursor-pointer rounded text-[15px] font-semibold text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
                Risk of bias record for your methods section
              </summary>
              <p className="mt-3 text-[14px] leading-relaxed text-slate-900">{sentence}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={btn.small} onClick={() => void copy()}><Copy size={13} aria-hidden /> Copy this sentence</button>
                <button type="button" className={btn.small} disabled={exporting} onClick={() => void exportCsv()}><Download size={13} aria-hidden /> Download the ratings (CSV)</button>
              </div>
            </details>
          )}

          <p className="text-[13px] text-slate-700">
            Risk of bias is optional. <button type="button" className={btn.link} disabled={run.running} onClick={() => void setSkipped(true)}>Skip it</button> if this review does not need it.
          </p>
        </>
      )}

      {openId && openRecord && (
        <StudyPanel reviewId={reviewId} record={openRecord} tool={openRecord.tool ?? tool} reviewTool={tool}
          onClose={() => { setOpenId(null); setOpenRecord(null) }}
          onRecord={r => { setOpenRecord(r); setRecords(prev => prev.map(p => (p.paperId === r.paperId ? r : p))) }}
          onChanged={() => void reload()} />
      )}
    </div>
  )
}
