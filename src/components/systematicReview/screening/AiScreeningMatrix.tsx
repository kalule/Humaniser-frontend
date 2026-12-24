import { useEffect, useMemo, useRef, useState } from 'react'
import { hasUnlimitedCredits } from '../../../lib/usageMeter'
import { useSearchParams } from 'react-router-dom'
import { ChevronDown, ChevronUp, Eye, EyeOff, Loader2, Scale, Search } from 'lucide-react'
import { cn, disambiguateLabels } from '../../../lib/utils'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { useCreditGate } from '../../../hooks/useCreditGate'
import { useAuthStore } from '../../../store/authStore'
import { btn } from '../../literatureReview/styles'
import { AI_BATCH_CHOICES, AI_BATCH_LEDGER, AI_MIN_CREDITS, AI_PAPERS_PER_CREDIT, aiScreeningEstimate } from '../../../lib/screeningAids'
import { systematicReviewApi } from '../../../api/systematicReview'
import { reviewQualityApi } from '../../../api/reviewQuality'
import type { StageAgreement } from '../../../types/reviewQuality'
import type { AiRunEstimate } from '../../../types/systematicReview'
import { CREDIT_COSTS } from '../../../config/creditCosts'
import { ScreeningVerdictBadge } from '../../../components/app/ScreeningVerdictBadge'
import type {
  ScreeningAgreementRunStatus, ScreeningAgreementSummary, ScreeningRecord, ScreeningRunStatus,
  ScreeningSummary, ScreeningVerdict, SystematicReviewDetail,
} from '../../../types/systematicReview'

interface AiScreeningMatrixProps {
  reviewId: string
  detail:   SystematicReviewDetail
  onSaved:  () => void
  /** Reviewer-led reviews use the AI only for suggestions on the next records; AI-assisted reviews run it over the whole pool. */
  mode:     'AiAssisted' | 'ReviewerLedger'
}


const OVERALL_BORDER: Record<ScreeningRecord['overall'], string> = {
  Pending: 'border-l-slate-200',
  Included: 'border-l-green-accent',
  Excluded: 'border-l-red-400',
  NeedsManualReview: 'border-l-amber-accent',
}

// ── Screening agreement check (dual-reviewer QA overlay) ────────────────────
// A read-only second-opinion pass, run on demand: an independent AI reviewer re-screens a
// deterministic sample of the screened papers (backend ScreeningAgreementSample) and this panel
// reports how often it agreed with the
// primary pass — This is NOT human inter-rater agreement and reports no kappa. It compares two AI passes for exactly
// this two-rater, categorical-verdict setup. Disagreements are listed for manual reconciliation
// via the existing per-cell override in the table below; this panel never changes a verdict itself.
function AgreementCheckPanel({ reviewId }: { reviewId: string }) {
  const runScreeningAgreementCheck = useSystematicReviewStore(s => s.runScreeningAgreementCheck)
  const getScreeningAgreementRunStatus = useSystematicReviewStore(s => s.getScreeningAgreementRunStatus)
  const getScreeningAgreementSummary = useSystematicReviewStore(s => s.getScreeningAgreementSummary)
  const hasEnoughCredits = useCreditGate()

  const [expanded, setExpanded] = useState(false)
  const [summary, setSummary] = useState<ScreeningAgreementSummary | null>(null)
  const [loadingSummary, setLoadingSummary] = useState(false)
  const [runStatus, setRunStatus] = useState<ScreeningAgreementRunStatus | null>(null)
  const [isRunningJob, setIsRunningJob] = useState(false)
  const [runError, setRunError] = useState<string | null>(null)
  const [showDisagreements, setShowDisagreements] = useState(false)
  // The dual-screening result (two independent screeners plus an adjudicator, run with screening). Shown here so the step does not
  // read "0% consistent" while the real agreement exists. Missing for reviews screened before dual screening, or when the call fails.
  const [dual, setDual] = useState<StageAgreement | null>(null)
  useEffect(() => {
    let live = true
    reviewQualityApi.get(reviewId)
      .then(q => { if (live) setDual(q.agreement.find(a => a.stage === 'TitleAbstract' && a.records > 0) ?? null) })
      .catch(() => {})
    return () => { live = false }
  }, [reviewId])

  const loadSummary = async () => {
    setLoadingSummary(true)
    try {
      setSummary(await getScreeningAgreementSummary(reviewId))
    } catch {
      // Non-fatal — the panel just shows no summary yet.
    } finally {
      setLoadingSummary(false)
    }
  }

  useEffect(() => {
    if (expanded && summary === null) loadSummary()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded])

  useEffect(() => {
    if (!isRunningJob) return
    let cancelled = false
    let timer: number | null = null
    const poll = async () => {
      try {
        const status = await getScreeningAgreementRunStatus(reviewId)
        if (cancelled) return
        setRunStatus(status)
        if (status.isRunning) {
          timer = window.setTimeout(poll, 2000)
        } else {
          setIsRunningJob(false)
          loadSummary()
        }
      } catch {
        if (!cancelled) timer = window.setTimeout(poll, 5000)
      }
    }
    poll()
    return () => { cancelled = true; if (timer) clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunningJob, reviewId])

  const handleRun = async () => {
    if (!hasEnoughCredits(CREDIT_COSTS.systematicReviewScreeningAgreementCheck)) return
    setRunError(null)
    try {
      setIsRunningJob(true)
      await runScreeningAgreementCheck(reviewId)
    } catch {
      setIsRunningJob(false)
      setRunError('Could not start the consistency check. Please try again.')
    }
  }

  return (
    <div className="border border-slate-200 rounded-xl mb-6 overflow-hidden">
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center gap-2.5 px-4 py-3 hover:bg-slate-50/60 transition-colors text-left"
      >
        <Scale size={15} className="text-violet-500 shrink-0" />
        <div className="flex-1 min-w-0">
          <span className="text-[13px] font-bold text-slate-800">AI consistency check</span>
          <span className="text-[12px] text-slate-600 ml-2">Compares two independent AI passes. This is not human inter-rater agreement.</span>
        </div>
        {dual ? (
          <span className="text-[12px] font-semibold text-slate-700 shrink-0 mr-1">
            {dual.kappa === null ? 'κ n/a' : `κ ${dual.kappa.toFixed(2)} (${dual.kappaLabel})`} · {dual.percentAgreement.toFixed(1)}% agreement
          </span>
        ) : summary && summary.compared > 0 && (
          <span className="text-[12px] font-semibold text-slate-700 shrink-0 mr-1">
            {summary.percentAgreement}% consistent
          </span>
        )}
        {expanded ? <ChevronUp size={14} className="text-slate-600 shrink-0" /> : <ChevronDown size={14} className="text-slate-600 shrink-0" />}
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-1 border-t border-slate-100">
          {dual && (
            <div role="group" aria-label="Two-screener agreement" className="mt-3 rounded-lg border border-violet-200 bg-violet-50/50 px-3 py-2.5">
              <p className="text-[13px] font-semibold text-slate-900">
                Two independent AI screeners: {dual.kappa === null ? "Cohen's κ not defined" : `Cohen's κ ${dual.kappa.toFixed(2)} (${dual.kappaLabel})`},
                {' '}{dual.percentAgreement.toFixed(1)}% agreement on {dual.records.toLocaleString('en-US')} records
              </p>
              <p className="mt-0.5 text-[12px] text-slate-700">
                {dual.adjudicated.toLocaleString('en-US')} disagreements went to an adjudicator, which changed the first screener's decision on {dual.changedByAdjudication.toLocaleString('en-US')}.
                {(dual.passAModel || dual.passBModel) && <> Screeners: {dual.passAModel ?? '?'} and {dual.passBModel ?? '?'}{dual.adjudicatorModel ? `; adjudicator: ${dual.adjudicatorModel}` : ''}.</>}
                {' '}Both are AI models, so this is not human inter-rater agreement.
              </p>
            </div>
          )}
          <p className="text-[12px] text-slate-700 mb-3 mt-3 leading-relaxed">
            Re-screens a fixed random sample of the screened papers (all of them up to 50, otherwise 10%, at most
            200) with a fresh, independent AI reviewer that has not seen the first pass's verdicts, then compares
            the two. It checks how repeatable the AI is; it says nothing about human reviewers. This is a QA signal, not a decision — it never changes an actual screening verdict.
          </p>

          <div className="flex items-center gap-3 mb-4">
            <button
              onClick={handleRun}
              disabled={isRunningJob}
              className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[12px] font-semibold transition-colors shadow-sm shadow-violet-200 disabled:opacity-70 disabled:cursor-not-allowed"
            >
              {isRunningJob ? <Loader2 size={13} className="animate-spin" /> : <Scale size={13} />}
              {isRunningJob
                ? `Checking... ${runStatus?.done ?? 0}/${runStatus?.total ?? 0}`
                : summary ? 'Re-run consistency check' : 'Run consistency check'}
            </button>
            {loadingSummary && <Loader2 size={13} className="animate-spin text-slate-300" />}
          </div>

          {runError && (
            <p className="text-[12px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">{runError}</p>
          )}

          {summary && summary.compared > 0 && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <p className="text-[18px] font-bold text-slate-800 tabular-nums leading-none mb-1">{summary.compared}</p>
                  <p className="text-[11px] font-semibold text-slate-700">Pairs compared</p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <p className="text-[18px] font-bold text-slate-800 tabular-nums leading-none mb-1">{summary.percentAgreement}%</p>
                  <p className="text-[11px] font-semibold text-slate-700">Percent consistent</p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <p className="text-[18px] font-bold text-slate-800 tabular-nums leading-none mb-1">{summary.disagreements}</p>
                  <p className="text-[11px] font-semibold text-slate-700">Disagreements</p>
                </div>
              </div>

              {summary.disagreementList.length > 0 && (
                <div>
                  <button
                    onClick={() => setShowDisagreements(v => !v)}
                    className="flex items-center gap-1 text-[12px] font-semibold text-violet-600 hover:text-violet-700 transition-colors mb-2"
                  >
                    {summary.disagreementList.length} disagreement{summary.disagreementList.length === 1 ? '' : 's'} to review
                    {showDisagreements ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  </button>
                  {showDisagreements && (
                    <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-80 overflow-y-auto">
                      {summary.disagreementList.map(d => (
                        <div key={d.decisionId} className="px-3 py-2.5">
                          <p className="text-[12px] font-semibold text-slate-800 mb-0.5">{d.paperTitle}</p>
                          <p className="text-[12px] text-slate-700 mb-1.5">{d.criterionName}</p>
                          <div className="flex flex-wrap items-center gap-2 text-[12px]">
                            <span className="font-medium text-slate-600">Primary pass:</span>
                            <ScreeningVerdictBadge verdict={d.firstPassVerdict} isManualOverride={false} title={d.firstPassRationale ?? undefined} />
                            <span className="font-medium text-slate-600 ml-2">Second pass:</span>
                            <ScreeningVerdictBadge verdict={d.secondPassVerdict} isManualOverride={false} title={d.secondPassRationale ?? undefined} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {summary && summary.compared === 0 && !dual && (
            <p className="text-[12px] text-slate-600">
              No comparable pairs yet — run the consistency check after Title &amp; Abstract screening has resolved some papers.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export function AiScreeningMatrix({ reviewId, detail, onSaved, mode }: AiScreeningMatrixProps) {
  const getScreeningRecords = useSystematicReviewStore(s => s.getScreeningRecords)
  const runAiScreeningAction = useSystematicReviewStore(s => s.runAiScreening)
  const hasEnoughCredits = useCreditGate()
  const getScreeningRunStatus = useSystematicReviewStore(s => s.getScreeningRunStatus)
  const cancelAiScreening = useSystematicReviewStore(s => s.cancelAiScreening)
  const [cancelling, setCancelling] = useState(false)
  const updateScreeningDecision = useSystematicReviewStore(s => s.updateScreeningDecision)
  const loadDetail = useSystematicReviewStore(s => s.loadDetail)
  const getFetchStatus = useSystematicReviewStore(s => s.getFetchStatus)
  const user = useAuthStore(s => s.user)
  // Only the databases that actually returned records belong in the filter.
  const [sources, setSources] = useState<string[]>([])
  useEffect(() => {
    let cancelled = false
    getFetchStatus(reviewId).then(st => { if (!cancelled) setSources(Object.entries(st.sourceCounts ?? {}).filter(([k, n]) => n > 0 && k !== 'Library').map(([k]) => k)) }).catch(() => {})
    return () => { cancelled = true }
  }, [getFetchStatus, reviewId])

  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Filters live in the URL so a refresh or a shared link keeps the same view. Source defaults to every source searched.
  const [urlParams, setUrlParams] = useSearchParams()
  const sourceFilter = urlParams.get('source') || 'all'
  const statusFilter: 'all' | 'needs-review' = urlParams.get('show') === 'needs-review' ? 'needs-review' : 'all'
  const setFilterParam = (key: string, value: string, fallback: string) => setUrlParams(prev => {
    const next = new URLSearchParams(prev)
    if (value === fallback) next.delete(key); else next.set(key, value)
    return next
  }, { replace: true })
  const setSourceFilter = (v: string) => setFilterParam('source', v, 'all')
  const setStatusFilter = (v: 'all' | 'needs-review') => setFilterParam('show', v, 'all')
  const [hideAbstract, setHideAbstract] = useState(false)

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)

  const [records, setRecords] = useState<ScreeningRecord[]>([])
  const [total, setTotal] = useState(0)
  const [summary, setSummary] = useState<ScreeningSummary | null>(detail.screeningSummary)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState(false)

  const [runStatus, setRunStatus] = useState<ScreeningRunStatus | null>(null)
  const [isRunningJob, setIsRunningJob] = useState(false)
  const [statusChecking, setStatusChecking] = useState(true)
  const [runError, setRunError] = useState<string | null>(null)

  const [editingDecisionId, setEditingDecisionId] = useState<string | null>(null)

  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
    searchDebounceRef.current = setTimeout(() => setDebouncedSearch(searchInput), 400)
    return () => { if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current) }
  }, [searchInput])

  const loadRecords = async () => {
    setLoading(true)
    setLoadError(false)
    try {
      const res = await getScreeningRecords(reviewId, {
        search: debouncedSearch || undefined,
        source: sourceFilter === 'all' ? undefined : sourceFilter,
        status: statusFilter === 'all' ? undefined : statusFilter,
        page,
        pageSize,
      })
      setRecords(res.items)
      setTotal(res.total)
      setSummary(res.summary)
    } catch (err) {
      console.error(err)
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadRecords()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, sourceFilter, statusFilter, page, pageSize, reviewId])

  // Poll AI screening run status (same shape as the Fetch papers step's fetch-status poll).
  useEffect(() => {
    let timer: number | null = null
    let cancelled = false
    const poll = async () => {
      try {
        const status = await getScreeningRunStatus(reviewId)
        if (cancelled) return
        setRunStatus(status)
        if (status.isRunning) {
          setIsRunningJob(true)
          timer = window.setTimeout(poll, 2000)
        } else if (isRunningJob) {
          setIsRunningJob(false)
          setRunError(null)
          loadRecords()
          loadDetail(reviewId).catch(() => {})
          onSaved()
        }
      } catch (err) {
        console.error('Failed to poll screening status', err)
        if (!cancelled && isRunningJob) timer = window.setTimeout(poll, 5000)
      }
    }

    if (isRunningJob) {
      poll()
    } else {
      getScreeningRunStatus(reviewId).then(status => {
        if (cancelled) return
        setRunStatus(status)
        if (status.isRunning) setIsRunningJob(true)
      }).catch(() => {}).finally(() => {
        if (!cancelled) setStatusChecking(false)
      })
    }

    return () => { cancelled = true; if (timer) clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunningJob, reviewId])

  const creditsAvailable = !user || hasUnlimitedCredits(user.creditsLimit) ? null : user.creditsLimit + (user.bonusCredits ?? 0) - user.creditsUsed
  // Reviewer-led: the reviewer picks how many of the next records to suggest for (#118.6e; it was always 100).
  const [batch, setBatch] = useState<number>(AI_BATCH_LEDGER)
  const [starting, setStarting] = useState(false)
  const [confirming, setConfirming] = useState(false)
  // The server's own count and price, so the figure confirmed is the figure charged. The local formula fills in until it arrives.
  const [serverEstimate, setServerEstimate] = useState<AiRunEstimate | null>(null)
  useEffect(() => {
    let stale = false
    setServerEstimate(null)
    Promise.resolve(systematicReviewApi.getAiRunEstimate?.(reviewId, mode === 'ReviewerLedger' ? batch : undefined))
      .then(e => { if (!stale && e && typeof e.credits === 'number') setServerEstimate(e) })
      .catch(() => {})
    return () => { stale = true }
  }, [reviewId, mode, batch, summary?.pending])
  const local = aiScreeningEstimate(mode, summary?.pending ?? 0, creditsAvailable, batch)
  const estimate = serverEstimate
    ? { records: serverEstimate.records, credits: serverEstimate.credits,
        shortfall: creditsAvailable === null ? null : Math.max(0, serverEstimate.credits - creditsAvailable) }
    : local
  const minimumCredits = serverEstimate?.minimumCredits ?? AI_MIN_CREDITS
  const perCredit = serverEstimate?.papersPerCredit ?? AI_PAPERS_PER_CREDIT

  const handleRunAiScreening = async () => {
    setConfirming(false)
    if (!hasEnoughCredits(estimate.credits)) return
    setRunError(null)
    // Polling starts only once the server has accepted the run (#118.7a). Polling earlier read "not running" before the job had
    // begun and took that as finished, so the page showed no sign of the run. The server now marks the run as running before it
    // answers, so the first poll after this sees it.
    setStarting(true)
    try {
      await runAiScreeningAction(reviewId, mode === 'ReviewerLedger' ? batch : undefined)
      setIsRunningJob(true)
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status === 409) { setIsRunningJob(true); return } // already running: follow that run
      console.error('Failed to start AI screening', err)
      setRunError(status === 402 ? `Not enough credits for this run (about ${estimate.credits}).` : 'Could not start AI screening. Please try again.')
    } finally {
      setStarting(false)
    }
  }

  const handleCancelAiScreening = async () => {
    setCancelling(true)
    try {
      await cancelAiScreening(reviewId)
    } catch (err) {
      console.error('Failed to cancel AI screening', err)
      setRunError('Could not stop AI screening. Please try again.')
    } finally {
      setCancelling(false)
    }
  }

  const handleOverride = async (decisionId: string, verdict: ScreeningVerdict) => {
    setEditingDecisionId(null)
    try {
      await updateScreeningDecision(reviewId, decisionId, verdict)
      await loadRecords()
      await loadDetail(reviewId).catch(() => {})
      onSaved()
    } catch (err) {
      console.error('Failed to override decision', err)
    }
  }

  const criteria = detail.criteria
  const criteriaLabels = useMemo(
    () => disambiguateLabels(criteria, c => c.name || c.type),
    [criteria],
  )

  return (
    <div>
      {/* Filter/search bar */}
      <div className="flex flex-wrap items-center gap-4 mb-4">
        <div className="relative w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" />
          <input
            value={searchInput}
            onChange={e => { setSearchInput(e.target.value); setPage(1) }}
            placeholder="Filter papers by title, author, journal, DOI, abstract, or source"
            className="w-full pl-9 pr-3 py-1.5 border border-slate-200 rounded-lg text-[13px] outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 transition"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-widest">Source</span>
          <div className="relative">
            <select
              value={sourceFilter}
              onChange={e => { setSourceFilter(e.target.value); setPage(1) }}
              className="appearance-none pl-3 pr-8 py-1.5 bg-white border border-slate-200 rounded-lg text-[12px] font-medium text-slate-700 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 transition"
            >
              <option value="all">All sources</option>
              {sources.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-600 pointer-events-none" />
          </div>
        </div>

        <div className="flex p-0.5 bg-slate-100 rounded-lg border border-slate-200">
          <button
            onClick={() => { setStatusFilter('all'); setPage(1) }}
            className={cn(
              'px-3 py-1 text-[12px] font-medium rounded-md transition-all',
              statusFilter === 'all' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-700 hover:text-slate-700',
            )}
          >
            All ({summary?.total ?? total})
          </button>
          <button
            onClick={() => { setStatusFilter('needs-review'); setPage(1) }}
            title="Records the AI could not decide (an uncertain verdict or conflicting criteria). They need your decision."
            className={cn(
              'px-3 py-1 text-[12px] font-medium rounded-md transition-all',
              statusFilter === 'needs-review' ? 'bg-white text-amber-text shadow-sm' : 'text-slate-700 hover:text-slate-700',
            )}
          >
            Needs review ({summary?.needsManualReview ?? 0})
          </button>
        </div>

        <div className="flex-1" />
        <span className="text-[12px] text-slate-700 font-medium">Showing {records.length} of {total}</span>
      </div>

      {/* AI suggestions */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        {mode === 'ReviewerLedger' && !isRunningJob && (
          <label className="flex items-center gap-1.5 text-[13px] text-slate-800">
            Records
            <select value={batch} onChange={e => { setBatch(Number(e.target.value)); setConfirming(false) }}
              className="rounded-md border border-slate-300 bg-white px-1.5 py-1 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
              {AI_BATCH_CHOICES.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
        <button
          type="button"
          onClick={() => setConfirming(true)}
          aria-expanded={confirming}
          disabled={isRunningJob || starting || statusChecking || estimate.records === 0}
          className={mode === 'AiAssisted' ? btn.primary : btn.secondary}
        >
          {isRunningJob || starting ? <Loader2 size={14} className="animate-spin" aria-hidden /> : null}
          {starting
            ? 'Starting…'
            : isRunningJob
            ? `Working… ${runStatus?.done ?? 0}/${runStatus?.total ?? 0}`
            : mode === 'ReviewerLedger'
              ? `Suggest for the next ${estimate.records} records`
              : `Run AI screening on ${estimate.records} records`}
        </button>

        {isRunningJob && (
          <button type="button" onClick={handleCancelAiScreening} disabled={cancelling} className={btn.secondary}>
            {cancelling ? 'Stopping…' : 'Stop'}
          </button>
        )}
        <span className="text-[13px] text-slate-800" role="status" aria-live="polite">
          {starting
            ? 'Starting the AI run…'
            : isRunningJob
            ? 'Running in the background. You can keep screening.'
            : estimate.records === 0
              ? 'No undecided records to suggest for.'
              : `${serverEstimate ? '' : 'About '}${estimate.credits} credits (1 per ${perCredit} records, at least ${minimumCredits}, so up to ${minimumCredits * perCredit} records cost ${minimumCredits}). Suggestions only; your decisions are never overwritten.`}
        </span>
        {!isRunningJob && estimate.shortfall !== null && estimate.shortfall > 0 && (
          <span className="text-[13px] font-medium text-amber-text">You need {estimate.shortfall} more credits.</span>
        )}

        <button type="button" onClick={() => setHideAbstract(v => !v)} className={`${btn.secondary} ml-auto`}>
          {hideAbstract ? <Eye size={14} aria-hidden /> : <EyeOff size={14} aria-hidden />}
          {hideAbstract ? 'Abstracts: hidden' : 'Abstracts: shown'}
        </button>
      </div>

      {confirming && !isRunningJob && (
        <div role="group" aria-label="Confirm the AI run" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-purple-accent/40 bg-purple-tint px-3 py-2">
          <p className="text-[13px] text-slate-900">
            {mode === 'ReviewerLedger' ? `Suggest for the next ${estimate.records} records` : `Screen ${estimate.records} records`} for {estimate.credits} credits?
            {estimate.records <= minimumCredits * perCredit && ` Runs of ${minimumCredits * perCredit} records or fewer all cost the minimum ${minimumCredits} credits.`}
          </p>
          <button type="button" onClick={() => { void handleRunAiScreening() }} className={btn.primary}>Start for {estimate.credits} credits</button>
          <button type="button" onClick={() => setConfirming(false)} className={btn.secondary}>Cancel</button>
        </div>
      )}

      {runError && (
        <p className="text-[12px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">{runError}</p>
      )}

      <AgreementCheckPanel reviewId={reviewId} />

      <p className="mb-2 text-[12px] text-slate-600">
        Criteria: <span className="font-semibold">✓</span> met · <span className="font-semibold">✗</span> not met · <span className="font-semibold">?</span> unclear · – not screened yet.
        Hover a cell for the AI's reason; click it to change the verdict.
      </p>

      {/* Matrix table */}
      {loading ? (
        <div className="py-20 flex justify-center"><Loader2 size={24} className="animate-spin text-slate-300" /></div>
      ) : loadError ? (
        <div className="py-12 text-center border border-red-200 bg-red-50 rounded-xl">
          <p className="text-[13px] text-red-600 font-medium">Error loading papers. The backend might not be available.</p>
        </div>
      ) : records.length === 0 ? (
        <div className="py-20 text-center border border-slate-200 border-dashed rounded-xl bg-slate-50/50">
          <p className="text-[14px] font-semibold text-slate-600 mb-1">No papers match this filter.</p>
          <p className="text-[13px] text-slate-600">Papers ready for screening will appear here once fetched and deduplicated.</p>
        </div>
      ) : (
        <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
                  <caption className="sr-only">AI suggestions: one verdict per criterion for each record</caption>
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[12px] font-bold text-slate-700 uppercase tracking-wider">
                  <th className="sticky left-0 z-10 bg-slate-50 px-3 py-3 font-semibold min-w-[200px] max-w-[260px] shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]">Source Information</th>
                  {!hideAbstract && <th className="px-3 py-3 font-semibold border-l border-slate-200 min-w-[200px] max-w-[260px]">Abstract</th>}
                  {criteria.map(c => (
                    <th
                      key={c.id}
                      title={c.description}
                      className="px-2.5 py-3 font-semibold border-l border-slate-200 min-w-[76px] whitespace-nowrap"
                    >
                      {criteriaLabels.get(c.id)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map(r => (
                  <tr key={r.paperId} className={cn('hover:bg-slate-50/50 transition-colors group border-l-4', OVERALL_BORDER[r.overall])}>
                    <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50/50 px-3 py-3.5 align-top max-w-[260px] shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]">
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        <span className="text-[11px] font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded">{r.source}</span>
                        <span className="text-[11px] font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded">{r.typeBadge}</span>
                      </div>
                      <p className="text-[14px] font-bold text-slate-900 leading-tight mb-2">{r.title}</p>
                      <p className="text-[12px] text-slate-600 leading-snug">{r.authors}</p>
                      <p className="text-[12px] text-slate-700">{r.publicationDate} · {r.journal}</p>
                    </td>
                    {!hideAbstract && (
                      <td className="px-3 py-3.5 align-top border-l border-slate-100 max-w-[260px]">
                        <p className="text-[12px] text-slate-600 leading-relaxed line-clamp-3">{r.abstract}</p>
                      </td>
                    )}
                    {criteria.map(c => {
                      const decision = r.decisions.find(d => d.criterionId === c.id)
                      if (!decision) return <td key={c.id} className="px-2.5 py-3.5 align-top border-l border-slate-100" />
                      const isEditing = editingDecisionId === decision.id
                      return (
                        <td key={c.id} className="px-2.5 py-3.5 align-top border-l border-slate-100">
                          {isEditing ? (
                            <select
                              autoFocus
                              defaultValue={decision.verdict}
                              onBlur={() => setEditingDecisionId(null)}
                              onChange={e => handleOverride(decision.id, e.target.value as ScreeningVerdict)}
                              className="border border-violet-300 rounded-md px-1.5 py-1 text-[12px] font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-violet-100"
                            >
                              <option value="Match">Match</option>
                              <option value="NoMatch">No Match</option>
                              <option value="Uncertain">Uncertain</option>
                            </select>
                          ) : (
                            <ScreeningVerdictBadge
                              compact
                              verdict={decision.verdict}
                              isManualOverride={decision.isManualOverride}
                              title={decision.aiRationale ?? undefined}
                              aiModel={decision.aiModel}
                              onClick={() => setEditingDecisionId(decision.id)}
                            />
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {total > 0 && (
            <div className="border-t border-slate-200 px-4 py-3 flex items-center justify-between bg-slate-50">
              <span className="text-[12px] text-slate-700 font-medium">
                Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, total)} of {total} papers
              </span>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] text-slate-700">Show:</span>
                  <select
                    value={pageSize}
                    onChange={e => { setPageSize(Number(e.target.value)); setPage(1) }}
                    className="border border-slate-200 rounded px-2 py-1 text-[12px] text-slate-700 bg-white outline-none"
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="px-3 py-1 border border-slate-200 rounded text-[12px] font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    Previous
                  </button>
                  <span className="text-[12px] text-slate-700 font-medium min-w-[3rem] text-center">
                    {page} / {Math.max(1, Math.ceil(total / pageSize))}
                  </span>
                  <button
                    onClick={() => setPage(p => p + 1)}
                    disabled={page >= Math.ceil(total / pageSize)}
                    className="px-3 py-1 border border-slate-200 rounded text-[12px] font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
