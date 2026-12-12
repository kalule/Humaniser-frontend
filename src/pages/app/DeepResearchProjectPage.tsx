import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Check, ChevronDown, ChevronRight, Circle, Download, Loader2, Pause, Play, X } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  evidenceEngineApi, type EvidenceMatrix, type EvidenceMatrixRow, type EvidencePlan, type EvidenceProject,
  type EvidenceProjectSummary, type EvidenceReport, type EvidenceSearchLog, type ReportBlock, type ResearchPlanContent,
} from '../../api/evidenceEngine'
import { apiErrorMessage } from '../../lib/deepResearch'
import {
  DIRECTNESS_HELP, NO_FILTERS, VERIFICATION_LABEL, authorShort, budgetShare, designGroup, filterOptions, filterRows, findingPlace, formatDuration,
  formatRemaining, formatUsd, hasMatrix, hasReport, inReportStages, inlineRuns, isFinished, isWorking, linesOf, pausedForPoints, matrixSummary, planChanged,
  planProblems, publicationTypeLabel, reportFileName, reportHeadings, reportSummary, claimCheckLine, qualityReviewLine, ratingLabel, ratingTone, appraisalBasis, stageProgress, statusLabel, timeline,
  type MatrixFilters, type TimelineStage,
} from '../../lib/evidenceEngineView'
import { Select } from '../../components/ui/Select'
import { cn } from '../../lib/utils'

// Deep Research projects (evidence engine, Milestone 1): topic → plan you approve → search, screening and
// extraction with a live stage timeline → an evidence matrix you review. Shown only when
// VITE_DEEP_RESEARCH_PROJECTS is on; the existing Deep Research page is unchanged.

const POLL_MS = 2000
const secondary = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50'
const primary = 'inline-flex items-center gap-1.5 rounded-lg bg-purple-accent px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-purple-deep disabled:opacity-60'
const field = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13.5px] text-slate-900 placeholder:text-slate-400 focus:border-purple-accent focus:outline-none'
const labelClass = 'mb-1 block text-[12.5px] font-medium text-slate-700'
const REPORT_TYPES = [['InvestigationReport', 'Investigation report'], ['LiteratureReview', 'Literature review'], ['GapReport', 'Research gap report'], ['MethodologyReport', 'Methodology report']]
const LEVELS = ['Undergraduate', 'Honours', 'Masters', 'PhD']
type Tab = 'progress' | 'plan' | 'matrix' | 'log' | 'report'

export default function DeepResearchProjectPage() {
  const { id } = useParams<{ id: string }>()
  return <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">{id ? <ProjectView key={id} id={id} /> : <ProjectsHome />}</div>
}

// ── Start a project, and the list of earlier ones ───────────────────────────────────────────────────

function ProjectsHome() {
  const navigate = useNavigate()
  const [topic, setTopic] = useState('')
  const [reportType, setReportType] = useState('InvestigationReport')
  const [level, setLevel] = useState('Masters')
  const [autoApprove, setAutoApprove] = useState(false)
  const [busy, setBusy] = useState(false)
  const [projects, setProjects] = useState<EvidenceProjectSummary[] | null>(null)

  useEffect(() => {
    let live = true
    evidenceEngineApi.list().then(p => { if (live) setProjects(p) }).catch(() => { if (live) setProjects([]) })
    return () => { live = false }
  }, [])

  const start = async () => {
    setBusy(true)
    try {
      const project = await evidenceEngineApi.create({ topic: topic.trim(), reportType, academicLevel: level, autoApprovePlan: autoApprove })
      navigate(`/app/deep-research/projects/${project.id}`)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'The project could not be started.'))
      setBusy(false)
    }
  }

  return <>
    <h1 className="text-[20px] font-semibold text-slate-900">Deep Research projects</h1>
    <p className="mt-1 max-w-3xl text-[13.5px] text-slate-600">
      Give a topic. You approve a research plan, then the databases are searched, records are screened and evidence is taken from each paper
      into a matrix you review. Every paper is checked against an index, and every piece of evidence is checked against the text it came from.
      After you approve the matrix, the report is written from it and can be downloaded as a Word file.
    </p>
    <p className="mt-1 text-[13px]"><Link to="/app/deep-research?earlier=1" className="text-purple-accent hover:underline">Open reports made with the earlier version</Link></p>

    <div className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
      <label className={labelClass} htmlFor="ee-topic">Topic</label>
      <textarea id="ee-topic" className={cn(field, 'min-h-[84px]')} maxLength={1000} value={topic} onChange={e => setTopic(e.target.value)}
        placeholder="For example: the effect of school leadership on teacher retention in rural secondary schools" />
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="ee-type">Report type</label>
          <Select id="ee-type" value={reportType} onChange={e => setReportType(e.target.value)}>
            {REPORT_TYPES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </Select>
        </div>
        <div>
          <label className={labelClass} htmlFor="ee-level">Academic level</label>
          <Select id="ee-level" value={level} onChange={e => setLevel(e.target.value)}>
            {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
          </Select>
        </div>
      </div>
      <label className="mt-3 flex items-center gap-2 text-[13px] text-slate-700">
        <input type="checkbox" checked={autoApprove} onChange={e => setAutoApprove(e.target.checked)} />
        Start searching without waiting for me to approve the plan
      </label>
      <div className="mt-4 flex items-center gap-3">
        <button type="button" className={primary} disabled={busy || topic.trim().length < 10} onClick={start}>
          {busy && <Loader2 size={14} className="animate-spin" />} Start project
        </button>
        {topic.trim().length > 0 && topic.trim().length < 10 && <span className="text-[12.5px] text-slate-500">Describe the topic in at least 10 characters.</span>}
      </div>
    </div>

    <h2 className="mt-7 text-[15px] font-semibold text-slate-900">Your projects</h2>
    {projects === null ? <p className="mt-2 text-[13px] text-slate-500">Loading…</p>
      : projects.length === 0 ? <p className="mt-2 text-[13px] text-slate-500">No projects yet.</p>
      : <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {projects.map(p => <li key={p.id}>
          <Link to={`/app/deep-research/projects/${p.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-slate-50">
            <span className="min-w-0">
              <span className="block truncate text-[13.5px] font-medium text-slate-900">{p.topic}</span>
              <span className="text-[12.5px] text-slate-500">{new Date(p.createdAt).toLocaleString()}</span>
            </span>
            <StatusPill status={p.status} />
          </Link>
        </li>)}
      </ul>}
  </>
}

function StatusPill({ status }: { status: EvidenceProject['status'] }) {
  const tone = status === 'Failed' || status === 'BudgetExceeded' ? 'bg-red-50 text-red-700'
    : status === 'AwaitingPlanApproval' || status === 'AwaitingMatrixApproval' || status === 'ReportBlocked' ? 'bg-amber-50 text-amber-800'
    : status === 'MatrixApproved' || status === 'ReportReady' ? 'bg-emerald-50 text-emerald-700'
    : status === 'Cancelled' || status === 'Paused' ? 'bg-slate-100 text-slate-700' : 'bg-purple-50 text-purple-700'
  return <span className={cn('shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-medium', tone)}>{statusLabel(status)}</span>
}

// ── One project ─────────────────────────────────────────────────────────────────────────────────────

function ProjectView({ id }: { id: string }) {
  const [project, setProject] = useState<EvidenceProject | null>(null)
  const [missing, setMissing] = useState(false)
  const [tab, setTab] = useState<Tab>('progress')
  const [busy, setBusy] = useState(false)
  const lastStatus = useRef<string | null>(null)

  const load = useCallback(async () => {
    try { setProject(await evidenceEngineApi.get(id)) }
    catch (err) { if ((err as { response?: { status?: number } }).response?.status === 404) setMissing(true) }
  }, [id])

  useEffect(() => { void load() }, [load])
  // Poll while a worker should be running. A failed poll is skipped, not shown: the next one usually succeeds.
  useEffect(() => {
    if (!project || !isWorking(project.status)) return
    const timer = window.setTimeout(() => { void load() }, POLL_MS)
    return () => window.clearTimeout(timer)
  }, [project, load])
  // Open the tab that needs the user when the project starts waiting for them.
  useEffect(() => {
    if (!project || lastStatus.current === project.status) return
    lastStatus.current = project.status
    if (project.status === 'AwaitingPlanApproval') setTab('plan')
    if (project.status === 'AwaitingMatrixApproval') setTab('matrix')
    // After approval the report is written: show the progress while it is, then the report.
    if (project.status === 'Synthesising') setTab('progress')
    if (project.status === 'ReportReady' || project.status === 'ReportBlocked') setTab('report')
  }, [project])

  const act = async (work: () => Promise<EvidenceProject>, failure: string) => {
    setBusy(true)
    try { setProject(await work()) } catch (err) { toast.error(apiErrorMessage(err, failure)) } finally { setBusy(false) }
  }

  if (missing) return <p className="text-[14px] text-slate-700">This project was not found. <Link className="text-purple-accent underline" to="/app/deep-research/projects">Back to projects</Link></p>
  if (!project) return <p className="text-[13px] text-slate-500">Loading…</p>

  const working = isWorking(project.status)
  const tabs: [Tab, string, boolean][] = [
    ['progress', 'Progress', true],
    ['plan', 'Plan', project.stages.some(s => s.stage === 'Plan' && s.status === 'Completed')],
    ['matrix', 'Evidence matrix', hasMatrix(project)],
    ['log', 'Search log', project.stages.some(s => s.stage === 'Retrieval')],
    ...(inReportStages(project) ? [['report', 'Report', hasReport(project)] as [Tab, string, boolean]] : []),
  ]

  return <>
    <Link to="/app/deep-research/projects" className="inline-flex items-center gap-1 text-[12.5px] text-slate-600 hover:text-slate-900"><ArrowLeft size={13} /> All projects</Link>
    <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[18px] font-semibold text-slate-900">{project.topic}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-slate-600">
          <StatusPill status={project.status} />
          {project.activity && working && <span>{project.activity}</span>}
          <span>{formatDuration(project.elapsedSeconds)} so far</span>
          <span>{formatUsd(project.budget.spentCostUsd)} of {formatUsd(project.budget.budgetCostUsd)} budget used</span>
        </p>
      </div>
      <div className="flex gap-2">
        {working && <button type="button" className={secondary} disabled={busy} onClick={() => act(() => evidenceEngineApi.pause(id), 'The project could not be paused.')}><Pause size={13} /> Pause</button>}
        {(project.status === 'Paused' || project.status === 'Failed') && <button type="button" className={primary} disabled={busy} onClick={() => act(() => evidenceEngineApi.resume(id), 'The project could not be resumed.')}><Play size={13} /> {project.status === 'Failed' ? 'Try again' : 'Resume'}</button>}
        {!isFinished(project.status) && <button type="button" className={secondary} disabled={busy} onClick={() => act(() => evidenceEngineApi.cancel(id), 'The project could not be cancelled.')}><X size={13} /> Cancel</button>}
      </div>
    </div>

    {project.status === 'Failed' && project.error && <Banner tone="error">{project.error} What was finished is kept. “Try again” continues from where it stopped.</Banner>}
    {project.status === 'BudgetExceeded' && <Banner tone="error">This project used its whole budget and stopped. What it finished is kept and can still be viewed.</Banner>}
    {project.status === 'Paused' && (pausedForPoints(project)
      ? <Banner tone="error">{project.error} The project is paused where it was. <Link className="underline" to="/pricing">Get more Research Points</Link>, then “Resume” continues from where it stopped.</Banner>
      : <Banner tone="info">Paused. Nothing is running. “Resume” continues from where it stopped.</Banner>)}

    <div className="mt-4 flex gap-1 border-b border-slate-200" role="tablist">
      {tabs.map(([key, text, enabled]) => <button key={key} type="button" role="tab" aria-selected={tab === key} disabled={!enabled}
        onClick={() => setTab(key)}
        className={cn('-mb-px border-b-2 px-3 py-2 text-[13.5px] font-medium disabled:cursor-not-allowed disabled:text-slate-300',
          tab === key ? 'border-purple-accent text-purple-accent' : 'border-transparent text-slate-600 hover:text-slate-900')}>{text}</button>)}
    </div>

    <div className="mt-4">
      {tab === 'progress' && <ProgressTab project={project} />}
      {tab === 'plan' && <PlanTab project={project} onProject={setProject} />}
      {tab === 'matrix' && <MatrixTab project={project} onProject={setProject} />}
      {tab === 'log' && <SearchLogTab project={project} />}
      {tab === 'report' && <ReportTab project={project} />}
    </div>
  </>
}

function Banner({ tone, children }: { tone: 'error' | 'info'; children: React.ReactNode }) {
  return <div className={cn('mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-[13px]',
    tone === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-slate-200 bg-slate-50 text-slate-700')}>
    {tone === 'error' && <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden />}<span>{children}</span>
  </div>
}

// ── Progress: the stage timeline ────────────────────────────────────────────────────────────────────

function StageIcon({ stage }: { stage: TimelineStage }) {
  if (stage.state === 'done') return <Check size={15} className="text-emerald-600" aria-label="Done" />
  if (stage.state === 'running') return <Loader2 size={15} className="animate-spin text-purple-accent" aria-label="Running" />
  if (stage.state === 'failed') return <AlertTriangle size={15} className="text-red-600" aria-label="Failed" />
  if (stage.state === 'stopped') return <Pause size={15} className="text-slate-500" aria-label="Stopped" />
  return <Circle size={15} className="text-slate-300" aria-label="Not started" />
}

function ProgressTab({ project }: { project: EvidenceProject }) {
  const stages = useMemo(() => timeline(project.stages, inReportStages(project)), [project])
  const c = project.counts
  const share = budgetShare(project)
  return <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
    <ol className="rounded-xl border border-slate-200 bg-white">
      {stages.map((s, i) => {
        const progress = stageProgress(s)
        const remaining = formatRemaining(s.remainingSeconds)
        const percent = s.itemsTotal > 0 ? Math.round((s.itemsDone / s.itemsTotal) * 100) : 0
        return <li key={s.key} className={cn('px-4 py-3', i > 0 && 'border-t border-slate-100')}>
          <div className="flex items-center gap-2.5">
            <StageIcon stage={s} />
            <span className={cn('text-[13.5px] font-medium', s.state === 'waiting' ? 'text-slate-400' : 'text-slate-900')}>{i + 1}. {s.label}</span>
            <span className="ml-auto text-[12.5px] text-slate-500">
              {s.state !== 'waiting' && formatDuration(s.elapsedSeconds)}{remaining && ` · ${remaining}`}
            </span>
          </div>
          {s.state !== 'waiting' && (progress || s.cacheHits > 0 || s.attempts > 1) && <p className="ml-[26px] mt-0.5 text-[12.5px] text-slate-600">
            {[progress, s.cacheHits > 0 ? `${s.cacheHits} already held from earlier projects` : null, s.attempts > 1 ? `continued ${s.attempts - 1} time${s.attempts > 2 ? 's' : ''}` : null].filter(Boolean).join(' · ')}
          </p>}
          {s.state === 'running' && s.itemsTotal > 1 && <div className="ml-[26px] mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-purple-accent transition-all" style={{ width: `${percent}%` }} />
          </div>}
          {s.error && <p className="ml-[26px] mt-1 text-[12.5px] text-red-700">{s.error}</p>}
        </li>
      })}
    </ol>

    <aside className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-[13.5px] font-semibold text-slate-900">Records so far</h3>
        <dl className="mt-2 space-y-1 text-[13px]">
          <Count label={c.identifiedByCitationChaining ? 'Found by the searches and citation links' : 'Found by the searches'} value={c.identified} />
          {!!c.identifiedByCitationChaining && <Count label="Of these, through citation links" value={c.identifiedByCitationChaining} />}
          <Count label="After removing duplicates" value={c.afterDeduplication} />
          <Count label="Could not be verified (dropped)" value={c.unresolvable} />
          <Count label="Retracted (dropped)" value={c.retracted} />
          {c.overCap > 0 && <Count label="Over the record limit (not screened)" value={c.overCap} />}
          <Count label="Screened" value={c.screened} />
          <Count label="Kept after screening" value={c.included} />
          <Count label="Read in full" value={c.fullTextObtained} />
          <Count label="Evidence taken from" value={c.extracted} suffix={c.extracted === 1 ? 'paper' : 'papers'} />
        </dl>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-[13.5px] font-semibold text-slate-900">Budget</h3>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={cn('h-full rounded-full', share >= 1 ? 'bg-red-500' : 'bg-purple-accent')} style={{ width: `${Math.round(share * 100)}%` }} /></div>
        <p className="mt-1.5 text-[12.5px] text-slate-600">{formatUsd(project.budget.spentCostUsd)} of {formatUsd(project.budget.budgetCostUsd)} · {project.budget.spentTokens.toLocaleString()} of {project.budget.budgetTokens.toLocaleString()} tokens</p>
      </div>
    </aside>
  </div>
}

function Count({ label, value, suffix }: { label: string; value: number; suffix?: string }) {
  return <div className="flex justify-between gap-3"><dt className="text-slate-600">{label}</dt><dd className="font-medium tabular-nums text-slate-900">{value.toLocaleString()}{suffix ? ` ${suffix}` : ''}</dd></div>
}

// ── Plan: read, edit, approve ───────────────────────────────────────────────────────────────────────

function PlanTab({ project, onProject }: { project: EvidenceProject; onProject: (p: EvidenceProject) => void }) {
  const [plan, setPlan] = useState<EvidencePlan | null>(null)
  const [draft, setDraft] = useState<ResearchPlanContent | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const editable = project.status === 'AwaitingPlanApproval'

  useEffect(() => {
    let live = true
    evidenceEngineApi.plan(project.id).then(p => { if (live) { setPlan(p); setDraft(p.content) } }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [project.id, project.status])

  if (failed) return <p className="text-[13px] text-slate-600">The plan could not be loaded.</p>
  if (!plan || !draft) return <p className="text-[13px] text-slate-500">Loading…</p>

  const problems = editable ? planProblems(draft) : []
  const set = (change: Partial<ResearchPlanContent>) => setDraft({ ...draft, ...change })
  const approve = async () => {
    setBusy(true)
    try { onProject(await evidenceEngineApi.approvePlan(project.id, planChanged(plan.content, draft) ? draft : undefined)) }
    catch (err) { toast.error(apiErrorMessage(err, 'The plan could not be approved.')) }
    finally { setBusy(false) }
  }

  return <div className="space-y-4">
    {editable && <Banner tone="info">Read the plan and change anything that is wrong. The search is built from it, so nothing is searched until you approve.</Banner>}
    {draft.clarifyingQuestions.length > 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
      <h3 className="text-[13.5px] font-semibold text-amber-900">Questions about your topic</h3>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13px] text-amber-900">{draft.clarifyingQuestions.map(q => <li key={q}>{q}</li>)}</ul>
      {editable && <p className="mt-2 text-[12.5px] text-amber-900">Answer them by editing the problem, questions or scope below.</p>}
    </div>}

    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <label className={labelClass} htmlFor="ee-problem">Research problem</label>
      <textarea id="ee-problem" className={cn(field, 'min-h-[96px]')} readOnly={!editable} value={draft.problem} onChange={e => set({ problem: e.target.value })} />
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="ee-questions">Research questions (one per line)</label>
          <textarea id="ee-questions" className={cn(field, 'min-h-[110px]')} readOnly={!editable} defaultValue={draft.questions.join('\n')} onChange={e => set({ questions: linesOf(e.target.value) })} />
        </div>
        <div>
          <label className={labelClass} htmlFor="ee-objectives">Objectives (one per line)</label>
          <textarea id="ee-objectives" className={cn(field, 'min-h-[110px]')} readOnly={!editable} defaultValue={draft.objectives.join('\n')} onChange={e => set({ objectives: linesOf(e.target.value) })} />
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {(['population', 'geography', 'timeframe'] as const).map(key => <div key={key}>
          <label className={labelClass} htmlFor={`ee-${key}`}>{key === 'population' ? 'Population' : key === 'geography' ? 'Place' : 'Timeframe'}</label>
          <input id={`ee-${key}`} className={field} readOnly={!editable} value={draft.scope[key]} onChange={e => set({ scope: { ...draft.scope, [key]: e.target.value } })} />
        </div>)}
      </div>
      <div className="mt-3 max-w-xs">
        <label className={labelClass} htmlFor="ee-approach">Suggested approach</label>
        <Select id="ee-approach" disabled={!editable} value={draft.approachRecommendation} onChange={e => set({ approachRecommendation: e.target.value as ResearchPlanContent['approachRecommendation'] })}>
          <option value="Quantitative">Quantitative</option><option value="Qualitative">Qualitative</option><option value="MixedMethods">Mixed methods</option>
        </Select>
      </div>
    </div>

    <div className="grid gap-4 sm:grid-cols-2">
      <ListCard title={`Discipline: ${draft.discipline}`} heading="Key concepts" items={draft.constructs.map(c => `${c.name}: ${c.definition}`)} />
      <ListCard heading="Variables" items={draft.variables.map(v => `${v.name} (${v.role})`)} empty="None named." />
      <ListCard heading="Theories to look for" items={draft.theories} empty="None named." />
      <ListCard heading="Unclear points" items={draft.ambiguities} empty="None." />
    </div>

    {editable && <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={primary} disabled={busy || problems.length > 0} onClick={approve}>
        {busy && <Loader2 size={14} className="animate-spin" />} {planChanged(plan.content, draft) ? 'Save changes and start the search' : 'Approve and start the search'}
      </button>
      {problems.length > 0 && <span className="text-[12.5px] text-red-700">{problems[0]}</span>}
    </div>}
    {!editable && plan.approvedAt && <p className="text-[12.5px] text-slate-500">Version {plan.version}, approved {new Date(plan.approvedAt).toLocaleString()}{plan.author === 'user' ? ', with your changes' : ''}.</p>}
  </div>
}

function ListCard({ title, heading, items, empty }: { title?: string; heading: string; items: string[]; empty?: string }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-4">
    {title && <p className="mb-2 text-[12.5px] text-slate-600">{title}</p>}
    <h3 className="text-[13.5px] font-semibold text-slate-900">{heading}</h3>
    {items.length === 0 ? <p className="mt-1 text-[13px] text-slate-500">{empty}</p>
      : <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13px] text-slate-700">{items.map(item => <li key={item}>{item}</li>)}</ul>}
  </div>
}

// ── Evidence matrix ─────────────────────────────────────────────────────────────────────────────────

function MatrixTab({ project, onProject }: { project: EvidenceProject; onProject: (p: EvidenceProject) => void }) {
  const [matrix, setMatrix] = useState<EvidenceMatrix | null>(null)
  const [failed, setFailed] = useState(false)
  const [filters, setFilters] = useState<MatrixFilters>(NO_FILTERS)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [doi, setDoi] = useState('')
  const [busy, setBusy] = useState(false)
  const reviewing = project.status === 'AwaitingMatrixApproval'

  useEffect(() => {
    let live = true
    evidenceEngineApi.matrix(project.id).then(m => { if (live) setMatrix(m) }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [project.id, project.status])

  const options = useMemo(() => filterOptions(matrix?.rows ?? []), [matrix])
  const rows = useMemo(() => filterRows(matrix?.rows ?? [], filters), [matrix, filters])
  if (failed) return <p className="text-[13px] text-slate-600">The evidence matrix could not be loaded.</p>
  if (!matrix) return <p className="text-[13px] text-slate-500">Loading…</p>

  const run = async (work: () => Promise<void>, failure: string) => {
    setBusy(true)
    try { await work() } catch (err) { toast.error(apiErrorMessage(err, failure)) } finally { setBusy(false) }
  }
  const toggle = (paperId: string) => setOpen(prev => { const next = new Set(prev); if (next.has(paperId)) next.delete(paperId); else next.add(paperId); return next })
  const filter = (key: keyof MatrixFilters, label: string, values: string[], text: (v: string) => string = v => v) =>
    <Select aria-label={label} wrapperClassName="min-w-[150px]" value={filters[key] as string} onChange={e => setFilters({ ...filters, [key]: e.target.value })}>
      <option value="">{label}: all</option>
      {values.map(v => <option key={v} value={v}>{text(v)}</option>)}
    </Select>

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-[13px] text-slate-700">{matrixSummary(matrix.rows)}</p>
      {reviewing && <button type="button" className={primary} disabled={busy || !matrix.canApprove}
        onClick={() => run(async () => onProject(await evidenceEngineApi.approveMatrix(project.id)), 'The evidence could not be approved.')}>Approve this evidence</button>}
    </div>
    {reviewing && <Banner tone="info">Check the papers. Remove any that do not belong, or add one you know by its DOI. Evidence marked “abstract only” was not checked against the full paper.</Banner>}
    {isWorking(project.status) && <Banner tone="info">The project is still working. This matrix shows what is finished so far.</Banner>}

    <div className="flex flex-wrap items-center gap-2">
      {filter('design', 'Design', options.design)}
      {filter('directness', 'Relevance', options.directness)}
      {filter('verification', 'Checked against', options.verification, v => VERIFICATION_LABEL[v as keyof typeof VERIFICATION_LABEL])}
      {filter('riskOfBias', 'Risk of bias', options.riskOfBias)}
      {filter('venueType', 'Publication type', options.venueType, publicationTypeLabel)}
      <label className="flex items-center gap-1.5 text-[12.5px] text-slate-700">
        <input type="checkbox" checked={filters.showRemoved} onChange={e => setFilters({ ...filters, showRemoved: e.target.checked })} /> Show removed papers
      </label>
    </div>

    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full min-w-[980px] text-left text-[12.5px]">
        <thead className="border-b border-slate-200 bg-slate-50 text-[12px] text-slate-600">
          <tr>{['', 'Paper', 'Relevance', 'Design', 'Sample', 'Key finding', 'Statistic', 'Risk of bias', 'Checked against', ''].map((h, i) => <th key={i} className="px-3 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={10} className="px-3 py-6 text-center text-slate-500">No papers match these filters.</td></tr>}
          {rows.map(row => <Fragment key={row.paperId}>
            <tr className={cn('border-b border-slate-100 align-top', row.excludedByUser && 'opacity-50')}>
              <td className="px-2 py-2.5">
                <button type="button" aria-label={open.has(row.paperId) ? 'Hide evidence' : 'Show evidence'} aria-expanded={open.has(row.paperId)} onClick={() => toggle(row.paperId)} className="rounded p-0.5 text-slate-500 hover:bg-slate-100">
                  {open.has(row.paperId) ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                </button>
              </td>
              <td className="max-w-[300px] px-3 py-2.5"><PaperCell row={row} /></td>
              <td className="px-3 py-2.5"><span title={DIRECTNESS_HELP[row.directness]} className="font-medium text-slate-800">{row.directness}</span></td>
              <td className="max-w-[150px] px-3 py-2.5 text-slate-700">{row.design ?? <Missing />}<span className="block text-[11.5px] text-slate-500">{row.design ? designGroup(row.design) : ''}</span></td>
              <td className="max-w-[140px] px-3 py-2.5 text-slate-700">{row.sample ?? <Missing />}</td>
              <td className="max-w-[240px] px-3 py-2.5 text-slate-700">{row.keyFinding ?? <Missing />}</td>
              <td className="max-w-[130px] px-3 py-2.5 text-slate-700">{row.statistic ?? <Missing />}</td>
              <td className="max-w-[140px] px-3 py-2.5"><RiskOfBiasChip row={row} /></td>
              <td className="px-3 py-2.5"><VerificationChip status={row.verificationStatus} /></td>
              <td className="px-3 py-2.5 text-right">
                {reviewing && <button type="button" className="text-[12.5px] font-medium text-purple-accent hover:underline disabled:opacity-50" disabled={busy}
                  onClick={() => run(async () => setMatrix(await evidenceEngineApi.setExcluded(project.id, row.paperId, !row.excludedByUser)), 'The paper could not be changed.')}>
                  {row.excludedByUser ? 'Put back' : 'Remove'}</button>}
              </td>
            </tr>
            {open.has(row.paperId) && <tr className="border-b border-slate-100 bg-slate-50/60"><td /><td colSpan={9} className="px-3 py-3"><EvidenceList row={row} /></td></tr>}
          </Fragment>)}
        </tbody>
      </table>
    </div>

    {reviewing && <form className="flex flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); void run(async () => { onProject(await evidenceEngineApi.addPaper(project.id, doi.trim())); setDoi('') }, 'The paper could not be added.') }}>
      <label htmlFor="ee-doi" className="text-[13px] text-slate-700">Add a paper by DOI</label>
      <input id="ee-doi" className={cn(field, 'w-72')} value={doi} onChange={e => setDoi(e.target.value)} placeholder="10.xxxx/xxxxx" />
      <button type="submit" className={secondary} disabled={busy || doi.trim().length < 6}>Add</button>
      <span className="text-[12.5px] text-slate-500">It is checked against the index first, then screened and read like the others.</span>
    </form>}
  </div>
}

const Missing = () => <span className="text-slate-400">Not reported</span>

function PaperCell({ row }: { row: EvidenceMatrixRow }) {
  return <>
    <p className="font-medium text-slate-900">{row.title}</p>
    <p className="mt-0.5 text-slate-600">{authorShort(row.authors)}{row.year ? ` (${row.year})` : ''}{row.venue ? ` · ${row.venue}` : ''}</p>
    <p className="mt-1 flex flex-wrap gap-1">
      <Chip>{publicationTypeLabel(row.publicationType)}</Chip>
      {row.isPeerReviewed === true && <Chip>Peer reviewed</Chip>}
      {row.isPeerReviewed === false && <Chip tone="warn">Not peer reviewed</Chip>}
      {row.publishedVersionPreferred && <Chip title={row.originalDoi ? `The search found the earlier version ${row.originalDoi}` : undefined}>Published version used</Chip>}
      {row.addedByUser && <Chip>Added by you</Chip>}
      {row.excludedByUser && <Chip tone="warn">Removed</Chip>}
    </p>
    {row.doi && <a className="mt-1 block break-all text-[12px] text-purple-accent hover:underline" href={`https://doi.org/${row.doi}`} target="_blank" rel="noreferrer">doi.org/{row.doi}</a>}
  </>
}

function Chip({ children, tone, title }: { children: React.ReactNode; tone?: 'warn'; title?: string }) {
  return <span title={title} className={cn('rounded px-1.5 py-0.5 text-[11.5px]', tone === 'warn' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-700')}>{children}</span>
}

function VerificationChip({ status }: { status: EvidenceMatrixRow['verificationStatus'] }) {
  const tone = status === 'FullTextVerified' ? 'bg-emerald-50 text-emerald-700' : status === 'AbstractVerified' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-700'
  const text = status === 'FullTextVerified' ? 'Full text' : status === 'AbstractVerified' ? 'Abstract only' : status === 'MetadataVerified' ? 'Nothing extracted' : 'Not verified'
  return <span title={VERIFICATION_LABEL[status]} className={cn('whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium', tone)}>{text}</span>
}

function RiskOfBiasChip({ row }: { row: EvidenceMatrixRow }) {
  const a = row.appraisal
  if (!a) return <span className="text-[12px] text-slate-400">{row.riskOfBias}</span>
  const tone = ratingTone(a.overall)
  return <span title={a.overallReason} className={cn('inline-block rounded-full px-2 py-0.5 text-[11.5px] font-medium',
    tone === 'good' ? 'bg-emerald-50 text-emerald-700' : tone === 'bad' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800')}>
    {ratingLabel(a.overall)}<span className="block font-normal opacity-80">{a.tool}</span>
  </span>
}

function AppraisalDetail({ row }: { row: EvidenceMatrixRow }) {
  const a = row.appraisal
  if (!a) return null
  return <div className="rounded-lg border border-slate-200 bg-white p-2.5">
    <p className="text-[12.5px]"><span className="font-medium text-slate-900">Risk of bias: {ratingLabel(a.overall)}.</span> <span className="text-slate-700">{a.overallReason}</span></p>
    <p className="mt-0.5 text-[11.5px] text-slate-500">Appraised with {appraisalBasis(a)}.</p>
    <ul className="mt-2 space-y-1.5">{a.domains.map((d, i) => <li key={i} className="text-[12.5px]">
      <span className="font-medium text-slate-800">{d.label}:</span> <span className="text-slate-700">{ratingLabel(d.rating)}</span>
      {d.rationale && <span className="text-slate-600"> — {d.rationale}</span>}
      {d.quote && <blockquote className="mt-0.5 border-l-2 border-purple-200 pl-2.5 text-slate-600">“{d.quote}”</blockquote>}
      {d.note && <span className="block text-[11.5px] text-amber-800">{d.note}</span>}
    </li>)}</ul>
  </div>
}

function EvidenceList({ row }: { row: EvidenceMatrixRow }) {
  return <div className="space-y-2">
    {row.justification && <p className="text-[12.5px] text-slate-600">Why it was kept: {row.justification}</p>}
    {row.limitation && <p className="text-[12.5px] text-slate-600">Limitation reported: {row.limitation}</p>}
    <AppraisalDetail row={row} />
    {row.evidence.length === 0 ? <p className="text-[12.5px] text-slate-500">No evidence was extracted from this paper{row.fullTextHeld ? '' : ' (no open full text, and the abstract was too short or missing)'}.</p>
      : <ul className="space-y-2">{row.evidence.map(e => <li key={e.id} className="rounded-lg border border-slate-200 bg-white p-2.5">
        <p className="text-[12.5px]"><span className="font-medium text-slate-900">{e.fieldType}:</span> <span className="text-slate-800">{e.text}</span></p>
        <blockquote className="mt-1 border-l-2 border-purple-200 pl-2.5 text-[12.5px] text-slate-600">“{e.excerpt}”</blockquote>
        <p className="mt-1 text-[11.5px] text-slate-500">Found in: {e.location} · {VERIFICATION_LABEL[e.verificationStatus]}
          {e.statistics.length > 0 && ` · ${e.statistics.map(s => `${s.type} = ${s.value}${s.p ? `, p ${s.p}` : ''}${s.n ? `, n ${s.n}` : ''}`).join('; ')}`}</p>
      </li>)}</ul>}
    {row.licence && <p className="text-[11.5px] text-slate-500">Full text licence: {row.licence}</p>}
  </div>
}

// ── Search log ──────────────────────────────────────────────────────────────────────────────────────

function SearchLogTab({ project }: { project: EvidenceProject }) {
  const [log, setLog] = useState<EvidenceSearchLog | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    evidenceEngineApi.searchLog(project.id).then(l => { if (live) setLog(l) }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [project.id, project.status])
  if (failed) return <p className="text-[13px] text-slate-600">The search log could not be loaded.</p>
  if (!log) return <p className="text-[13px] text-slate-500">Loading…</p>

  const errors = log.executions.filter(e => e.error).length
  const reasons = Object.entries(log.exclusionReasons).sort((a, b) => b[1] - a[1])
  return <div className="space-y-4">
    {errors > 0 && <Banner tone="error">{errors} of {log.executions.length} searches failed and returned nothing. They are listed below with the error. Papers only those searches would have found are missing.</Banner>}
    {log.strategy && <div className="grid gap-4 sm:grid-cols-2">
      <ListCard heading="Included if" items={log.strategy.inclusionCriteria} />
      <ListCard heading="Excluded if" items={log.strategy.exclusionCriteria} />
    </div>}
    {reasons.length > 0 && <div className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-[13.5px] font-semibold text-slate-900">Why records were excluded at screening</h3>
      <ul className="mt-1 space-y-0.5 text-[13px] text-slate-700">{reasons.map(([reason, n]) => <li key={reason} className="flex justify-between gap-3"><span>{reason}</span><span className="tabular-nums">{n}</span></li>)}</ul>
    </div>}
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full min-w-[760px] text-left text-[12.5px]">
        <thead className="border-b border-slate-200 bg-slate-50 text-[12px] text-slate-600">
          <tr>{['Database', 'Purpose', 'Query', 'Run at', 'Records', 'Time'].map(h => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>{log.executions.map(e => <tr key={e.id} className="border-b border-slate-100 align-top">
          <td className="px-3 py-2 text-slate-800">{e.source}</td>
          <td className="px-3 py-2 text-slate-600">{e.queryFamily}</td>
          <td className="max-w-[360px] px-3 py-2 text-slate-800">{e.queryText}{e.error && <span className="mt-0.5 block text-red-700">Failed: {e.error}</span>}</td>
          <td className="whitespace-nowrap px-3 py-2 text-slate-600">{new Date(e.executedAt).toLocaleString()}</td>
          <td className="px-3 py-2 tabular-nums text-slate-800">{e.error ? '–' : e.returnedCount}</td>
          <td className="whitespace-nowrap px-3 py-2 tabular-nums text-slate-600">{(e.durationMs / 1000).toFixed(1)} s</td>
        </tr>)}</tbody>
      </table>
    </div>
  </div>
}

// ── Report: the finished document, what the checks found, and the Word file ─────────────────────────

function Inline({ text }: { text: string | null | undefined }) {
  return <>{inlineRuns(text).map((run, i) => run.bold ? <strong key={i}>{run.text}</strong> : run.italic ? <em key={i}>{run.text}</em> : <Fragment key={i}>{run.text}</Fragment>)}</>
}

function ReportBlockView({ block, id }: { block: ReportBlock; id?: string }) {
  switch (block.type) {
    case 'title': return <h2 className="mt-1 font-serif text-[26px] font-semibold leading-tight text-slate-900">{block.text}</h2>
    case 'subtitle': return <p className="text-[11.5px] font-semibold uppercase tracking-wide text-slate-500">{block.text}</p>
    case 'heading': return block.level <= 1
      ? <h3 id={id} className="mt-8 scroll-mt-4 text-[18px] font-semibold text-slate-900">{block.text}</h3>
      : <h4 id={id} className="mt-5 scroll-mt-4 text-[15px] font-semibold text-slate-900">{block.text}</h4>
    case 'note': return <p className="mt-2 text-[12.5px] italic text-slate-600"><Inline text={block.text} /></p>
    case 'reference': return <p className="mt-2 pl-6 -indent-6 text-[13.5px] leading-relaxed text-slate-800 break-words"><Inline text={block.text} /></p>
    case 'bullets': return <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] leading-relaxed text-slate-800">{(block.items ?? []).map((item, i) => <li key={i}><Inline text={item} /></li>)}</ul>
    case 'numbered': return <ol className="mt-2 list-decimal space-y-1 pl-5 text-[14px] leading-relaxed text-slate-800">{(block.items ?? []).map((item, i) => <li key={i}><Inline text={item} /></li>)}</ol>
    case 'checklist': return <ul className="mt-2 space-y-1.5 text-[14px] text-slate-800">{(block.items ?? []).map((item, i) => <li key={i} className="flex gap-2"><span aria-hidden className="mt-1 h-3.5 w-3.5 shrink-0 rounded-sm border border-slate-400" /><span><Inline text={item} /></span></li>)}</ul>
    case 'table': return <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full text-left text-[12.5px]">
        <thead className="bg-slate-50 text-slate-700"><tr>{(block.columns ?? []).map((c, i) => <th key={i} scope="col" className="px-3 py-2 font-semibold">{c}</th>)}</tr></thead>
        <tbody>{(block.rows ?? []).map((r, i) => <tr key={i} className="border-t border-slate-100 align-top">{r.map((cell, j) => <td key={j} className="px-3 py-2 text-slate-800"><Inline text={cell} /></td>)}</tr>)}</tbody>
      </table>
    </div>
    case 'pagebreak': return <hr className="my-8 border-slate-200" />
    default: return <p className="mt-2.5 text-[14px] leading-relaxed text-slate-800"><Inline text={block.text} /></p>
  }
}

function ReportTab({ project }: { project: EvidenceProject }) {
  const [report, setReport] = useState<EvidenceReport | null>(null)
  const [failed, setFailed] = useState(false)
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    let live = true
    setFailed(false)
    evidenceEngineApi.report(project.id).then(r => { if (live) setReport(r) }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [project.id, project.status])

  const headings = useMemo(() => report ? reportHeadings(report.document.blocks) : [], [report])

  const download = async () => {
    setDownloading(true)
    try {
      const blob = await evidenceEngineApi.reportDocx(project.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url; link.download = reportFileName(report?.document.title ?? project.topic)
      document.body.appendChild(link); link.click(); link.remove()
      URL.revokeObjectURL(url)
    } catch (err) { toast.error(apiErrorMessage(err, 'The Word file could not be downloaded.')) } finally { setDownloading(false) }
  }

  if (failed) return <Banner tone="error">The report could not be loaded. Reload the page to try again.</Banner>
  if (!report) return <p className="text-[13px] text-slate-500">Loading the report…</p>

  const v = report.validation
  const hard = v?.findings.filter(f => f.severity === 'HardStop') ?? []
  const warnings = v?.findings.filter(f => f.severity !== 'HardStop') ?? []
  const anchors = new Map(headings.map(h => [h.index, h.id]))

  return <div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-[13px] text-slate-700">{v ? reportSummary(report.wordCount, v.citedPublications, v.citedSentenceShare) : `${report.wordCount.toLocaleString('en-GB')} words`}</p>
      <button type="button" className={primary} disabled={downloading} onClick={() => void download()}><Download size={14} /> {downloading ? 'Preparing…' : 'Download Word file'}</button>
    </div>

    {!report.publishable && <Banner tone="error">This is a review copy: {hard.length} check{hard.length === 1 ? '' : 's'} failed and {hard.length === 1 ? 'was' : 'were'} not fixed after two rewrites. Read the flagged passages below before using it.</Banner>}

    {v && <details className="mt-3 rounded-lg border border-slate-200 bg-white" open={!report.publishable}>
      <summary className="cursor-pointer px-3 py-2 text-[13px] font-medium text-slate-800">
        What was checked: {hard.length === 0 ? 'no failed checks' : `${hard.length} failed`}, {warnings.length} note{warnings.length === 1 ? '' : 's'} to read
      </summary>
      <div className="space-y-3 border-t border-slate-100 px-3 py-3 text-[13px] text-slate-700">
        {claimCheckLine(v.claimChecks) && <p>{claimCheckLine(v.claimChecks)}</p>}
        {qualityReviewLine(v.qualityReview) && <div>
          <p>{qualityReviewLine(v.qualityReview)}</p>
          {v.qualityReview && !v.qualityReview.failed && v.qualityReview.areas.length > 0 && <table className="mt-1.5 text-[12.5px]">
            <tbody>{v.qualityReview.areas.map(a => <tr key={a.area} className="align-top">
              <td className="py-0.5 pr-3 text-slate-800">{a.label}</td>
              <td className="whitespace-nowrap py-0.5 pr-3 font-medium text-slate-900">{a.points} / {a.max}</td>
              <td className="py-0.5 text-slate-600">{a.reason}</td>
            </tr>)}</tbody>
          </table>}
        </div>}
        {[...hard, ...warnings].length > 0 && <ul className="space-y-2">
          {[...hard, ...warnings].map((f, i) => <li key={i}>
            <span className={cn('mr-2 rounded px-1.5 py-0.5 text-[11.5px] font-medium', f.severity === 'HardStop' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800')}>{f.severity === 'HardStop' ? 'Failed' : 'Note'}</span>
            <span className="font-medium text-slate-900">{findingPlace(f)}.</span> {f.message}
            {f.quote && <span className="mt-0.5 block text-[12.5px] text-slate-500">“{f.quote}”</span>}
          </li>)}
        </ul>}
        {v.missingInputs.length > 0 && <div>
          <p className="font-medium text-slate-900">Sources or decisions the report still needs</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">{v.missingInputs.map((m, i) => <li key={i}>{m}</li>)}</ul>
        </div>}
        {v.notYetBuilt.length > 0 && <div>
          <p className="font-medium text-slate-900">Not checked in this report</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">{v.notYetBuilt.map((m, i) => <li key={i}>{m}</li>)}</ul>
        </div>}
      </div>
    </details>}

    <div className="mt-5 grid gap-8 lg:grid-cols-[minmax(0,1fr)_220px]">
      <article className="min-w-0 rounded-xl border border-slate-200 bg-white px-5 py-6 sm:px-8">
        {report.document.blocks.map((block, i) => <ReportBlockView key={i} block={block} id={anchors.get(i)} />)}
      </article>
      <nav aria-label="Report contents" className="hidden lg:block">
        <div className="sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">Contents</p>
          <ul className="mt-2 space-y-1.5 text-[13px]">
            {headings.filter(h => h.level <= 1).map(h => <li key={h.id}><a href={`#${h.id}`} className="text-slate-600 hover:text-purple-accent">{h.text}</a></li>)}
          </ul>
        </div>
      </nav>
    </div>
  </div>
}
