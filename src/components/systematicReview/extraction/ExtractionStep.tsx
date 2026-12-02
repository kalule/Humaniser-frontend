import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Download } from 'lucide-react'
import toast from 'react-hot-toast'
import { systematicReviewApi } from '../../../api/systematicReview'
import { checkingProgress, methodsSentence } from '../../../lib/extractionAids'
import type { StepId } from '../../../lib/systematicReviewSteps'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import type { ExtractionRecord, ExtractionSummary, SystematicReviewDetail } from '../../../types/systematicReview'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'
import { useSaveTracker } from '../saveTracker'
import { NoTextList } from '../shared/NoTextList'
import { ExtractionTable } from './ExtractionTable'
import { RunPanel } from './RunPanel'
import { StudyPanel } from './StudyPanel'
import { VariablesPanel } from './VariablesPanel'
import { useExtractionRun } from './useExtractionRun'

const PAGE_SIZE = 20

/**
 * Step 8 of a systematic review: data extraction. The student chooses what to extract, the model reads each included study, and the
 * student checks the values against the text the model read. Values that need a look are marked; nothing the student wrote is replaced
 * without being asked; the step can be skipped and un-skipped; a sentence for the methods section is ready at the end.
 */
export function ExtractionStep({ detail, onGoToStep }: { detail: SystematicReviewDetail; onGoToStep: (id: StepId) => void }) {
  const tracker = useSaveTracker()
  const loadDetail = useSystematicReviewStore(s => s.loadDetail)
  const reviewId = detail.id
  const variables = detail.extractionVariables
  const skipped = !!detail.extractionSkipped

  const [records, setRecords] = useState<ExtractionRecord[]>([])
  const [total, setTotal] = useState(0)
  const [summary, setSummary] = useState<ExtractionSummary | null>(detail.extractionSummary)
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [openId, setOpenId] = useState<string | null>(null)
  const [openRecord, setOpenRecord] = useState<ExtractionRecord | null>(null)
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current)
    debounce.current = setTimeout(() => { setSearch(searchInput); setPage(1) }, 350)
    return () => { if (debounce.current) clearTimeout(debounce.current) }
  }, [searchInput])

  useEffect(() => {
    let live = true
    setLoading(true)
    setLoadError(false)
    systematicReviewApi.getExtractionRecords(reviewId, { search: search || undefined, page, pageSize: PAGE_SIZE })
      .then(res => {
        if (!live) return
        setRecords(res.items)
        setTotal(res.total)
        setSummary(res.summary)
        setOpenRecord(cur => (cur ? res.items.find(r => r.paperId === cur.paperId) ?? cur : cur))
      })
      .catch(() => { if (live) setLoadError(true) })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [reviewId, search, page, refreshKey, variables.length])

  const reload = useCallback(async () => {
    setRefreshKey(k => k + 1)
    await loadDetail(reviewId).catch(() => {})
    tracker.markSaved()
  }, [loadDetail, reviewId, tracker])

  const run = useExtractionRun(reviewId, () => { void reload() })

  const setSkipped = async (value: boolean) => {
    try {
      await tracker.track(() => systematicReviewApi.setExtractionSkipped(reviewId, value))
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
  const sentence = useMemo(() => (summary ? methodsSentence(summary, variables) : null), [summary, variables])
  const checking = summary ? checkingProgress(summary) : null
  const needsLook = (summary?.toCheck ?? 0) > 0
  const [exporting, setExporting] = useState(false)

  const exportCsv = async () => {
    setExporting(true)
    try {
      const blob = await systematicReviewApi.exportExtractionCsv(reviewId)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'extraction.csv'
      a.click()
      URL.revokeObjectURL(url)
    } catch { toast.error("Couldn't export the values. Try again.") } finally { setExporting(false) }
  }

  const copy = async () => {
    if (!sentence) return
    try { await navigator.clipboard.writeText(sentence); toast.success('Copied.') } catch { toast.error("Couldn't copy. Select the text and copy it.") }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[20px] font-bold text-slate-900">Data extraction</h2>
        <p className="mt-0.5 max-w-3xl text-[14px] text-slate-800">
          Pull the details you need out of each included study: who was studied, how many, what was measured and what was found. The model
          reads each study and quotes where it found each value; you check them.
        </p>
      </div>

      {noStudies ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-14 text-center">
          <p className="text-[14px] font-semibold text-slate-900">No included studies yet.</p>
          <p className="mt-1 text-[13px] text-slate-700">Data extraction starts from the studies you include at full text screening.</p>
          <button type="button" className={btn.secondary + ' mt-3'} onClick={() => onGoToStep('screening-ft')}>Go to full text screening</button>
        </div>
      ) : skipped ? (
        <section aria-labelledby="sr-ext-skipped" className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 id="sr-ext-skipped" className="text-[15px] font-semibold text-slate-900">You chose to skip data extraction</h3>
          <p className="mt-0.5 text-[13px] text-slate-700">The review carries on without it. Values already extracted are kept. You can change your mind at any time.</p>
          <button type="button" className={btn.secondary + ' mt-2'} onClick={() => void setSkipped(false)}>Do data extraction after all</button>
        </section>
      ) : (
        <>
          <VariablesPanel reviewId={reviewId} variables={variables} hasStudies locked={run.running} onChanged={reload} />

          {variables.length > 0 && (
            <>
              <RunPanel summary={summary} run={run} primary={!needsLook} />
              {summary && <NoTextList reviewId={reviewId} summary={summary} refreshKey={refreshKey} onChanged={() => void reload()} />}

              {checking && <p role="status" className="text-[14px] text-slate-900">{checking}</p>}
              {needsLook && (
                <Notice tone="warning">
                  {summary?.toCheck} {summary?.toCheck === 1 ? 'value has' : 'values have'} a quote that was not found in the text. Open the study, compare it with the text, then confirm or correct the value.
                </Notice>
              )}

              <ExtractionTable records={records} variables={variables} total={total} page={page} pageSize={PAGE_SIZE} loading={loading} loadError={loadError}
                search={searchInput} onSearch={setSearchInput} onPage={setPage} onOpen={open} />
            </>
          )}

          {sentence && (
            <details className="rounded-xl border border-slate-200 bg-white p-4">
              <summary className="cursor-pointer rounded text-[15px] font-semibold text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
                Extraction record for your methods section
              </summary>
              <p className="mt-3 text-[14px] leading-relaxed text-slate-900">{sentence}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={btn.small} onClick={() => void copy()}><Copy size={13} aria-hidden /> Copy this sentence</button>
                <button type="button" className={btn.small} disabled={exporting} onClick={() => void exportCsv()}><Download size={13} aria-hidden /> Download the values (CSV)</button>
              </div>
            </details>
          )}

          <p className="text-[13px] text-slate-700">
            Data extraction is optional. <button type="button" className={btn.link} disabled={run.running} onClick={() => void setSkipped(true)}>Skip it</button> if this review does not need it.
          </p>
        </>
      )}

      {openId && openRecord && (
        <StudyPanel reviewId={reviewId} record={openRecord} variables={variables}
          onClose={() => { setOpenId(null); setOpenRecord(null) }}
          onRecord={r => { setOpenRecord(r); setRecords(prev => prev.map(p => (p.paperId === r.paperId ? r : p))) }}
          onChanged={() => void reload()} />
      )}
    </div>
  )
}
