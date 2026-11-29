import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { AnimatePresence } from 'framer-motion'
import { ChevronDown, ChevronUp, GitFork, Loader2, Plus, RefreshCw, X } from 'lucide-react'
import { cn, formatDate } from '../../lib/utils'
import { PIPELINE_STEPS, isStepId, nextBlockedReason, stepState, type StepId } from '../../lib/systematicReviewSteps'
import { useSystematicReviewStore } from '../../store/systematicReviewStore'
import type { EligibilityCriterion, SearchStringItem, SystematicReviewDetail } from '../../types/systematicReview'
import ConfirmActionModal from '../../components/app/ConfirmActionModal'
import PrismaView from '../../components/prisma/PrismaView'
import FetchPapersStep from './FetchPapersStep'
import DedupeFilterStep from './DedupeFilterStep'
import TitleAbstractScreeningStep from './TitleAbstractScreeningStep'
import FullTextScreeningStep from './FullTextScreeningStep'
import ExtractionStep from './ExtractionStep'
import SnowballStep from './SnowballStep'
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
import { SaveTrackerProvider, useSaveTrackerState } from '../../components/systematicReview/saveTracker'

// ── Form Search Strings step ────────────────────────────────────────────────

function CriteriaReferencePanel({ criteria }: { criteria: EligibilityCriterion[] }) {
  const [open, setOpen] = useState(true)
  const usable = criteria.filter(c => c.searchStringUse === 'DatabaseFilter')
  const screeningOnly = criteria.filter(c => c.searchStringUse === 'ScreeningOnly')

  return (
    <div className="border border-slate-200 rounded-xl p-4 mb-6">
      <button onClick={() => setOpen(v => !v)} className="w-full flex items-center justify-between text-[13px] font-bold text-slate-800">
        Eligibility criteria used in search strings
        {open ? <ChevronUp size={14} className="text-slate-400" /> : <ChevronDown size={14} className="text-slate-400" />}
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          {usable.length === 0 ? (
            <p className="text-[12px] text-slate-400">
              No criteria are set to "Use to find papers" yet — go back to Eligibility Criteria to flag some, or
              generation will fall back to the research question alone.
            </p>
          ) : (
            usable.map(c => (
              <div key={c.id} className="text-[12px]">
                <span className="font-semibold text-violet-600">{c.type}</span>{' '}
                <span className="font-medium text-slate-800">{c.name}</span>
                {c.description && <span className="text-slate-500"> — {c.description}</span>}
              </div>
            ))
          )}
          {screeningOnly.length > 0 && (
            <div className="pt-2 mt-2 border-t border-slate-100">
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-1">Not used in search (screening only)</p>
              {screeningOnly.map(c => (
                <p key={c.id} className="text-[12px] text-slate-400">{c.type}: {c.name}</p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Search string card ───────────────────────────────────────────────────────

function SearchStringCard({ reviewId, item, index, onSaved, onDeleted }: {
  reviewId:  string
  item:      SearchStringItem
  index:     number
  onSaved:   () => void
  onDeleted: () => void
}) {
  const store = useSystematicReviewStore()
  const [expanded, setExpanded] = useState(true)
  const [text, setText] = useState(item.queryText)
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [addingTerm, setAddingTerm] = useState(false)
  const [termDraft, setTermDraft] = useState('')
  const [submittingTerm, setSubmittingTerm] = useState(false)
  const [pendingClear, setPendingClear] = useState(false)
  const [pendingDelete, setPendingDelete] = useState(false)
  const termInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { setText(item.queryText) }, [item.queryText])
  useEffect(() => { if (addingTerm) termInputRef.current?.focus() }, [addingTerm])

  const handleBlur = async () => {
    if (text === item.queryText) return
    const validation = await store.validateSearchString(reviewId, item.id, text)
    setErrors(validation.errors)
    setSaving(true)
    try {
      await store.updateSearchString(reviewId, item.id, text)
      onSaved()
    } finally {
      setSaving(false)
    }
  }

  const handleAddTerm = async () => {
    const term = termDraft.trim()
    if (!term) { setAddingTerm(false); return }
    setSubmittingTerm(true)
    try {
      await store.addSearchTerm(reviewId, item.id, term)
      setTermDraft('')
      setAddingTerm(false)
      setErrors([])
      onSaved()
    } finally {
      setSubmittingTerm(false)
    }
  }

  const handleRemoveTerm = async (termIndex: number) => {
    await store.removeSearchTerm(reviewId, item.id, termIndex)
    onSaved()
  }

  const handleClear = async () => {
    await store.clearSearchString(reviewId, item.id)
    setErrors([])
    setPendingClear(false)
    onSaved()
  }

  const handleDelete = async () => {
    await store.deleteSearchString(reviewId, item.id)
    setPendingDelete(false)
    onDeleted()
  }

  const statusMessage = item.isUserEdited
    ? 'Hand-edited — this query was typed directly and may no longer match its structured terms.'
    : item.terms.length > 0
    ? `Built from ${item.terms.length} structured term${item.terms.length === 1 ? '' : 's'}.`
    : 'No structured terms yet. Add terms below or edit the generated query directly.'

  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden">
      <div
        onClick={() => setExpanded(v => !v)}
        className="flex items-center gap-2.5 px-4 py-3 cursor-pointer hover:bg-slate-50/60 transition-colors"
      >
        <span className="text-[13px] font-bold text-slate-800">Search string {index + 1}</span>
        <div className="flex-1" />
        <button
          onClick={e => { e.stopPropagation(); setPendingDelete(true) }}
          className="text-[11px] text-slate-400 hover:text-red-500 transition-colors shrink-0"
        >
          trash
        </button>
        {expanded ? <ChevronUp size={14} className="text-slate-400 shrink-0" /> : <ChevronDown size={14} className="text-slate-400 shrink-0" />}
      </div>

      {expanded && (
        <div className="px-4 pb-4 pt-1 border-t border-slate-100">
          <p className="text-[11px] text-slate-400 mb-2 mt-3">{statusMessage}</p>

          {item.terms.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              {item.terms.map((term, i) => (
                <span
                  key={`${term}-${i}`}
                  className="flex items-center gap-1 text-[11px] font-medium pl-2.5 pr-1.5 py-1 rounded-full bg-violet-100 text-violet-700"
                >
                  {term}
                  <button
                    onClick={() => handleRemoveTerm(i)}
                    className="text-violet-400 hover:text-violet-700 transition-colors"
                    title={`Remove "${term}"`}
                  >
                    <X size={10} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-1">Query used for retrieval</label>
          <textarea
            rows={3}
            value={text}
            onChange={e => setText(e.target.value)}
            onBlur={handleBlur}
            placeholder="No structured terms yet. Add terms below or edit the generated query directly."
            className="w-full resize-y border border-slate-200 rounded-lg px-3 py-2 text-[12px] font-mono text-slate-800 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 transition placeholder-slate-400"
          />
          <p className="text-[11px] text-slate-400 mt-1.5">
            Structured terms control the executable query. Switch to raw editing if you want to paste a full boolean string.
          </p>
          {saving && <p className="text-[10px] text-slate-400 mt-1">Saving…</p>}
          {errors.length > 0 && (
            <ul className="mt-1.5 space-y-0.5">
              {errors.map(e => <li key={e} className="text-[11px] text-red-600">{e}</li>)}
            </ul>
          )}

          <div className="flex items-center gap-3 mt-2.5">
            {addingTerm ? (
              <div className="flex items-center gap-1.5">
                <input
                  ref={termInputRef}
                  value={termDraft}
                  onChange={e => setTermDraft(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleAddTerm(); if (e.key === 'Escape') setAddingTerm(false) }}
                  placeholder="e.g. bronchial asthma"
                  className="border border-slate-200 rounded-lg px-2.5 py-1 text-[12px] text-slate-800 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 transition placeholder-slate-400 w-44"
                />
                <button
                  onClick={handleAddTerm}
                  disabled={submittingTerm || !termDraft.trim()}
                  className="text-[11px] font-semibold text-violet-600 hover:text-violet-700 transition-colors disabled:opacity-50"
                >
                  {submittingTerm ? <Loader2 size={11} className="animate-spin" /> : 'Add'}
                </button>
                <button onClick={() => setAddingTerm(false)} className="text-[11px] text-slate-400 hover:text-slate-600 transition-colors">
                  Cancel
                </button>
              </div>
            ) : (
              <button onClick={() => setAddingTerm(true)} className="text-[11px] font-medium text-violet-400 hover:text-violet-600 transition-colors">
                Add search term
              </button>
            )}
            <button
              onClick={() => (text.trim().length > 0 ? setPendingClear(true) : handleClear())}
              className="text-[11px] font-medium text-slate-400 hover:text-red-500 transition-colors"
            >
              Clear query
            </button>
          </div>
        </div>
      )}

      <AnimatePresence>
        {pendingClear && (
          <ConfirmActionModal
            title="Clear this search string?"
            message="This removes its structured terms and empties the query text. This can't be undone."
            confirmLabel="Clear"
            onClose={() => setPendingClear(false)}
            onConfirm={handleClear}
          />
        )}
        {pendingDelete && (
          <ConfirmActionModal
            title="Remove this search string?"
            message={`"Search string ${index + 1}" will be deleted.`}
            confirmLabel="Remove"
            onClose={() => setPendingDelete(false)}
            onConfirm={handleDelete}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

// Archived whenever "Regenerate with AI" replaces the live search strings — read-only, informational.
function SearchStringHistoryPanel({ reviewId, refreshKey }: { reviewId: string; refreshKey: number }) {
  const getSearchStringHistory = useSystematicReviewStore(s => s.getSearchStringHistory)
  const [open, setOpen] = useState(false)
  const [history, setHistory] = useState<import('../../types/systematicReview').SearchStringHistoryItem[]>([])

  useEffect(() => {
    let cancelled = false
    getSearchStringHistory(reviewId).then(result => { if (!cancelled) setHistory(result) }).catch(() => {})
    return () => { cancelled = true }
  }, [reviewId, refreshKey, getSearchStringHistory])

  if (history.length === 0) return null

  return (
    <div className="border border-slate-200 rounded-xl p-4 mb-6">
      <button onClick={() => setOpen(v => !v)} className="w-full flex items-center justify-between text-[13px] font-bold text-slate-800">
        Prior search strings ({history.length})
        {open ? <ChevronUp size={14} className="text-slate-400" /> : <ChevronDown size={14} className="text-slate-400" />}
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          <p className="text-[11px] text-slate-500 mb-2">
            Replaced by a previous "Regenerate with AI" run — kept here so the exact query that produced earlier results stays reproducible.
          </p>
          {history.map(h => (
            <div key={h.id} className="text-[12px] bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              <div className="flex items-center justify-between mb-1">
                <span className="text-slate-400">{formatDate(h.archivedAt)}</span>
                <span className="font-semibold text-slate-600">{h.fetchedPaperCount} paper{h.fetchedPaperCount === 1 ? '' : 's'} fetched</span>
              </div>
              <p className="font-mono text-slate-700 break-words">{h.queryText}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function FormSearchStringsStep({ reviewId, detail, onSaved }: {
  reviewId: string
  detail:   SystematicReviewDetail
  onSaved:  () => void
}) {
  const store = useSystematicReviewStore()
  const [generating, setGenerating] = useState(false)
  const [addingBlank, setAddingBlank] = useState(false)
  const [pendingRegenerate, setPendingRegenerate] = useState(false)
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0)
  const hasStrings = detail.searchStrings.length > 0

  const runGenerate = async () => {
    setGenerating(true)
    try {
      await store.generateSearchStrings(reviewId)
      onSaved()
    } finally {
      setGenerating(false)
      setPendingRegenerate(false)
      setHistoryRefreshKey(k => k + 1)
    }
  }

  const handleAddBlank = async () => {
    setAddingBlank(true)
    try {
      await store.createSearchString(reviewId)
      onSaved()
    } finally {
      setAddingBlank(false)
    }
  }

  return (
    <div className="max-w-3xl px-6 py-6">
      <h2 className="text-[18px] font-bold text-slate-900 mb-1">Form Search Strings</h2>
      <p className="text-[13px] text-slate-500 mb-5">
        Build boolean query blocks from structured terms. Each block is independent — add or remove as many as you need.
      </p>

      <CriteriaReferencePanel criteria={detail.criteria} />
      <SearchStringHistoryPanel reviewId={reviewId} refreshKey={historyRefreshKey} />

      {hasStrings && (
        <div className="space-y-3 mb-4">
          {detail.searchStrings.map((item, i) => (
            <SearchStringCard key={item.id} reviewId={reviewId} item={item} index={i} onSaved={onSaved} onDeleted={onSaved} />
          ))}
        </div>
      )}

      <div className="flex items-center justify-between">
        <button
          onClick={handleAddBlank}
          disabled={addingBlank}
          className="flex items-center gap-1.5 text-[12px] font-medium text-violet-400 hover:text-violet-600 transition-colors disabled:opacity-50"
        >
          {addingBlank ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
          Add another search string
        </button>

        <button
          onClick={() => (hasStrings ? setPendingRegenerate(true) : runGenerate())}
          disabled={generating}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[12px] font-semibold transition-colors shadow-sm shadow-violet-200 disabled:opacity-60"
        >
          {generating ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
          {hasStrings ? 'Regenerate with AI' : 'Generate Search Strings'}
        </button>
      </div>

      <AnimatePresence>
        {pendingRegenerate && (
          <ConfirmActionModal
            title="Regenerate all search strings?"
            message="This replaces every search string with a fresh AI-generated set, including any you've hand-edited. This can't be undone."
            confirmLabel="Regenerate"
            onClose={() => setPendingRegenerate(false)}
            onConfirm={runGenerate}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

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
                {currentStepId === 'search-strings' && <FormSearchStringsStep reviewId={detail.id} detail={detail} onSaved={handleSaved} />}
                {currentStepId === 'fetch-papers' && <FetchPapersStep reviewId={detail.id} detail={detail} onSaved={handleSaved} />}
                {currentStepId === 'dedup' && <DedupeFilterStep reviewId={detail.id} detail={detail} onSaved={handleSaved} />}
                {currentStepId === 'screening-ta' && <TitleAbstractScreeningStep reviewId={detail.id} detail={detail} onSaved={handleSaved} />}
                {currentStepId === 'screening-ft' && <FullTextScreeningStep reviewId={detail.id} detail={detail} onSaved={handleSaved} />}
                {currentStepId === 'snowball' && <SnowballStep reviewId={detail.id} detail={detail} onSaved={handleSaved} />}
                {currentStepId === 'extraction' && <ExtractionStep reviewId={detail.id} detail={detail} onSaved={handleSaved} />}
                {currentStepId === 'risk-of-bias' && <RiskOfBiasSection reviewId={detail.id} detail={detail} onSaved={handleSaved} />}
                {currentStepId === 'evidence-grading' && <EvidenceGradingStep reviewId={detail.id} detail={detail} onSaved={handleSaved} />}
                {currentStepId === 'write-slr' && <WriteSlrStep reviewId={detail.id} detail={detail} onSaved={handleSaved} />}
              </div>
              <div className="shrink-0 border-t border-slate-200 bg-slate-50/60 p-4 xl:w-80 xl:border-l xl:border-t-0">
                <WorkspaceContextRail
                  detail={detail}
                  onEditFilters={() => { goToStep('eligibility'); setScrollToFilters(true) }}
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
              primaryTone={currentStepId === 'eligibility' && detail.criteria.length === 0 ? 'secondary' : 'primary'}
              onPrimary={() => (nextStep ? goToStep(nextStep.id) : navigate('/app/systematic-review'))}
            />
          </div>
          )}
        </div>
      </div>
    </SaveTrackerProvider>
  )
}
