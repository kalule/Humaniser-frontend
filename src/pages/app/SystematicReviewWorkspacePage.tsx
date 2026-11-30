import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { GitFork, Loader2 } from 'lucide-react'
import { cn } from '../../lib/utils'
import { PIPELINE_STEPS, isStepId, nextBlockedReason, stepState, type StepId } from '../../lib/systematicReviewSteps'
import { useSystematicReviewStore } from '../../store/systematicReviewStore'
import type { SystematicReviewDetail } from '../../types/systematicReview'
import PrismaView from '../../components/prisma/PrismaView'
import { ExtractionStep } from '../../components/systematicReview/extraction/ExtractionStep'
import { ChainingStep } from '../../components/systematicReview/chaining/ChainingStep'
import { computeStepStaleness } from '../../lib/reviewStaleness'
import RiskOfBiasStep from './RiskOfBiasStep'
import RobinsIStep from './RobinsIStep'
import EvidenceGradingStep from './EvidenceGradingStep'
import WriteSlrStep from './WriteSlrStep'
import ReviewSummaryBar from './ReviewSummaryBar'
import { StudioStepRail, type StudioStep } from '../../components/literatureReview/StudioStepRail'
import { StepFooter } from '../../components/literatureReview/StepFooter'
import { WorkspaceHeader } from '../../components/systematicReview/WorkspaceHeader'
import { WorkspaceContextRail } from '../../components/systematicReview/WorkspaceContextRail'
import { EligibilityStep } from '../../components/systematicReview/eligibility/EligibilityStep'
import { SearchStringsStep } from '../../components/systematicReview/searchStrings/SearchStringsStep'
import { FetchPapersStep } from '../../components/systematicReview/fetchPapers/FetchPapersStep'
import { DedupStep } from '../../components/systematicReview/dedup/DedupStep'
import { TitleAbstractStep } from '../../components/systematicReview/screening/TitleAbstractStep'
import { FullTextStep } from '../../components/systematicReview/fullText/FullTextStep'
import { SaveTrackerProvider, useSaveTrackerState } from '../../components/systematicReview/saveTracker'

// ── Risk of Bias tool selector + step switch ───────────────────────────────
// RoB 2 is the default for every review (unchanged behavior). ROBINS-I is an opt-in alternative
// for non-randomized/observational studies — see RiskOfBiasTool's backend doc comment. Switching
// is blocked server-side once any assessment has started, so this UI doesn't need to precompute
// that itself; it just surfaces whatever error the API returns.

function RiskOfBiasSection({ reviewId, detail, onSaved }: {
  reviewId: string
  detail:   SystematicReviewDetail
  onSaved:  () => void
}) {
  const setRiskOfBiasTool = useSystematicReviewStore(s => s.setRiskOfBiasTool)
  const [switching, setSwitching] = useState(false)

  const handleSwitch = async (tool: 'RobTwo' | 'RobinsI') => {
    if (tool === detail.riskOfBiasTool) return
    setSwitching(true)
    try {
      await setRiskOfBiasTool(reviewId, tool)
    } catch {
      toast.error("Can't switch tools once assessment has started for this review.")
    } finally {
      setSwitching(false)
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="shrink-0 px-6 pt-4 flex items-center gap-2">
        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">Quality appraisal tool</span>
        <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-0.5">
          <button
            onClick={() => handleSwitch('RobTwo')}
            disabled={switching}
            className={cn(
              'px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors',
              detail.riskOfBiasTool === 'RobTwo' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700',
            )}
          >
            Cochrane RoB 2 (RCTs)
          </button>
          <button
            onClick={() => handleSwitch('RobinsI')}
            disabled={switching}
            className={cn(
              'px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors',
              detail.riskOfBiasTool === 'RobinsI' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700',
            )}
          >
            ROBINS-I (non-randomized)
          </button>
        </div>
      </div>
      {detail.riskOfBiasToolNote && (
        <p className="px-6 pt-2 text-[11px] text-slate-500 leading-relaxed">{detail.riskOfBiasToolNote}</p>
      )}
      <div className="flex-1 min-h-0">
        {detail.riskOfBiasTool === 'RobinsI'
          ? <RobinsIStep reviewId={reviewId} detail={detail} onSaved={onSaved} />
          : <RiskOfBiasStep reviewId={reviewId} detail={detail} onSaved={onSaved} />}
      </div>
    </div>
  )
}

// ── Main page ────────────────────────────────────────────────────────────────
// Shell shared with Literature Review: the step list on the left (StudioStepRail, with an explicit state per step), the step in
// the middle, a read-only summary on the right, and one sticky footer whose purple button is the only primary action. Everything
// else (mark reviewed, PRISMA, exports, send to project, auto-run) lives in the header's "…" menu.

export default function SystematicReviewWorkspacePage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const loadDetail = useSystematicReviewStore(s => s.loadDetail)
  const lockProtocol = useSystematicReviewStore(s => s.lockProtocol)
  const detail = useSystematicReviewStore(s => (id ? s.details[id] : undefined))
  const tracker = useSaveTrackerState()

  const [loadError, setLoadError] = useState(false)
  const [scrollToFilters, setScrollToFilters] = useState(false)

  useEffect(() => {
    if (!id) return
    loadDetail(id).catch(() => setLoadError(true))
  }, [id, loadDetail])

  const urlStep = searchParams.get('step')
  const currentStepId: StepId = isStepId(urlStep) ? urlStep : 'eligibility'
  const currentIdx = PIPELINE_STEPS.findIndex(s => s.id === currentStepId)
  const prevStep = currentIdx > 0 ? PIPELINE_STEPS[currentIdx - 1] : null
  const nextStep = currentIdx < PIPELINE_STEPS.length - 1 ? PIPELINE_STEPS[currentIdx + 1] : null

  const goToStep = (stepId: StepId) => setSearchParams({ step: stepId }, { replace: false })
  // The PRISMA 2020 view is a workspace tab (?view=prisma) beside the steps; choosing any step returns to it. The step stays in the URL
  // so the diagram can highlight the boxes that step produces.
  const prismaView = searchParams.get('view') === 'prisma'
  const openPrisma = () => setSearchParams({ step: currentStepId, view: 'prisma' }, { replace: false })

  useEffect(() => {
    if (!scrollToFilters || currentStepId !== 'eligibility' || !detail) return
    const el = document.getElementById('sources-filters')
    if (el) {
      el.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
      el.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true })
    }
    setScrollToFilters(false)
  }, [scrollToFilters, currentStepId, detail])

  if (loadError) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <p className="mb-2 text-[14px] font-semibold text-slate-800">Couldn't load this review</p>
        <button onClick={() => navigate('/app/systematic-review')} className="text-[13px] font-medium text-purple-deep hover:text-purple-accent">
          Back to Systematic Reviews
        </button>
      </div>
    )
  }

  if (!detail) {
    return (
      <div className="flex h-full items-center justify-center" role="status" aria-label="Loading review">
        <Loader2 size={20} className="animate-spin text-purple-accent" />
      </div>
    )
  }

  const handleSaved = tracker.markSaved
  const steps: StudioStep[] = PIPELINE_STEPS.map(s => {
    const st = stepState(s.id, detail)
    return { id: s.id, label: s.label, count: st.count, state: st.state, reason: st.reason }
  })
  const current = stepState(currentStepId, detail)
  const blocked = nextBlockedReason(currentStepId, detail)
  const statusLine = current.state === 'complete' ? `Complete · ${current.count}`
    : current.state === 'in-progress' ? `In progress · ${current.count}`
    : current.state === 'locked' ? `Locked · ${current.reason}`
    : current.count

  return (
    <SaveTrackerProvider value={tracker}>
      <div className="flex h-full flex-col overflow-hidden bg-white">
        <WorkspaceHeader
          detail={detail}
          currentStepId={currentStepId}
          currentStepLabel={PIPELINE_STEPS[currentIdx].label}
          tracker={tracker}
          onOpenPrismaDiagram={openPrisma}
        />
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="shrink-0 border-b border-slate-200 px-4 py-2 lg:w-64 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:px-3 lg:py-4">
            <StudioStepRail
              steps={steps} current={currentIdx} reached={PIPELINE_STEPS.length - 1} label="Review steps"
              onSelect={i => goToStep(PIPELINE_STEPS[i].id)}
            />
            <div className="mt-2 border-t border-slate-200 pt-2 lg:mt-4 lg:pt-3">
              <p className="hidden px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-widest text-slate-500 lg:block">Report</p>
              <button
                type="button"
                onClick={prismaView ? () => goToStep(currentStepId) : openPrisma}
                aria-current={prismaView ? 'page' : undefined}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] font-semibold transition-colors',
                  prismaView ? 'bg-purple-tint text-purple-deep' : 'text-slate-700 hover:bg-slate-100',
                )}
              >
                <GitFork size={14} aria-hidden className="shrink-0" />
                PRISMA 2020 flow
              </button>
            </div>
          </div>
          {prismaView ? (
            <div className="min-h-0 flex-1">
              <PrismaView
                reviewId={detail.id}
                reviewTitle={detail.title?.trim() || detail.researchQuestion?.trim() || 'Systematic review'}
                onClose={() => goToStep(currentStepId)}
                backLabel={`Back to ${PIPELINE_STEPS[currentIdx].label}`}
              />
            </div>
          ) : (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
            <div className="flex flex-1 flex-col xl:flex-row">
              <div className="min-w-0 flex-1">
                {currentIdx >= PIPELINE_STEPS.findIndex(s => s.id === 'screening-ft') && <ReviewSummaryBar reviewId={detail.id} />}
                {currentStepId === 'eligibility' && (
                  <div className="max-w-5xl px-4 py-5 sm:px-6"><EligibilityStep detail={detail} /></div>
                )}
                {currentStepId === 'search-strings' && (
                  <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6"><SearchStringsStep detail={detail} onEditCriteria={() => goToStep('eligibility')} /></div>
                )}
                {currentStepId === 'fetch-papers' && (
                  <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6"><FetchPapersStep detail={detail} /></div>
                )}
                {currentStepId === 'dedup' && (
                  <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6">
                    <DedupStep detail={detail} onEditFilters={() => { goToStep('eligibility'); setScrollToFilters(true) }} />
                  </div>
                )}
                {currentStepId === 'screening-ta' && (
                  <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6"><TitleAbstractStep detail={detail} /></div>
                )}
                {currentStepId === 'screening-ft' && (
                  <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6"><FullTextStep detail={detail} /></div>
                )}
                {currentStepId === 'snowball' && (
                  <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6"><ChainingStep detail={detail} onGoToStep={goToStep} /></div>
                )}
                {currentStepId === 'extraction' && (
                  <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6"><ExtractionStep detail={detail} onGoToStep={goToStep} /></div>
                )}
                {currentStepId === 'risk-of-bias' && <RiskOfBiasSection reviewId={detail.id} detail={detail} onSaved={handleSaved} />}
                {currentStepId === 'evidence-grading' && <EvidenceGradingStep reviewId={detail.id} detail={detail} onSaved={handleSaved} />}
                {currentStepId === 'write-slr' && <WriteSlrStep reviewId={detail.id} detail={detail} onSaved={handleSaved} />}
              </div>
              <div className="shrink-0 border-t border-slate-200 bg-slate-50/60 p-4 xl:w-80 xl:border-l xl:border-t-0">
                <WorkspaceContextRail
                  detail={detail}
                  onEditFilters={() => { goToStep('eligibility'); setScrollToFilters(true) }}
                  onLockProtocol={() => tracker.track(() => lockProtocol(detail.id))}
                />
              </div>
            </div>
            <StepFooter
              className="mt-0"
              onBack={prevStep ? () => goToStep(prevStep.id) : undefined}
              backHint={prevStep ? `to ${prevStep.label}` : undefined}
              summary={statusLine}
              reason={nextStep ? blocked : null}
              primaryLabel={nextStep ? `Next: ${nextStep.label}` : 'Back to all reviews'}
              // While Step 1 has no criteria its generator is the one primary action on screen.
              primaryTone={(currentStepId === 'eligibility' && detail.criteria.length === 0)
                || (currentStepId === 'search-strings' && detail.searchStrings.length === 0)
                || (currentStepId === 'fetch-papers' && (detail.paperCount ?? 0) === 0)
                || (currentStepId === 'dedup' && !detail.latestDedupeRun)
                // Next is unavailable while records are undecided, so the screening controls hold the one purple button.
                // Records the search added are waiting at screening, so the step's own "Screen the new records" holds the one purple button.
                || (currentStepId === 'snowball' && computeStepStaleness(detail).screeningPending > 0)
                // Values the model could not back with a quote wait for the student: opening them is the step's one purple action.
                || (currentStepId === 'extraction' && (detail.extractionSummary?.toCheck ?? 0) > 0)
                || ((currentStepId === 'screening-ta' || currentStepId === 'screening-ft') && blocked !== null) ? 'secondary' : 'primary'}
              onPrimary={() => (nextStep ? goToStep(nextStep.id) : navigate('/app/systematic-review'))}
            />
          </div>
          )}
        </div>
      </div>
    </SaveTrackerProvider>
  )
}
