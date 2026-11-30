import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { systematicReviewApi } from '../../../api/systematicReview'
import { computeStepStaleness } from '../../../lib/reviewStaleness'
import { defaultSeedSelection } from '../../../lib/chainingAids'
import type { StepId } from '../../../lib/systematicReviewSteps'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import type { SnowballRecordsPage, SnowballSeed, SystematicReviewDetail } from '../../../types/systematicReview'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'
import { useSaveTracker } from '../saveTracker'
import { ChainingResult } from './ChainingResult'
import { FoundRecords } from './FoundRecords'
import { RunPanel } from './RunPanel'
import { SearchRecord } from './SearchRecord'
import { useSnowballRun } from './useSnowballRun'

/**
 * Step 7 of a systematic review: citation chaining, an optional supplementary search. The student sees which included studies will be
 * searched, picks them and a direction, and watches the search run. What it found is listed (which study led to each record, which were
 * removed by the protocol) before the new records go to screening, and a methods sentence is ready for the write-up.
 */
export function ChainingStep({ detail, onGoToStep }: { detail: SystematicReviewDetail; onGoToStep: (id: StepId) => void }) {
  const tracker = useSaveTracker()
  const loadDetail = useSystematicReviewStore(s => s.loadDetail)
  const reviewId = detail.id

  const [seeds, setSeeds] = useState<SnowballSeed[] | null>(null)
  const [seedError, setSeedError] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [counts, setCounts] = useState<SnowballRecordsPage | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  const loadSeeds = useCallback(async (resetSelection: boolean) => {
    try {
      const list = await systematicReviewApi.getSnowballSeeds(reviewId)
      setSeeds(list)
      setSeedError(false)
      if (resetSelection) setSelected(new Set(defaultSeedSelection(list)))
    } catch { setSeedError(true) }
  }, [reviewId])
  useEffect(() => { void loadSeeds(true) }, [loadSeeds])

  const loadCounts = useCallback(() => {
    systematicReviewApi.getSnowballRecords(reviewId, { take: 1 }).then(setCounts).catch(() => {})
  }, [reviewId])
  useEffect(() => { loadCounts() }, [loadCounts, refreshKey])

  // A run that this page watched has ended: what it added changes the studies' marks, the records, the review's counts and the
  // number waiting at title and abstract screening.
  const onFinished = useCallback(() => {
    tracker.markSaved()
    void loadSeeds(true)
    setRefreshKey(k => k + 1)
    void loadDetail(reviewId)
  }, [tracker, loadSeeds, loadDetail, reviewId])
  const run = useSnowballRun(reviewId, onFinished)

  const setSkipped = async (skipped: boolean) => {
    try {
      await tracker.track(() => systematicReviewApi.setSnowballSkipped(reviewId, skipped))
      await loadDetail(reviewId)
    } catch {
      toast.error("Couldn't save that. Nothing was changed.")
    }
  }

  const toScreen = useMemo(() => computeStepStaleness(detail).screeningPending, [detail])
  const skipped = !!detail.snowballSkipped
  const result = run.status?.result ?? null
  const studiesSearched = (seeds ?? []).filter(s => s.chainedAt).length

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[20px] font-bold text-slate-900">Citation chaining</h2>
        <p className="mt-0.5 max-w-3xl text-[14px] text-slate-800">
          Check the reference lists of your included studies (backward) and the papers that cite them (forward), to find relevant studies a
          database search can miss. It uses OpenAlex. This step is optional.
        </p>
      </div>

      {seedError && <Notice tone="error" role="alert">Couldn't load your included studies. Reload the page to try again.</Notice>}

      {seeds && seeds.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-14 text-center">
          <p className="text-[14px] font-semibold text-slate-900">No included studies yet.</p>
          <p className="mt-1 text-[13px] text-slate-700">Citation chaining starts from the studies you include at full text screening.</p>
          <button type="button" className={btn.secondary + ' mt-3'} onClick={() => onGoToStep('screening-ft')}>Go to full text screening</button>
        </div>
      ) : (
        <>
          {skipped ? (
            <section aria-labelledby="sr-chain-skipped" className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 id="sr-chain-skipped" className="text-[15px] font-semibold text-slate-900">You chose to skip citation chaining</h3>
              <p className="mt-0.5 text-[13px] text-slate-700">The review carries on without it. You can change your mind at any time.</p>
              <button type="button" className={btn.secondary + ' mt-2'} onClick={() => void setSkipped(false)}>Do citation chaining after all</button>
            </section>
          ) : (
            seeds && <RunPanel seeds={seeds} selected={selected} onSelect={setSelected} run={run} onSkip={() => void setSkipped(true)} primary={!(result && toScreen > 0)} />
          )}

          {result && !run.status?.isRunning && (
            <ChainingResult result={result} toScreen={toScreen} onScreen={() => onGoToStep('screening-ta')} />
          )}
          <FoundRecords reviewId={reviewId} counts={counts} refreshKey={refreshKey} />
          <SearchRecord reviewId={reviewId} studiesSearched={studiesSearched} refreshKey={refreshKey} />
        </>
      )}
    </div>
  )
}
