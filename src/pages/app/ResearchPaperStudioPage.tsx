import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTopicPrefill } from '../../hooks/useTopicPrefill'
import { FileText, Pencil, Plus, Trash2, X } from 'lucide-react'
import { researchPaperApi } from '../../api/researchPaper'
import { ComingSoon } from '../../components/app/ToolGate'
import { DocumentList, type DocumentListEntry } from '../../components/app/DocumentList'
import { useConfirm } from '../../components/ui/ConfirmDialog'
import { Skeleton } from '../../components/ui/Skeleton'
import { StudioStepRail } from '../../components/literatureReview/StudioStepRail'
import { Chip, Notice } from '../../components/literatureReview/ui'
import { btn, inputClass } from '../../components/literatureReview/styles'
import { QuestionStage } from '../../components/researchPaper/QuestionStage'
import { EvidenceStage } from '../../components/researchPaper/EvidenceStage'
import { ScreeningStage } from '../../components/researchPaper/ScreeningStage'
import { SynthesisStage } from '../../components/researchPaper/SynthesisStage'
import { WritingStage } from '../../components/researchPaper/WritingStage'
import { CheckStage } from '../../components/researchPaper/CheckStage'
import { ExportStage } from '../../components/researchPaper/ExportStage'
import {
  CITATION_STYLE_LABELS, errorMessage, reachedStage, stageIndex, STAGES, STATUS_LABELS,
  type Paper, type PaperOptions, type PaperSummary,
} from '../../lib/researchPaper'
import { cn, formatShortDate } from '../../lib/utils'
import { useAuthStore } from '../../store/authStore'

type Load<T> = { state: 'loading' } | { state: 'ready'; value: T } | { state: 'missing' } | { state: 'error'; message: string }

function Frame({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  // min-h-full (not h-full + its own scroller): the white must fill the shell's scroller at any content height, or the shell's grey shows underneath.
  return <div className="min-h-full bg-white"><div className="px-4 py-6 sm:px-6"><div className={cn('mx-auto', wide ? 'max-w-[1400px]' : 'max-w-5xl')}>{children}</div></div></div>
}

/**
 * Research Paper Studio, reached only from its side-menu item (user decision 2026-11-18): `/app/research-paper` lists
 * papers and starts one; `/app/research-paper/:id` is one paper's workspace, from question to export.
 */
export default function ResearchPaperStudioPage() {
  const { id } = useParams<{ id: string }>()
  return id ? <Workspace key={id} id={id} /> : <ListRoute />
}

function useAvailability(): boolean | null {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  useEffect(() => { researchPaperApi.availability().then(a => setEnabled(a.enabled)).catch(() => setEnabled(false)) }, [])
  return enabled
}

// ── My papers ───────────────────────────────────────────────────────────────────────────────────────────

function ListRoute() {
  const enabled = useAvailability()
  if (enabled === null) return <Frame><Skeleton lines={6} tone="light" /></Frame>
  if (!enabled) return <ComingSoon tool="research-paper" />
  return <Frame wide><PaperList /></Frame>
}

function PaperList() {
  const navigate = useNavigate()
  const { confirm, dialog } = useConfirm()
  const [list, setList] = useState<Load<PaperSummary[]>>({ state: 'loading' })
  const [options, setOptions] = useState<PaperOptions | null>(null)
  const [search, setSearch] = useState('')
  // A topic handed over from the homepage opens the new-paper form with it filled in.
  const handoffTopic = useTopicPrefill()
  const [prefill, setPrefill] = useState(handoffTopic)
  const [creating, setCreating] = useState(handoffTopic !== null)
  const load = useCallback(() => {
    researchPaperApi.list().then(value => setList({ state: 'ready', value })).catch(e => setList({ state: 'error', message: errorMessage(e, 'Your papers could not be loaded.') }))
  }, [])
  useEffect(() => { load(); researchPaperApi.options().then(setOptions).catch(() => setOptions(null)) }, [load])

  const typeLabel = useCallback((t: string) => options?.paperTypes.find(p => p.type === t)?.label ?? t, [options])
  const entries: DocumentListEntry[] = useMemo(() => list.state !== 'ready' ? [] : list.value
    .filter(p => !search.trim() || p.title.toLowerCase().includes(search.trim().toLowerCase()))
    .map(p => ({
      id: p.id, icon: <FileText size={18} aria-hidden />, iconClassName: 'bg-purple-tint text-purple-text', title: p.title,
      metaLine: `${typeLabel(p.paperType)} · ${
        p.sourceCount > 0
          ? `${p.sourceCount} source${p.sourceCount === 1 ? '' : 's'}`
          : (p.candidateCount ?? 0) > 0
            ? `${p.candidateCount} found (screening)`
            : 'No sources yet'
      } · Updated ${formatShortDate(p.updatedAt)}`,
      statusBadge: { label: STATUS_LABELS[p.status], className: p.status === 'Ready' ? 'bg-green-50 text-green-800' : 'bg-purple-tint text-purple-text', progressPct: p.progressPercent },
      onOpen: () => navigate(`/app/research-paper/${p.id}`),
      inlineActions: [],
      overflowActions: [{
        key: 'delete', icon: <Trash2 size={14} aria-hidden />, label: 'Delete', onClick: async () => {
          if (!(await confirm({ title: 'Delete this paper?', message: 'Its sections, checks and screening decisions are deleted. Your saved sources are not touched.', confirmLabel: 'Delete', tone: 'danger' }))) return
          try { await researchPaperApi.remove(p.id); load() } catch (e) { setList({ state: 'error', message: errorMessage(e, 'The paper could not be deleted.') }) }
        },
      }],
    })), [list, search, navigate, confirm, load, typeLabel])

  if (list.state === 'loading') return <Skeleton lines={6} tone="light" />
  if (list.state === 'error') return <Notice tone="error">{list.message} <button type="button" onClick={load} className={btn.link}>Try again</button></Notice>
  return (
    <>
      <h1 className="mb-1 text-[22px] font-semibold text-slate-900">Research papers</h1>
      <p className="mb-4 max-w-3xl text-[15px] text-slate-800">
        Go from a topic to an evidence-grounded paper: approve your research question, find and screen sources, compare the evidence, then draft
        and check a paper in which every claim is tied to a source. Results are written only from results you supply.
      </p>
      {creating && options ? <NewPaperForm options={options} initialTopic={prefill ?? ''} onCancel={() => { setCreating(false); setPrefill(null) }} onCreated={p => navigate(`/app/research-paper/${p.id}`)} /> : null}
      <DocumentList
        entries={entries}
        totalCount={list.state === 'ready' ? list.value.length : 0}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search papers…"
        headerRight={creating ? null : <button type="button" onClick={() => setCreating(true)} disabled={!options} className={btn.primary}><Plus size={16} aria-hidden /> New paper</button>}
        emptyIcon={<FileText size={22} aria-hidden />}
        emptyTitle="No papers yet"
        emptySubtitle="Start one from a topic."
      />
      {dialog}
    </>
  )
}

function NewPaperForm({ options, onCreated, onCancel, initialTopic = '' }: { options: PaperOptions; onCreated: (p: Paper) => void; onCancel: () => void; initialTopic?: string }) {
  const [topic, setTopic] = useState(initialTopic)
  const [paperType, setPaperType] = useState(options.paperTypes[0]?.type ?? 'LiteratureReview')
  const [level, setLevel] = useState('Masters')
  const [citationStyle, setCitationStyle] = useState(options.citationStyles[0] ?? 'apa7')
  const [studentMode, setStudentMode] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const type = options.paperTypes.find(t => t.type === paperType)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { onCreated(await researchPaperApi.create({ topic, paperType, academicLevel: level, citationStyle, studentMode })) }
    catch (err) { setError(errorMessage(err, 'The paper could not be created.')) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="mb-5 space-y-3 rounded-xl border border-slate-200 p-4" noValidate aria-label="New paper">
      <div>
        <label htmlFor="rp-topic" className="block text-[14px] font-medium text-slate-900">Topic</label>
        <textarea id="rp-topic" rows={2} value={topic} maxLength={1000} onChange={e => setTopic(e.target.value)} autoFocus aria-describedby="rp-topic-hint"
          placeholder="For example: sleep and academic performance in secondary school students" className={inputClass + ' mt-1'} />
        <p id="rp-topic-hint" className="mt-1 text-[13px] text-slate-700">At least 10 characters{topic.trim().length > 0 && topic.trim().length < 10 ? ` (${10 - topic.trim().length} more)` : ''}. A sentence naming the subject and the group or setting works best.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="rp-type" className="block text-[14px] font-medium text-slate-900">Type of paper</label>
          <select id="rp-type" value={paperType} aria-describedby={type ? 'rp-type-desc' : undefined} onChange={e => setPaperType(e.target.value as typeof paperType)} className={inputClass + ' mt-1'}>
            {options.paperTypes.map(t => <option key={t.type} value={t.type}>{t.label}</option>)}
          </select>
          {type ? <p id="rp-type-desc" className="mt-1 text-[13px] text-slate-700">{type.description}</p> : null}
        </div>
        <div>
          <label htmlFor="rp-level" className="block text-[14px] font-medium text-slate-900">Academic level</label>
          <select id="rp-level" value={level} onChange={e => setLevel(e.target.value)} className={inputClass + ' mt-1'}>
            {options.academicLevels.map(l => <option key={l} value={l}>{l}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="rp-style" className="block text-[14px] font-medium text-slate-900">Citation style</label>
          <select id="rp-style" value={citationStyle} onChange={e => setCitationStyle(e.target.value)} className={inputClass + ' mt-1'}>
            {options.citationStyles.map(s => <option key={s} value={s}>{CITATION_STYLE_LABELS[s] ?? s.toUpperCase()}</option>)}
          </select>
        </div>
      </div>
      {type?.usesSystematicReviewModule ? (
        <Notice tone="info">A systematic review is written in the <Link to="/app/systematic-review" className={btn.link}>Systematic Review</Link> workspace, which keeps its screening ledger and PRISMA counts.</Notice>
      ) : null}
      <label className="flex items-start gap-2 text-[14px] text-slate-900">
        <input type="checkbox" checked={studentMode} onChange={e => setStudentMode(e.target.checked)} className="mt-1" />
        <span>Student mode: show guidance at each stage and a reminder that you are responsible for the work and for your institution's AI-use policy.</span>
      </label>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || topic.trim().length < 10} className={btn.primary}>{busy ? 'Creating…' : 'Create paper'}</button>
        <button type="button" onClick={onCancel} className={btn.secondary}>Cancel</button>
      </div>
    </form>
  )
}

// ── One paper ───────────────────────────────────────────────────────────────────────────────────────────

const policyKey = (userId?: string) => `rp-policy-reminder-dismissed:${userId ?? 'anon'}`

/** The paper's title, cut gracefully (full text in a tooltip) with a Rename action. */
function TitleRow({ paper, onChanged }: { paper: Paper; onChanged: (p?: Paper) => void }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(paper.title)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const next = text.trim()
    if (!next || next === paper.title) { setEditing(false); setError(null); return }
    setBusy(true); setError(null)
    try { onChanged(await researchPaperApi.update(paper.id, { title: next, revision: paper.revision })); setEditing(false) }
    catch (e) { setError(errorMessage(e, 'The title could not be saved.')) } finally { setBusy(false) }
  }
  if (editing) {
    return (
      <div className="mt-1">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="rp-title" className="sr-only">Paper title</label>
          <input id="rp-title" autoFocus value={text} maxLength={300} onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') void save(); if (e.key === 'Escape') { setText(paper.title); setEditing(false) } }} className={cn(inputClass, 'min-w-0 flex-1 text-[18px] font-semibold')} />
          <button type="button" onClick={() => void save()} disabled={busy} className={btn.small}>Save title</button>
          <button type="button" onClick={() => { setText(paper.title); setEditing(false); setError(null) }} className={btn.small}>Cancel</button>
        </div>
        {error ? <p role="alert" className="mt-1 text-[13px] font-medium text-red-800">{error}</p> : null}
      </div>
    )
  }
  return (
    <div className="mt-0.5 flex items-start gap-2">
      <h1 title={paper.title} className="min-w-0 flex-1 truncate text-[22px] font-semibold text-slate-900">{paper.title}</h1>
      <button type="button" onClick={() => { setText(paper.title); setEditing(true) }} className={cn(btn.small, 'shrink-0')}><Pencil size={13} aria-hidden /> Rename<span className="sr-only"> paper</span></button>
    </div>
  )
}

function Workspace({ id }: { id: string }) {
  const [params, setParams] = useSearchParams()
  const enabled = useAvailability()
  const [paper, setPaper] = useState<Load<Paper>>({ state: 'loading' })
  const userId = useAuthStore(s => s.user?.id)
  const [policyDismissed, setPolicyDismissed] = useState(() => { try { return window.localStorage.getItem(policyKey(userId)) === '1' } catch { return false } })
  const dismissPolicy = () => { setPolicyDismissed(true); try { window.localStorage.setItem(policyKey(userId), '1') } catch { /* it just shows again next visit */ } }

  const load = useCallback(() => {
    researchPaperApi.get(id).then(value => setPaper({ state: 'ready', value }))
      .catch(e => setPaper((e as { response?: { status?: number } })?.response?.status === 404 || /not found/i.test((e as { message?: string })?.message ?? '')
        ? { state: 'missing' } : { state: 'error', message: errorMessage(e, 'The paper could not be loaded.') }))
  }, [id])
  useEffect(() => { if (enabled) load() }, [enabled, load])

  if (enabled === false) return <ComingSoon tool="research-paper" />
  if (enabled === null || paper.state === 'loading') return <Frame><Skeleton lines={8} tone="light" /></Frame>
  if (paper.state === 'missing') return <Frame><Notice tone="info" role="alert">This paper does not exist, or it was deleted. <Link to="/app/research-paper" className={btn.link}>See your papers</Link></Notice></Frame>
  if (paper.state !== 'ready') return <Frame><Notice tone="error">{paper.state === 'error' ? paper.message : 'Something went wrong.'} <button type="button" onClick={load} className={btn.link}>Try again</button></Notice></Frame>

  const p = paper.value
  const reached = reachedStage(p.status)
  const current = params.get('stage') ? stageIndex(params.get('stage')) : reached
  const go = (i: number, section?: string) => { setParams(section ? { stage: STAGES[i].id, section } : { stage: STAGES[i].id }); window.scrollTo?.(0, 0); document.getElementById('main-content')?.scrollTo?.(0, 0) }
  const onChanged = (next?: Paper) => (next ? setPaper({ state: 'ready', value: next }) : load())
  const steps = STAGES.map(s => ({ ...s, count: s.id === 'evidence' && p.sourceCount > 0 ? `${p.sourceCount} source${p.sourceCount === 1 ? '' : 's'}` : undefined }))
  const stage = STAGES[current].id

  return (
    <Frame wide>
      <header className="mb-4">
        <nav aria-label="Breadcrumb" className="text-[13px] text-slate-600"><Link to="/app/research-paper" className="hover:underline">Research papers</Link> / {STAGES[current].label}</nav>
        <TitleRow paper={p} onChanged={onChanged} />
        <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-slate-700">
          <span className="font-medium text-slate-900">Step {current + 1} of {STAGES.length}</span>
          <Chip className="border-slate-300 bg-slate-50 text-slate-900">{p.sourceCount} approved source{p.sourceCount === 1 ? '' : 's'}</Chip>
          {current > reached ? <span>{STATUS_LABELS[p.status]}</span> : null}
        </p>
      </header>
      {p.studentMode && (!policyDismissed || stage === 'writing' || stage === 'export') ? (
        <div className="mb-4 flex items-start gap-3 rounded-lg border border-slate-300 bg-slate-50 p-3 text-[13px] text-slate-900">
          <p className="min-w-0 flex-1">You are responsible for this paper and for following your institution's AI policy. The studio drafts only from sources you approve; read and check what it writes.</p>
          {stage !== 'writing' && stage !== 'export' ? <button type="button" aria-label="Dismiss this reminder" onClick={dismissPolicy} className="rounded p-0.5 text-slate-700 outline-none hover:bg-slate-200 focus-visible:ring-2 focus-visible:ring-purple-accent/40"><X size={16} aria-hidden /></button> : null}
        </div>
      ) : null}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <StudioStepRail steps={steps} current={current} reached={reached} onSelect={go} label="Research paper stages" />
        <main className="min-w-0">
          {stage === 'question' ? <QuestionStage paper={p} onChanged={onChanged} onNext={() => go(1)} /> : null}
          {stage === 'evidence' ? <EvidenceStage paper={p} onChanged={onChanged} onNext={() => go(2)} /> : null}
          {stage === 'screening' ? <ScreeningStage paper={p} onChanged={onChanged} onNext={() => go(3)} /> : null}
          {stage === 'synthesis' ? <SynthesisStage paper={p} onNext={() => go(4)} /> : null}
          {stage === 'writing' ? <WritingStage paper={p} onChanged={onChanged} onNext={() => go(5)} focusSection={params.get('section')} /> : null}
          {stage === 'check' ? <CheckStage paper={p} onChanged={onChanged} onOpenSection={code => go(4, code)} onNext={() => go(6)} /> : null}
          {stage === 'export' ? <ExportStage paper={p} /> : null}
        </main>
      </div>
    </Frame>
  )
}
