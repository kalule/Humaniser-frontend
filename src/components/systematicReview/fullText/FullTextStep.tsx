import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FullTextScreeningSummary, SystematicReviewDetail } from '../../../types/systematicReview'
import type { LedgerCounts, ScreeningMode } from '../../../types/screeningLedger'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { screeningLedgerApi } from '../../../api/screeningLedger'
import { exclusionReasonRows } from '../../../lib/fullTextAids'
import LedgerScreeningSection from '../../app/screening/LedgerScreeningSection'
import type { FullTextSlot } from '../../app/screening/LedgerScreeningPanel'
import { useSaveTracker } from '../saveTracker'
import { AiFullTextMatrix } from './AiFullTextMatrix'
import { FullTextsCard } from './FullTextsCard'
import { FullTextViewer } from './FullTextViewer'
import { IncludedStudies } from './IncludedStudies'
import { RetrievalBlock } from './RetrievalBlock'

/**
 * Step 6 of a systematic review: read each report's full text and decide whether it is an included study. Each record shows what the
 * decision rests on (full text, or the abstract only), the text to read, and, when there is none yet, how to get it. Included reports
 * can be grouped into studies. Reasons for exclusion are listed, as PRISMA 2020 asks.
 */
export function FullTextStep({ detail }: { detail: SystematicReviewDetail }) {
  const tracker = useSaveTracker()
  const reviewId = detail.id
  const [counts, setCounts] = useState<LedgerCounts | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [mode, setMode] = useState<ScreeningMode | null>(null)
  const [aiSummary, setAiSummary] = useState<FullTextScreeningSummary | null>(null)
  const getFullTextRecords = useSystematicReviewStore(s => s.getFullTextScreeningRecords)

  const loadCounts = useCallback(() => { screeningLedgerApi.getCounts(reviewId).then(setCounts).catch(() => {}) }, [reviewId])
  useEffect(() => { loadCounts() }, [loadCounts, refreshKey])
  useEffect(() => { screeningLedgerApi.getSettings(reviewId).then(s => setMode(s.mode)).catch(() => setMode(null)) }, [reviewId, refreshKey])
  // AI-assisted reviews have no ledger decisions, so the ledger counts read 0. Their full-text numbers come from the AI summary instead.
  useEffect(() => {
    if (mode !== 'AiAssisted') { setAiSummary(null); return }
    getFullTextRecords(reviewId, { page: 1, pageSize: 1 }).then(r => setAiSummary(r.summary)).catch(() => setAiSummary(null))
  }, [mode, reviewId, refreshKey, getFullTextRecords])
  const changed = useCallback(() => { tracker.markSaved(); setRefreshKey(k => k + 1) }, [tracker])

  const slot = useMemo<FullTextSlot>(() => ({
    renderText: (item, ctx) => <FullTextViewer reviewId={reviewId} item={item} include={ctx.include} exclude={ctx.exclude} highlight={ctx.highlight} />,
    renderRetrieval: (item, reload) => <RetrievalBlock reviewId={reviewId} item={item} onChanged={() => { reload(); changed() }} />,
  }), [reviewId, changed])

  const reasons = exclusionReasonRows(counts?.fullTextExclusionReasons)

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[20px] font-bold text-slate-900">Full text screening</h2>
        <p className="mt-0.5 text-[14px] text-slate-800">
          Read each report's full text and decide whether it is an included study. Say why when you exclude one.
        </p>
      </div>

      {detail.criteria.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-14 text-center">
          <p className="text-[14px] font-semibold text-slate-900">No eligibility criteria yet.</p>
          <p className="mt-1 text-[13px] text-slate-700">Add at least one in Eligibility Criteria before screening.</p>
        </div>
      ) : (
        <>
          <FullTextsCard reviewId={reviewId} counts={counts} aiSummary={aiSummary} onChanged={changed} />
          <LedgerScreeningSection reviewId={reviewId} stage="FullText" onChanged={changed} fullText={slot}>
            {() => <AiFullTextMatrix reviewId={reviewId} detail={detail} onSaved={changed} />}
          </LedgerScreeningSection>
          <IncludedStudies reviewId={reviewId} refreshKey={refreshKey} onChanged={changed} />
          {reasons.length > 0 && (
            <section aria-labelledby="sr-ft-reasons" className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 id="sr-ft-reasons" className="text-[15px] font-semibold text-slate-900">Reasons for exclusion ({counts?.fullTextExcluded ?? 0} reports)</h3>
              <p className="mt-0.5 text-[13px] text-slate-700">PRISMA 2020 asks for one reason per report excluded at full text. These come from your decisions.</p>
              <table className="mt-2 w-full max-w-lg border-collapse text-left text-[14px]">
                <caption className="sr-only">Reports excluded at full text, by reason</caption>
                <thead><tr className="border-b border-slate-200 text-[13px] text-slate-700"><th scope="col" className="py-1 pr-3 font-semibold">Reason</th><th scope="col" className="py-1 text-right font-semibold">Reports</th></tr></thead>
                <tbody>
                  {reasons.map(r => (
                    <tr key={r.reason} className="border-b border-slate-100"><td className="py-1 pr-3 text-slate-900">{r.reason}</td><td className="py-1 text-right tabular-nums text-slate-900">{r.count}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </div>
  )
}
