import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, Lightbulb, Loader2, Minus, Plus, Trash2, X } from 'lucide-react'
import { researchPaperApi, type PaperInput } from '../../api/researchPaper'
import { Chip, Notice, Panel } from '../literatureReview/ui'
import { StepFooter } from '../literatureReview/StepFooter'
import { saveStatusText, type SaveStatus } from '../literatureReview/ScopeStep'
import { btn, inputClass } from '../literatureReview/styles'
import { errorMessage, type Paper, type TopicSuggestion } from '../../lib/researchPaper'
import { checkQuestion, MIN_SOURCES_MAX, MIN_SOURCES_MIN, sameList, sameText } from '../../lib/questionCheck'
import { cn, formatShortDate } from '../../lib/utils'

/**
 * Stage 1: the topic becomes research questions and a scope (plus optional detail). Changes save by themselves; the one
 * purple button in the sticky footer approves the question (gate 1), which is what lets the search start. After approval
 * the fields lock until the student chooses "Revise question"; changing the questions or scope then withdraws the approval.
 * Suggestions arrive inline under the field they would change, only when they differ, and never overwrite anything.
 */

type Key = 'problem' | 'questions' | 'objectives' | 'scope' | 'approach'
type ListKey = 'questions' | 'objectives'
interface Form { topic: string; problemStatement: string; questions: string[]; objectives: string[]; scope: string; approach: string; minSources: string }

const DEBOUNCE_MS = 1200
const MORE_KEY = 'rp-question-more-open'
const LABELS = { questions: 'research question', objectives: 'objective' } as const

const formOf = (p: Paper): Form => ({
  topic: p.topic, problemStatement: p.problemStatement ?? '', questions: p.researchQuestions.length ? p.researchQuestions : [''],
  objectives: p.objectives.length ? p.objectives : [''], scope: p.scope ?? '', approach: p.recommendedApproach ?? '', minSources: String(p.minSourceTarget),
})
const payloadOf = (f: Form): PaperInput => ({
  topic: f.topic, problemStatement: f.problemStatement, researchQuestions: f.questions.map(q => q.trim()).filter(Boolean),
  objectives: f.objectives.map(o => o.trim()).filter(Boolean), scope: f.scope, recommendedApproach: f.approach, minSourceTarget: Number(f.minSources),
})
const minSourcesError = (v: string) => {
  const n = Number(v)
  return v.trim() !== '' && Number.isInteger(n) && n >= MIN_SOURCES_MIN && n <= MIN_SOURCES_MAX ? null : `Enter a whole number from ${MIN_SOURCES_MIN} to ${MIN_SOURCES_MAX}.`
}
function readOpen(): boolean { try { return window.localStorage.getItem(MORE_KEY) === '1' } catch { return false } }
function writeOpen(v: boolean) { try { window.localStorage.setItem(MORE_KEY, v ? '1' : '0') } catch { /* private mode: the section just starts closed next time */ } }

/** A text area that grows with its text, so a long question is never cut off. */
function AutoText({ value, onChange, readOnly, minRows = 2, className, ...rest }: {
  value: string; onChange: (v: string) => void; readOnly?: boolean; minRows?: number; className?: string
} & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'readOnly' | 'className'>) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    if (el.scrollHeight > 0) el.style.height = `${el.scrollHeight}px`
  }, [value])
  return <textarea ref={ref} rows={minRows} value={value} readOnly={readOnly} onChange={e => onChange(e.target.value)}
    className={cn(inputClass, 'resize-none overflow-hidden', readOnly && 'bg-slate-50 text-slate-800', className)} {...rest} />
}

function Alternative({ id, label, children, onUse, onDismiss }: { id: string; label: string; children: React.ReactNode; onUse: () => void; onDismiss: () => void }) {
  return (
    <div id={id} data-suggestion tabIndex={-1} className="mt-2 rounded-lg border border-purple-accent/30 bg-purple-tint/40 p-3 text-[13px] text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
      <p className="font-medium">Suggested alternative</p>
      <div className="mt-1">{children}</div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={onUse} aria-label={`Use suggested ${label}`} className={btn.small}>Use</button>
        <button type="button" onClick={onDismiss} aria-label={`Dismiss suggested ${label}`} className={btn.small}>Dismiss</button>
      </div>
    </div>
  )
}

function Label({ htmlFor, children, tagged }: { htmlFor?: string; children: React.ReactNode; tagged?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {htmlFor ? <label htmlFor={htmlFor} className="text-[14px] font-medium text-slate-900">{children}</label> : <span className="text-[14px] font-medium text-slate-900">{children}</span>}
      {tagged ? <Chip className="border-purple-accent/40 bg-white text-purple-deep">Suggested</Chip> : null}
    </div>
  )
}

export function QuestionStage({ paper, onChanged, onNext }: { paper: Paper; onChanged: (p?: Paper) => void; onNext: () => void }) {
  const [form, setForm] = useState<Form>(() => formOf(paper))
  const [suggestion, setSuggestion] = useState<TopicSuggestion | null>(null)
  const [dismissed, setDismissed] = useState<ReadonlySet<Key>>(new Set())
  const [tagged, setTagged] = useState<ReadonlySet<Key>>(new Set())
  const [busy, setBusy] = useState<'suggest' | 'approve' | null>(null)
  const [suggestMsg, setSuggestMsg] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [justSaved, setJustSaved] = useState(false)
  const [revising, setRevising] = useState(false)
  const [moreOpen, setMoreOpen] = useState(readOpen)
  const [removed, setRemoved] = useState<{ key: ListKey; index: number; value: string } | null>(null)
  const root = useRef<HTMLDivElement>(null)

  const payload = useMemo(() => payloadOf(form), [form])
  const key = JSON.stringify(payload)
  const minError = minSourcesError(form.minSources)
  const invalid = !form.topic.trim() || !!minError
  const latest = useRef({ key, payload, invalid })
  latest.current = { key, payload, invalid }
  const savedKey = useRef(JSON.stringify(payloadOf(formOf(paper))))
  const revRef = useRef(paper.revision)
  if (paper.revision > revRef.current) revRef.current = paper.revision
  const paperRef = useRef(paper)
  paperRef.current = paper
  const onChangedRef = useRef(onChanged)
  onChangedRef.current = onChanged
  const inflight = useRef<Promise<unknown> | null>(null)

  const locked = paper.questionApproved && !revising
  const hasQuestion = form.questions.some(q => q.trim())

  const persist = useCallback(async (): Promise<Paper | null> => {
    if (inflight.current) { try { await inflight.current } catch { /* its own caller reports it */ } }
    const c = latest.current
    if (c.key === savedKey.current) return paperRef.current
    if (c.invalid) return null
    setStatus('saving')
    const request = researchPaperApi.update(paperRef.current.id, { revision: revRef.current, ...c.payload })
    inflight.current = request
    try {
      const next = await request
      savedKey.current = c.key
      revRef.current = next.revision
      onChangedRef.current(next)
      setStatus(latest.current.key === c.key ? 'saved' : 'dirty')
      setJustSaved(true); setError(null)
      return next
    } catch (e) {
      setStatus('error'); setError(errorMessage(e, 'The changes could not be saved.'))
      return null
    } finally { inflight.current = null }
  }, [])

  // Debounced autosave: one save after the student stops changing things.
  useEffect(() => {
    if (key === savedKey.current) return
    if (invalid) { setStatus('invalid'); return }
    setStatus('dirty')
    const t = setTimeout(() => { void persist() }, DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [key, invalid, persist])

  // Leaving the step saves what is pending; a reload or tab close with unsaved changes asks first.
  useEffect(() => () => {
    const c = latest.current
    if (!c.invalid && c.key !== savedKey.current) void persist()
  }, [persist])
  const unsaved = (status !== 'saved' && key !== savedKey.current) || status === 'saving' || status === 'error'
  useEffect(() => {
    if (!unsaved) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [unsaved])
  useEffect(() => { if (justSaved) { const t = setTimeout(() => setJustSaved(false), 60_000); return () => clearTimeout(t) } }, [justSaved, status])

  const edit = (patch: Partial<Form>, tag?: Key) => {
    setForm(f => ({ ...f, ...patch }))
    if (tag) setTagged(t => { if (!t.has(tag)) return t; const n = new Set(t); n.delete(tag); return n })
  }
  const editList = (list: ListKey, next: string[]) => edit({ [list]: next } as Partial<Form>, list)

  // ── Suggestions: inline, only when different, never applied by themselves ─────────────────────────────────────────
  const visible = useMemo(() => {
    const s = suggestion
    const show = (k: Key, differs: boolean) => !!s && differs && !dismissed.has(k)
    return {
      questions: show('questions', !!s && s.researchQuestions.length > 0 && !sameList(s.researchQuestions, form.questions)),
      scope: show('scope', !!s?.scope && !sameText(s.scope, form.scope)),
      problem: show('problem', !!s?.problemStatement && !sameText(s.problemStatement, form.problemStatement)),
      objectives: show('objectives', !!s && s.objectives.length > 0 && !sameList(s.objectives, form.objectives)),
      approach: show('approach', !!s?.recommendedApproach && !sameText(s.recommendedApproach, form.approach)),
    }
  }, [suggestion, dismissed, form.questions, form.scope, form.problemStatement, form.objectives, form.approach])
  const detailSuggestion = visible.problem || visible.objectives || visible.approach
  const detailsOpen = moreOpen || detailSuggestion
  const dismiss = (k: Key) => setDismissed(d => new Set(d).add(k))
  const use = (k: Key, patch: Partial<Form>) => { edit(patch); setTagged(t => new Set(t).add(k)) }

  const suggest = async () => {
    setBusy('suggest'); setError(null); setSuggestMsg('')
    try {
      const next = await researchPaperApi.suggestTopic(paper.id)
      setSuggestion(next); setDismissed(new Set())
      setPendingFocus(true)
    } catch (e) { setError(errorMessage(e, 'Suggestions are not available right now.')) } finally { setBusy(null) }
  }
  const [pendingFocus, setPendingFocus] = useState(false)
  const visibleCount = Object.values(visible).filter(Boolean).length
  useEffect(() => {
    if (!pendingFocus || !suggestion) return
    setPendingFocus(false)
    if (visibleCount === 0) { setSuggestMsg('No different suggestions: what you have already covers what was proposed.'); return }
    setSuggestMsg(`${visibleCount} suggested alternative${visibleCount === 1 ? '' : 's'} added below the fields.`)
    const first = root.current?.querySelector<HTMLElement>('[data-suggestion]')
    first?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    first?.focus({ preventScroll: true })
  }, [pendingFocus, suggestion, visibleCount])

  // ── Approval ────────────────────────────────────────────────────────────────────────────────────────────────────
  const approve = async () => {
    setBusy('approve'); setError(null)
    try {
      const current = await persist()
      if (!current) return
      onChanged(await researchPaperApi.approveQuestion(paper.id, revRef.current))
      setRevising(false)
      onNext()
    } catch (e) { setError(errorMessage(e, 'The question could not be approved.')) } finally { setBusy(null) }
  }

  const approvedAndClean = paper.questionApproved && !revising && key === savedKey.current
  const approval = approvedAndClean
    ? `Approved on ${formatShortDate(paper.questionApprovedAt ?? paper.updatedAt)}`
    : paper.questionApproved ? 'Revising the approved question'
    : paper.questionApprovedAt ? 'Changed since approval' : 'Not approved yet'
  const reason = !hasQuestion ? 'Add at least one research question to approve.'
    : !form.topic.trim() ? 'The topic cannot be empty.'
    : minError ? 'Fix the minimum number of sources first.' : null

  // ── Lists ───────────────────────────────────────────────────────────────────────────────────────────────────────
  const move = (list: ListKey, i: number, to: number) => {
    const items = [...form[list]]; const [item] = items.splice(i, 1); items.splice(to, 0, item)
    editList(list, items)
    setTimeout(() => document.getElementById(`rp-${list}-${to}`)?.focus(), 0)
  }
  const removeAt = (list: ListKey, i: number) => {
    const next = form[list].filter((_, j) => j !== i)
    setRemoved({ key: list, index: i, value: form[list][i] })
    editList(list, next.length ? next : [''])
  }
  const undoRemove = () => {
    if (!removed) return
    const items = form[removed.key].filter((v, i, a) => !(a.length === 1 && !v.trim() && i === 0))
    items.splice(Math.min(removed.index, items.length), 0, removed.value)
    editList(removed.key, items)
    const id = `rp-${removed.key}-${Math.min(removed.index, items.length - 1)}`
    setRemoved(null)
    setTimeout(() => document.getElementById(id)?.focus(), 0)
  }

  const listEditor = (list: ListKey, label: string, max: number) => {
    const singular = LABELS[list]
    const items = form[list]
    const check = list === 'questions' ? checkQuestion(items[0] ?? '') : null
    return (
      <fieldset className="space-y-2" disabled={locked}>
        <legend className="mb-1 flex items-center gap-2"><span className="text-[14px] font-medium text-slate-900">{label}</span>{tagged.has(list) ? <Chip className="border-purple-accent/40 bg-white text-purple-deep">Suggested</Chip> : null}</legend>
        {items.map((value, i) => (
          <div key={i}>
            <div className="flex items-start gap-2">
              <span className="mt-2 w-5 shrink-0 text-right text-[13px] text-slate-700" aria-hidden>{i + 1}.</span>
              <div className="min-w-0 flex-1">
                <label className="sr-only" htmlFor={`rp-${list}-${i}`}>{`${label} ${i + 1}`}</label>
                <AutoText id={`rp-${list}-${i}`} value={value} readOnly={locked} maxLength={400} minRows={1} onChange={v => editList(list, items.map((x, j) => j === i ? v : x))} />
              </div>
              {!locked ? (
                <div className="flex shrink-0 gap-1">
                  <button type="button" aria-label={`Move ${singular} ${i + 1} up`} disabled={i === 0} onClick={() => move(list, i, i - 1)} className={btn.small}><ArrowUp size={14} aria-hidden /></button>
                  <button type="button" aria-label={`Move ${singular} ${i + 1} down`} disabled={i === items.length - 1} onClick={() => move(list, i, i + 1)} className={btn.small}><ArrowDown size={14} aria-hidden /></button>
                  <button type="button" aria-label={`Remove ${singular} ${i + 1}`} disabled={items.length === 1 && !value.trim()} onClick={() => removeAt(list, i)} className={btn.small}><Trash2 size={14} aria-hidden /></button>
                </div>
              ) : null}
            </div>
            {check && i === 0 ? (
              <ul aria-label="Question check, advice only" className="ml-7 mt-2 flex flex-wrap gap-x-4 gap-y-1">
                {value.trim() ? check.map(c => (
                  <li key={c.key} className="inline-flex items-center gap-1.5 text-[13px] text-slate-900">
                    {c.ok ? <Check size={14} className="text-green-700" aria-hidden /> : <X size={14} className="text-amber-700" aria-hidden />}
                    <span className="font-medium">{c.label}</span>
                    <span className="sr-only">{c.ok ? ': named. ' : ': not clear yet. '}</span>
                    <span className="text-slate-700">{c.hint}</span>
                  </li>
                )) : <li className="text-[13px] text-slate-700">Write your first research question and a check of who, what and where appears here. It is advice only and never blocks approval.</li>}
              </ul>
            ) : null}
          </div>
        ))}
        {!locked && items.length < max ? <button type="button" onClick={() => editList(list, [...items, ''])} className={btn.small}><Plus size={14} aria-hidden /> Add {singular}</button> : null}
        <div role="status" aria-live="polite" className="text-[13px] text-slate-800">
          {removed?.key === list ? <>Removed {singular} {removed.index + 1}. <button type="button" onClick={undoRemove} className={btn.link}>Undo</button></> : null}
        </div>
      </fieldset>
    )
  }

  const listAlt = (list: ListKey, label: string, k: Key, values: string[]) => visible[list] ? (
    <Alternative id={`rp-alt-${k}`} label={label} onUse={() => use(k, { [list]: values } as Partial<Form>)} onDismiss={() => dismiss(k)}>
      <ol className="list-decimal space-y-1 pl-5">{values.map((v, i) => <li key={i}>{v}</li>)}</ol>
    </Alternative>
  ) : null
  const textAlt = (k: Key, label: string, shown: boolean, value: string | null, patch: Partial<Form>) => shown && value ? (
    <Alternative id={`rp-alt-${k}`} label={label} onUse={() => use(k, patch)} onDismiss={() => dismiss(k)}>
      <p className="whitespace-pre-wrap">{value}</p>
    </Alternative>
  ) : null

  const toggleMore = () => { const v = !moreOpen; setMoreOpen(v); writeOpen(v) }
  const step = (delta: number) => {
    const n = Number(form.minSources)
    edit({ minSources: String(Math.min(MIN_SOURCES_MAX, Math.max(MIN_SOURCES_MIN, (Number.isFinite(n) ? n : MIN_SOURCES_MIN) + delta))) })
  }

  return (
    <div ref={root} className="space-y-4">
      <Panel title="Research question" id="rp-question" description="What the paper sets out to answer."
        actions={<>
          <span role="status" aria-live="polite" className="flex items-center gap-1.5 self-center text-[13px] text-slate-800">
            {busy === 'suggest' ? <><Loader2 size={13} className="animate-spin" aria-hidden /> Looking for improvements…</> : suggestMsg}
          </span>
          <button type="button" onClick={() => void suggest()} disabled={!!busy || locked} className={btn.secondary}><Lightbulb size={16} aria-hidden /> Suggest improvements</button>
        </>}>
        {paper.questionApproved ? (
          revising
            ? <div className="mb-4"><Notice tone="warning" role="status">You are revising an approved question. Changing the research questions or the scope withdraws the approval, and you will need to approve again before searching.{paper.sourceCount > 0 ? ` Your ${paper.sourceCount} approved source${paper.sourceCount === 1 ? '' : 's'} and screening decisions are kept, but they were chosen for the old question, so check them again.` : ''}</Notice></div>
            : <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-[13px] text-green-900">
                <span className="min-w-0 flex-1">The question is approved and the search runs on it.</span>
                <button type="button" onClick={() => setRevising(true)} className={btn.small}>Revise question</button>
              </div>
        ) : null}
        <div className="space-y-5">
          <div>
            <Label htmlFor="rp-q-topic">Topic</Label>
            <AutoText id="rp-q-topic" value={form.topic} readOnly={locked} maxLength={1000} onChange={v => edit({ topic: v })} className="mt-1" />
            {!form.topic.trim() ? <p className="mt-1 text-[13px] font-medium text-red-800">The topic cannot be empty.</p> : null}
          </div>
          {listEditor('questions', 'Research questions', 5)}
          {listAlt('questions', 'research questions', 'questions', suggestion?.researchQuestions ?? [])}
          <div>
            <Label htmlFor="rp-q-scope" tagged={tagged.has('scope')}>Scope</Label>
            <AutoText id="rp-q-scope" value={form.scope} readOnly={locked} maxLength={2000} onChange={v => edit({ scope: v }, 'scope')} className="mt-1" />
            {textAlt('scope', 'scope', visible.scope, suggestion?.scope ?? null, { scope: suggestion?.scope ?? '' })}
          </div>

          <div className="border-t border-slate-200 pt-3">
            <button type="button" aria-expanded={detailsOpen} aria-controls="rp-more-details" onClick={toggleMore}
              className="inline-flex items-center gap-1.5 rounded text-[14px] font-medium text-slate-900 outline-none hover:text-purple-deep focus-visible:ring-2 focus-visible:ring-purple-accent/40">
              {detailsOpen ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />} More details (optional)
            </button>
            {detailsOpen ? (
              <div id="rp-more-details" className="mt-3 space-y-5">
                <div>
                  <Label htmlFor="rp-q-problem" tagged={tagged.has('problem')}>Problem statement</Label>
                  <AutoText id="rp-q-problem" value={form.problemStatement} readOnly={locked} minRows={3} maxLength={3000} onChange={v => edit({ problemStatement: v }, 'problem')} className="mt-1" />
                  {textAlt('problem', 'problem statement', visible.problem, suggestion?.problemStatement ?? null, { problemStatement: suggestion?.problemStatement ?? '' })}
                </div>
                {listEditor('objectives', 'Objectives', 8)}
                {listAlt('objectives', 'objectives', 'objectives', suggestion?.objectives ?? [])}
                <div>
                  <Label htmlFor="rp-q-approach" tagged={tagged.has('approach')}>Approach</Label>
                  <AutoText id="rp-q-approach" value={form.approach} readOnly={locked} maxLength={3000} onChange={v => edit({ approach: v }, 'approach')} className="mt-1" />
                  {textAlt('approach', 'approach', visible.approach, suggestion?.recommendedApproach ?? null, { approach: suggestion?.recommendedApproach ?? '' })}
                </div>
                <div>
                  <Label htmlFor="rp-q-min">Target number of approved sources</Label>
                  <p id="rp-q-min-help" className="mt-0.5 text-[13px] text-slate-700">The Sources step tracks your progress against this number and tells you when you are below it. Between {MIN_SOURCES_MIN} and {MIN_SOURCES_MAX}.</p>
                  <div className="mt-1.5 inline-flex items-center gap-1">
                    <button type="button" aria-label="Decrease target number of sources" disabled={locked || Number(form.minSources) <= MIN_SOURCES_MIN} onClick={() => step(-1)} className={btn.small}><Minus size={14} aria-hidden /></button>
                    <input id="rp-q-min" type="number" inputMode="numeric" min={MIN_SOURCES_MIN} max={MIN_SOURCES_MAX} value={form.minSources} readOnly={locked}
                      aria-invalid={!!minError} aria-describedby={minError ? 'rp-q-min-help rp-q-min-error' : 'rp-q-min-help'}
                      onChange={e => edit({ minSources: e.target.value })} className={cn(inputClass, 'w-20 text-center')} />
                    <button type="button" aria-label="Increase target number of sources" disabled={locked || Number(form.minSources) >= MIN_SOURCES_MAX} onClick={() => step(1)} className={btn.small}><Plus size={14} aria-hidden /></button>
                  </div>
                  {minError ? <p id="rp-q-min-error" className="mt-1 text-[13px] font-medium text-red-800">{minError}</p> : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
        {suggestion && visibleCount > 0 ? (
          <p className="mt-4 text-[13px] text-slate-700">Suggestions are starting points to edit, not findings: {suggestion.notice}
            {suggestion.droppedStatements > 0 ? ` ${suggestion.droppedStatements} suggested line${suggestion.droppedStatements === 1 ? ' was' : 's were'} left out because ${suggestion.droppedStatements === 1 ? 'it' : 'they'} stated findings or statistics that have not been checked.` : ''}</p>
        ) : null}
      </Panel>

      {error ? (
        <Notice tone="error">{error} {status === 'error' ? <button type="button" onClick={() => void persist()} className={btn.link}>Retry</button> : null}</Notice>
      ) : null}

      <StepFooter
        summary={<>
          {approval}<span className="font-normal text-slate-700"> · {saveStatusText({ status, justSaved })}</span>
          {!approvedAndClean ? <span className="mt-0.5 block font-normal text-slate-700">The search will run on this question. If you change it later, you will need to approve it again and may need to redo sources and screening.</span> : null}
        </>}
        reason={reason}
        primaryLabel={approvedAndClean ? 'Continue to sources' : 'Approve and continue to sources'}
        onPrimary={approvedAndClean ? onNext : () => void approve()}
        busy={busy === 'approve' || status === 'saving'}
      />
    </div>
  )
}
