import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTopicPrefill } from '../../hooks/useTopicPrefill'
import { BookOpenCheck, Pencil, Plus, Trash2 } from 'lucide-react'
import { literatureReviewApi } from '../../api/literatureReview'
import { researchApi } from '../../api/research'
import { sourcesLabel } from '../../lib/literatureReviewSearch'
import type { DiscoveryStatus } from '../../types/research'
import { ComingSoon } from '../../components/app/ToolGate'
import { DocumentList, type DocumentListEntry } from '../../components/app/DocumentList'
import { useConfirm } from '../../components/ui/ConfirmDialog'
import { Skeleton } from '../../components/ui/Skeleton'
import { Modal } from '../../components/ui/Modal'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { StudioStepRail } from '../../components/literatureReview/StudioStepRail'
import { SaveIndicator, ScopeStep, type ScopeSaveState } from '../../components/literatureReview/ScopeStep'
import { SourcesStep } from '../../components/literatureReview/SourcesStep'
import { ScreenStep } from '../../components/literatureReview/ScreenStep'
import { ThemesStep } from '../../components/literatureReview/ThemesStep'
import { DraftStep } from '../../components/literatureReview/DraftStep'
import { ReviewStep } from '../../components/literatureReview/ReviewStep'
import { NewReviewForm } from '../../components/literatureReview/NewReviewForm'
import { Notice } from '../../components/literatureReview/ui'
import { btn, inputClass } from '../../components/literatureReview/styles'
import { MatrixListPanel } from './LiteratureMatrixPage'
import {
  errorMessage, matchesReviewFilter, reachedStep, REVIEW_TYPE_LABELS, STATUS_LABELS, STEPS, stepIndex, stepNumber,
  type Review, type ReviewFilter, type ReviewOptions, type ReviewSummary,
} from '../../lib/literatureReview'
import { cn, formatShortDate } from '../../lib/utils'

type Load<T> = { state: 'loading' } | { state: 'ready'; value: T } | { state: 'off' } | { state: 'missing' } | { state: 'error'; message: string }

function Frame({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  // min-h-full (not h-full): the white must fill the scroller even when the content is shorter, or the shell's grey shows underneath.
  return <div className="min-h-full bg-white"><div className="px-4 py-6 sm:px-6"><div className={cn('mx-auto', wide ? 'max-w-[1400px]' : 'max-w-5xl')}>{children}</div></div></div>
}

/**
 * Literature Review Studio: `/app/literature-review` lists reviews (and the student's Literature Matrices, which live
 * under the same menu item); `/app/literature-review/:id` is one review's guided workflow.
 */
export default function LiteratureReviewStudioPage() {
  const { id } = useParams<{ id: string }>()
  const [params] = useSearchParams()
  // Links from the retired literature-review page carried a Proposal Studio project id.
  const legacyProject = params.get('projectId')
  if (!id && legacyProject) return <Navigate to={`/app/research-agent/${legacyProject}`} replace />
  return id ? <Workspace key={id} id={id} /> : <ListRoute />
}

function useAvailability(): boolean | null {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  useEffect(() => { literatureReviewApi.availability().then(a => setEnabled(a.enabled)).catch(() => setEnabled(false)) }, [])
  return enabled
}

// ── List ────────────────────────────────────────────────────────────────────────────────────────────────

function ListRoute() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'matrices' ? 'matrices' : 'reviews'
  const enabled = useAvailability()
  if (enabled === null) return <Frame><Skeleton lines={6} tone="light" /></Frame>
  if (!enabled && tab === 'reviews') return <ComingSoon tool="literature-review" />
  return (
    <Frame wide>
      <div role="tablist" aria-label="Literature review" className="mb-5 flex gap-1 border-b border-slate-200">
        {(['reviews', 'matrices'] as const).map(t => (
          <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => setParams(t === 'matrices' ? { tab: 'matrices' } : {})}
            className={cn('-mb-px border-b-2 px-3 py-2 text-[14px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
              tab === t ? 'border-purple-accent text-purple-text' : 'border-transparent text-slate-700 hover:text-slate-900')}>
            {t === 'reviews' ? 'Reviews' : 'Literature matrices'}
          </button>
        ))}
      </div>
      {tab === 'reviews' ? <ReviewList /> : <div className="-mx-4 -my-6 sm:-mx-6"><MatrixListPanel /></div>}
    </Frame>
  )
}

const FILTER_OPTIONS: readonly { value: ReviewFilter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'progress', label: 'In progress' }, { value: 'ready', label: 'Ready' },
]

function ReviewList() {
  const navigate = useNavigate()
  const { confirm, dialog } = useConfirm()
  const [list, setList] = useState<Load<ReviewSummary[]>>({ state: 'loading' })
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<ReviewFilter>('all')
  // A question handed over from the homepage opens the new-review form with it filled in.
  const handoffTopic = useTopicPrefill()
  const [prefill, setPrefill] = useState(handoffTopic)
  const [creating, setCreating] = useState(handoffTopic !== null)
  const [renaming, setRenaming] = useState<ReviewSummary | null>(null)
  const load = useCallback(() => {
    literatureReviewApi.list().then(value => setList({ state: 'ready', value })).catch(e => setList({ state: 'error', message: errorMessage(e, 'Your reviews could not be loaded.') }))
  }, [])
  useEffect(load, [load])

  const open = useCallback((r: ReviewSummary, step?: string) => navigate(`/app/literature-review/${r.id}${step ? `?step=${step}` : ''}`), [navigate])

  const entries: DocumentListEntry[] = useMemo(() => list.state !== 'ready' ? [] : list.value
    .filter(r => matchesReviewFilter(r.status, filter))
    .filter(r => !search.trim() || `${r.title} ${r.question}`.toLowerCase().includes(search.trim().toLowerCase()))
    .map(r => {
      const ready = r.status === 'Ready'
      return {
        id: r.id, icon: <BookOpenCheck size={18} aria-hidden />, iconClassName: 'bg-purple-tint text-purple-text', title: r.title,
        titleTooltip: r.question && r.question !== r.title ? r.question : undefined,
        // One muted tag: the review type. The stage is only ever the status pill.
        badges: [{ label: REVIEW_TYPE_LABELS[r.reviewType] ?? r.reviewType, className: 'border-slate-200 bg-slate-50 text-slate-700' }],
        metaLine: `${r.sourceCount} source${r.sourceCount === 1 ? '' : 's'} · Updated ${formatShortDate(r.updatedAt)}`,
        statusBadge: {
          label: STATUS_LABELS[r.status], className: ready ? 'bg-green-50 text-green-900' : 'bg-purple-tint text-purple-text',
          progressLabel: ready ? undefined : `Step ${stepNumber(r.status)} of ${STEPS.length}`,
        },
        primaryAction: ready ? { label: 'Export', onClick: () => open(r, 'review') } : { label: 'Continue', onClick: () => open(r) },
        onOpen: () => open(r),
        inlineActions: [],
        overflowActions: [
          { key: 'rename', icon: <Pencil size={14} aria-hidden />, label: 'Rename', destructive: false, onClick: () => setRenaming(r) },
          {
            key: 'delete', icon: <Trash2 size={14} aria-hidden />, label: 'Delete', onClick: async () => {
              if (!(await confirm({ title: 'Delete this review?', message: 'Its themes and drafts are deleted. Your saved sources are not touched.', confirmLabel: 'Delete', tone: 'danger' }))) return
              try { await literatureReviewApi.remove(r.id); load() } catch (e) { setList({ state: 'error', message: errorMessage(e, 'The review could not be deleted.') }) }
            },
          },
        ],
      }
    }), [list, search, filter, open, confirm, load])

  if (list.state === 'loading') return <Skeleton lines={6} tone="light" />
  if (list.state === 'error') return <Notice tone="error">{list.message} <button type="button" onClick={load} className={btn.link}>Try again</button></Notice>
  if (list.state !== 'ready') return null

  const reviews = list.value
  const none = reviews.length === 0
  // With no reviews the form is the page; otherwise the list comes first and the form opens on request.
  const formOpen = none || creating
  return (
    <>
      {formOpen ? (
        <NewReviewForm
          initialQuestion={prefill ?? ''}
          existing={reviews}
          onOpenExisting={r => open(r)}
          onCancel={none ? undefined : () => { setCreating(false); setPrefill(null) }}
          onCreated={r => { setCreating(false); navigate(`/app/literature-review/${r.id}`) }}
        />
      ) : (
        <p className="mb-4 max-w-3xl text-[15px] text-slate-800">
          Go from a research question to a checked literature review: find and screen sources, extract the evidence, find themes across studies, then draft with every claim tied to a source.
          For a formal systematic review, use <Link to="/app/systematic-review" className={btn.link}>Systematic Review</Link>.
        </p>
      )}
      {none ? null : (
        <DocumentList
          entries={entries}
          totalCount={reviews.length}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search reviews…"
          filterBar={<SegmentedControl<ReviewFilter> options={FILTER_OPTIONS} value={filter} onChange={setFilter} ariaLabel="Filter reviews by status" className="w-72" />}
          filteredEmpty={filter !== 'all'}
          noMatchTitle="No reviews match"
          noMatchSubtitle="Try another status or clear the search."
          headerRight={creating ? null : <button type="button" onClick={() => setCreating(true)} className={btn.primary}><Plus size={16} aria-hidden /> New literature review</button>}
          emptyIcon={<BookOpenCheck size={22} aria-hidden />}
          emptyTitle="No literature reviews yet"
          emptySubtitle="Start one from a research question."
        />
      )}
      {renaming ? <RenameDialog review={renaming} onClose={() => setRenaming(null)} onSaved={() => { setRenaming(null); load() }} /> : null}
      {dialog}
    </>
  )
}

function RenameDialog({ review, onClose, onSaved }: { review: ReviewSummary; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(review.title)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) { setError('Enter a title.'); return }
    setBusy(true)
    try { await literatureReviewApi.update(review.id, { title: title.trim() }); onSaved() }
    catch (err) { setError(errorMessage(err, 'The review could not be renamed.')); setBusy(false) }
  }
  return (
    <Modal isOpen onClose={onClose} title="Rename review" size="md">
      <form onSubmit={save} className="space-y-3">
        <div>
          <label htmlFor="lr-rename" className="block text-[14px] font-medium text-slate-900">Title</label>
          <input id="lr-rename" autoFocus value={title} maxLength={300} onChange={e => { setTitle(e.target.value); setError(null) }} className={inputClass + ' mt-1'} />
        </div>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={btn.primary}>{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" onClick={onClose} className={btn.secondary}>Cancel</button>
        </div>
      </form>
    </Modal>
  )
}

// ── Workspace ───────────────────────────────────────────────────────────────────────────────────────────

function Workspace({ id }: { id: string }) {
  const [params, setParams] = useSearchParams()
  const enabled = useAvailability()
  const [review, setReview] = useState<Load<Review>>({ state: 'loading' })
  const [options, setOptions] = useState<ReviewOptions | null>(null)
  const [saveState, setSaveState] = useState<ScopeSaveState | null>(null)
  const [renaming, setRenaming] = useState(false)
  // The database search's state, so the header and the stepper show the papers found rather than only the sources already in the review.
  const [searchStatus, setSearchStatus] = useState<DiscoveryStatus | null>(null)
  const navigate = useNavigate()
  const onScopeSaved = useCallback((v: Review) => setReview({ state: 'ready', value: v }), [])

  const load = useCallback(() => {
    literatureReviewApi.get(id).then(value => setReview({ state: 'ready', value }))
      .catch(e => setReview((e as { response?: { status?: number } })?.response?.status === 404 || /not found/i.test((e as { message?: string })?.message ?? '')
        ? { state: 'missing' } : { state: 'error', message: errorMessage(e, 'The review could not be loaded.') }))
  }, [id])
  useEffect(() => { if (enabled) { load(); literatureReviewApi.options().then(setOptions).catch(() => setOptions(null)) } }, [enabled, load])
  const projectId = review.state === 'ready' ? review.value.researchProjectId : null
  useEffect(() => { if (enabled && projectId) researchApi.getDiscoveryStatus(projectId).then(setSearchStatus).catch(() => {}) }, [enabled, projectId])

  if (enabled === false) return <ComingSoon tool="literature-review" />
  if (enabled === null || review.state === 'loading') return <Frame><Skeleton lines={8} tone="light" /></Frame>
  if (review.state === 'missing') {
    return <Frame><Notice tone="info" role="alert">This review does not exist, or it was deleted. <Link to="/app/literature-review" className={btn.link}>See your reviews</Link></Notice></Frame>
  }
  if (review.state !== 'ready') return <Frame><Notice tone="error">{review.state === 'error' ? review.message : 'Something went wrong.'} <button type="button" onClick={load} className={btn.link}>Try again</button></Notice></Frame>

  const r = review.value
  const reached = Math.max(reachedStep(r.status), r.currentStep)
  const current = params.get('step') ? stepIndex(params.get('step')) : Math.min(reached, STEPS.length - 1)
  const go = (i: number) => {
    setParams({ step: STEPS[i].id })
    if (i > r.currentStep) void literatureReviewApi.update(r.id, { currentStep: i }).then(value => setReview({ state: 'ready', value })).catch(() => {})
    window.scrollTo?.(0, 0)
  }
  const next = () => go(Math.min(current + 1, STEPS.length - 1))
  const sourcesText = sourcesLabel(r.sourceCount, searchStatus)
  const steps = STEPS.map(s => ({ ...s, count: s.id === 'sources' ? sourcesText : undefined }))

  return (
    <Frame wide>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] text-slate-700"><Link to="/app/literature-review" className="hover:underline">Literature reviews</Link></p>
          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-[22px] font-semibold text-slate-900 [overflow-wrap:anywhere]">{r.title}</h1>
            <button type="button" onClick={() => setRenaming(true)} className={cn(btn.link, 'inline-flex items-center gap-1 text-[13px] no-underline hover:underline')}>
              <Pencil size={13} aria-hidden /> Rename<span className="sr-only"> review</span>
            </button>
          </div>
          {/* The type is a muted tag; the step name lives only in the stepper. */}
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-slate-700">
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-800">{REVIEW_TYPE_LABELS[r.reviewType] ?? r.reviewType}</span>
            <span>{sourcesText}</span>
          </p>
        </div>
        {STEPS[current].id === 'scope' && saveState ? <SaveIndicator state={saveState} /> : null}
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <StudioStepRail steps={steps} current={current} reached={reached} onSelect={go} label="Literature review steps" />
        <main className="min-w-0">
          {STEPS[current].id === 'scope' && options ? <ScopeStep review={r} options={options} onSaved={onScopeSaved} onNext={next} onBack={() => navigate('/app/literature-review')} onSaveState={setSaveState} /> : null}
          {STEPS[current].id === 'sources' ? <SourcesStep review={r} onChanged={load} onNext={next} onBack={() => go(Math.max(current - 1, 0))} onEditScope={() => go(0)} onSearchStatus={setSearchStatus} /> : null}
          {STEPS[current].id === 'screen' ? <ScreenStep review={r} onChanged={load} onNext={next} onBack={() => go(Math.max(current - 1, 0))} /> : null}
          {STEPS[current].id === 'themes' ? <ThemesStep review={r} onChanged={load} onNext={next} onBack={() => go(Math.max(current - 1, 0))} /> : null}
          {STEPS[current].id === 'draft' ? <DraftStep review={r} onChanged={load} onNext={next} onBack={() => go(Math.max(current - 1, 0))} onAddEvidence={() => go(stepIndex('themes'))} /> : null}
          {STEPS[current].id === 'review' ? <ReviewStep review={r} onChanged={load} /> : null}
        </main>
      </div>
      {renaming ? <RenameDialog review={r} onClose={() => setRenaming(false)} onSaved={() => { setRenaming(false); load() }} /> : null}
    </Frame>
  )
}
