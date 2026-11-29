import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronDown, ChevronRight, Lightbulb, Loader2, Plus, X } from 'lucide-react'
import { literatureReviewApi, type ScopeInput } from '../../api/literatureReview'
import {
  cleanList, errorMessage, LEVEL_LABELS, REVIEW_TYPE_HINTS, REVIEW_TYPE_LABELS, reviewTypeChoices, STYLE_LABELS,
  type Review, type ReviewOptions, type ScopeAdvice,
} from '../../lib/literatureReview'
import {
  autoTitle, EXCLUDE_EXAMPLES, INCLUDE_EXAMPLES, isAutoTitle, readAdvancedOpen, readRecommendedType, sameReviewType,
  TARGET_PRESETS, validateTargetWords, validateYears, writeAdvancedOpen,
} from '../../lib/literatureReviewScope'
import { cn } from '../../lib/utils'
import { useConfirm } from '../ui/ConfirmDialog'
import { SegmentedControl } from '../ui/SegmentedControl'
import { SelectableCard, SelectableCardGroup } from '../ui/SelectableCard'
import { Notice, Panel } from './ui'
import { btn, inputClass } from './styles'
import { StepFooter } from './StepFooter'

const DEBOUNCE_MS = 1200

const ASSESSMENT: Record<ScopeAdvice['assessment'], string> = {
  Clear: 'Your question is clear enough to search.',
  Vague: 'Your question is a little vague.',
  TooBroad: 'Your question may be too broad for one review.',
  TooNarrow: 'Your question may be too narrow to find enough studies.',
}

export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'error' | 'invalid'
export interface ScopeSaveState { status: SaveStatus; justSaved: boolean }

/** The words for a save state, shared by every studio's autosave line. */
export function saveStatusText({ status, justSaved }: ScopeSaveState): string {
  return status === 'saving' ? 'Saving…' : status === 'saved' ? (justSaved ? 'Saved just now' : 'All changes saved')
    : status === 'error' ? 'Not saved' : status === 'invalid' ? 'Not saved yet' : 'Unsaved changes'
}

/** The quiet "Saved just now" / "Saving…" line the page header shows for the Scope step. */
export function SaveIndicator({ state }: { state: ScopeSaveState }) {
  const { status } = state
  const text = saveStatusText(state)
  return (
    <p role="status" aria-live="polite" className={cn('inline-flex items-center gap-1.5 text-[13px]', status === 'error' ? 'font-medium text-red-800' : 'text-slate-700')}>
      {status === 'saving' ? <Loader2 size={13} className="animate-spin" aria-hidden /> : status === 'saved' ? <Check size={13} className="text-green-700" aria-hidden /> : null}
      {text}
    </p>
  )
}

/**
 * Step 1: the question and scope. Changes save by themselves (debounced); "Continue" saves and moves on. Nothing here costs
 * credits except suggestions. The title is the page heading (renamed from there), so it is not a field here.
 */
export function ScopeStep({ review, options, onSaved, onNext, onBack, onSaveState }: {
  review: Review; options: ReviewOptions; onSaved: (r: Review) => void; onNext: () => void
  /** Back leaves the studio for the review list; the step saves first. */
  onBack: () => void
  onSaveState?: (s: ScopeSaveState | null) => void
}) {
  const { confirm, dialog } = useConfirm()
  const [form, setForm] = useState({
    question: review.question, reviewType: review.reviewType, academicLevel: review.academicLevel,
    discipline: review.discipline ?? '', citationStyle: review.citationStyle, targetWords: String(review.targetWords),
    yearFrom: review.yearFrom ? String(review.yearFrom) : '', yearTo: review.yearTo ? String(review.yearTo) : '',
  })
  const [include, setInclude] = useState<string[]>(review.criteria.include)
  const [exclude, setExclude] = useState<string[]>(review.criteria.exclude)
  // The structured scope: where the review is about and what a relevant paper must mention. Empty means "read it from the question".
  const [country, setCountry] = useState(review.scope?.countries?.[0] ?? '')
  const [sector, setSector] = useState(review.scope?.sector ?? '')
  const [construct, setConstruct] = useState<string[]>(review.scope?.construct ?? [])
  const [outcome, setOutcome] = useState<string[]>(review.scope?.outcome ?? [])
  const [customLength, setCustomLength] = useState(!(TARGET_PRESETS as readonly number[]).includes(review.targetWords))
  const [advancedOpen, setAdvancedOpen] = useState(readAdvancedOpen)
  const [typeOpen, setTypeOpen] = useState(false)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [justSaved, setJustSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [navBusy, setNavBusy] = useState<'next' | 'back' | null>(null)
  const [advice, setAdvice] = useState<ScopeAdvice | null>(null)
  const [dismissed, setDismissed] = useState<string[]>([])
  const [adviceBusy, setAdviceBusy] = useState(false)
  const [adviceError, setAdviceError] = useState<string | null>(null)
  const [touched, setTouched] = useState({ from: false, to: false })

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm(f => ({ ...f, [k]: e.target.value }))

  // ── What would be saved ──────────────────────────────────────────────────────────────────────────────
  const recommended = useMemo(() => readRecommendedType(review.id), [review.id])
  const yearErrors = validateYears(form.yearFrom, form.yearTo)
  const targetError = validateTargetWords(form.targetWords, options.minTargetWords, options.maxTargetWords)
  const questionEmpty = form.question.trim().length === 0
  const blockReason = questionEmpty ? 'Enter your research question to continue.'
    : yearErrors.from || yearErrors.to ? 'Fix the publication years in Advanced options to continue.'
    : targetError ? 'Enter a valid target length in Advanced options to continue.' : null

  // The title follows the question only while it is still the generated one; a title the student edited is never touched.
  const followTitle = isAutoTitle(review.title, review.question)
  const input: ScopeInput = {
    question: form.question, reviewType: form.reviewType, academicLevel: form.academicLevel, discipline: form.discipline,
    citationStyle: form.citationStyle, targetWords: Number(form.targetWords) || undefined,
    yearFrom: form.yearFrom ? Number(form.yearFrom) : undefined, yearTo: form.yearTo ? Number(form.yearTo) : undefined,
    clearYearFrom: !form.yearFrom, clearYearTo: !form.yearTo,
    criteria: { include: cleanList(include), exclude: cleanList(exclude) },
    scope: { countries: country ? [country] : [], sector: sector || null, construct: cleanList(construct), outcome: cleanList(outcome) },
    ...(followTitle && form.question.trim() ? { title: autoTitle(form.question) } : {}),
  }
  const key = JSON.stringify(input)

  const savedKey = useRef(key)
  const savedType = useRef(review.reviewType)
  const revisionRef = useRef(review.revision)
  const inflight = useRef<Promise<boolean> | null>(null)
  const latest = useRef({ key, input, invalid: false, currentStep: review.currentStep })
  latest.current = { key, input, invalid: !!blockReason, currentStep: review.currentStep }
  useEffect(() => { if (review.revision > revisionRef.current) revisionRef.current = review.revision }, [review.revision])

  const persist = useCallback(async (opts: { andNext?: boolean; silent?: boolean } = {}): Promise<boolean> => {
    while (inflight.current) await inflight.current
    const cur = latest.current
    if (cur.invalid) return false
    if (!opts.andNext && cur.key === savedKey.current) return true
    const run = (async (): Promise<boolean> => {
      setStatus('saving')
      setError(null)
      let confirmed = false
      for (;;) {
        try {
          const saved = await literatureReviewApi.update(review.id, {
            ...cur.input, confirmTypeChange: confirmed, revision: revisionRef.current,
            currentStep: opts.andNext ? Math.max(cur.currentStep, 1) : undefined,
          })
          savedKey.current = cur.key
          savedType.current = cur.input.reviewType ?? savedType.current
          revisionRef.current = saved.revision
          onSaved(saved)
          setStatus(latest.current.key === cur.key ? 'saved' : 'dirty')
          setJustSaved(true)
          return true
        } catch (err) {
          // The type shapes the outline and drafts; once they exist, changing it rebuilds them, so the student confirms first.
          if ((err as { serverCode?: string }).serverCode === 'TYPE_CHANGE_NEEDS_CONFIRMATION' && !confirmed) {
            if (opts.silent) { setStatus('error'); return false }
            const ok = await confirm({
              title: 'Change the type of review?',
              message: `The outline will be rebuilt for a ${REVIEW_TYPE_LABELS[cur.input.reviewType ?? ''] ?? cur.input.reviewType} review and the drafted sections will be written again. Your sources and themes are kept.`,
              confirmLabel: 'Change type',
            })
            if (!ok) {
              setForm(f => ({ ...f, reviewType: savedType.current }))
              setStatus('saved')
              return false
            }
            confirmed = true
            continue
          }
          setError(errorMessage(err, 'Your changes could not be saved. Try again.'))
          setStatus('error')
          return false
        }
      }
    })()
    inflight.current = run
    try { return await run } finally { inflight.current = null }
  }, [review.id, onSaved, confirm])
  const persistRef = useRef(persist)
  persistRef.current = persist

  // Debounced autosave: one save after the student stops changing things; a type change is saved at once.
  useEffect(() => {
    if (key === savedKey.current) return
    if (blockReason) { setStatus('invalid'); return }
    setStatus('dirty')
    const typeChanged = form.reviewType !== savedType.current
    const t = setTimeout(() => { void persistRef.current() }, typeChanged ? 0 : DEBOUNCE_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, !!blockReason])

  // Leaving by any route (sidebar, step list) saves what is pending.
  useEffect(() => () => {
    const c = latest.current
    if (!c.invalid && c.key !== savedKey.current) void persistRef.current({ silent: true })
  }, [])

  // A reload or tab close with unsaved changes asks first.
  const unsaved = status !== 'saved' && key !== savedKey.current || status === 'saving' || status === 'error'
  useEffect(() => {
    if (!unsaved) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [unsaved])

  useEffect(() => { if (justSaved) { const t = setTimeout(() => setJustSaved(false), 60_000); return () => clearTimeout(t) } }, [justSaved, status])

  const onSaveStateRef = useRef(onSaveState)
  onSaveStateRef.current = onSaveState
  useEffect(() => { onSaveStateRef.current?.({ status, justSaved }) }, [status, justSaved])
  useEffect(() => () => onSaveStateRef.current?.(null), [])

  // A year problem sits in Advanced options; open it so the reason is visible.
  const yearProblem = !!(yearErrors.from || yearErrors.to) || !!targetError
  useEffect(() => { if (yearProblem && (form.yearFrom.length >= 4 || form.yearTo.length >= 4 || targetError)) setAdvancedOpen(true) }, [yearProblem, form.yearFrom, form.yearTo, targetError])

  const toggleAdvanced = () => { const next = !advancedOpen; setAdvancedOpen(next); writeAdvancedOpen(next) }

  // ── Navigation ───────────────────────────────────────────────────────────────────────────────────────
  const onContinue = async () => {
    if (blockReason || navBusy) return
    setNavBusy('next')
    const ok = await persist({ andNext: true })
    setNavBusy(null)
    if (ok) onNext()
  }
  const onBackClick = async () => {
    if (navBusy) return
    setNavBusy('back')
    const ok = await persist()
    setNavBusy(null)
    // An unsaveable form (empty question, bad year) has nothing new to keep; the last saved version stays.
    if (ok || latest.current.invalid) onBack()
  }

  // ── Question: autosize and suggestions ───────────────────────────────────────────────────────────────
  const questionRef = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = questionRef.current
    if (!el) return
    el.style.height = 'auto'
    if (el.scrollHeight > 0) el.style.height = `${el.scrollHeight + 2}px`
  }, [form.question])

  const suggest = async () => {
    setAdviceBusy(true)
    setAdviceError(null)
    setDismissed([])
    try {
      // Suggestions are made on the saved question, so save first.
      if (!(await persist())) throw new Error('save')
      setAdvice(await literatureReviewApi.suggestScope(review.id))
    } catch (err) {
      setAdviceError((err as Error).message === 'save' ? 'Your changes could not be saved, so suggestions are not available yet.' : errorMessage(err, 'Suggestions are not available right now.'))
    } finally {
      setAdviceBusy(false)
    }
  }
  const pickQuestion = (q: string) => {
    setForm(f => ({ ...f, question: q }))
    setAdvice(null)
    questionRef.current?.focus()
  }
  const suggestions = (advice?.suggestedQuestions ?? []).filter(q => !dismissed.includes(q))

  // ── Type selector ────────────────────────────────────────────────────────────────────────────────────
  const changeRef = useRef<HTMLButtonElement>(null)
  const typeWrapRef = useRef<HTMLDivElement>(null)
  const typeToggled = useRef(false)
  useEffect(() => {
    if (!typeToggled.current) return
    if (typeOpen) typeWrapRef.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus()
    else changeRef.current?.focus()
  }, [typeOpen])
  const toggleType = () => { typeToggled.current = true; setTypeOpen(o => !o) }
  const pickType = (t: string) => { typeToggled.current = true; setForm(f => ({ ...f, reviewType: t })); setTypeOpen(false) }

  const choices = reviewTypeChoices(review.reviewType).filter(t => options.reviewTypes.includes(t))
  const methods = choices.filter(t => t !== 'ThesisChapter')
  const outputs = choices.filter(t => t === 'ThesisChapter')
  const isRecommended = (t: string) => sameReviewType(t, recommended)
  const typeCard = (t: string) => (
    <SelectableCard key={t} selected={form.reviewType === t} onSelect={() => pickType(t)} title={REVIEW_TYPE_LABELS[t] ?? t}
      description={REVIEW_TYPE_HINTS[t]} badge={isRecommended(t) ? 'Recommended' : undefined} />
  )

  const advancedCount = [form.discipline.trim(), form.yearFrom, form.yearTo, country, sector, ...construct, ...outcome, ...include, ...exclude].filter(Boolean).length
  const lengthValue = customLength ? 'custom' : form.targetWords
  const showYearError = (which: 'from' | 'to', value: string) => (touched[which] || value.length >= 4) ? yearErrors[which] : undefined

  return (
    <Panel id="lr-scope" className="p-0">
      <form onSubmit={e => { e.preventDefault(); void onContinue() }} noValidate aria-label="Review scope">
        <div className="space-y-5 p-4 sm:p-5">
          {/* Question */}
          <div>
            <label htmlFor="lr-question" className="block text-[14px] font-medium text-slate-900">Research question or topic</label>
            <textarea id="lr-question" ref={questionRef} rows={2} value={form.question} onChange={set('question')} maxLength={1000}
              aria-invalid={questionEmpty || undefined} aria-describedby={questionEmpty ? 'lr-question-error' : undefined}
              className={cn(inputClass, 'mt-1 resize-none overflow-hidden')} />
            {questionEmpty ? <p id="lr-question-error" className="mt-1 text-[13px] text-red-800">Enter the topic or question your review is about.</p> : null}
            <div className="mt-1.5">
              <button type="button" onClick={() => void suggest()} disabled={adviceBusy || questionEmpty} className={cn(btn.link, 'inline-flex items-center gap-1.5 text-[13px] no-underline hover:underline disabled:cursor-not-allowed disabled:opacity-50')}>
                <Lightbulb size={14} aria-hidden /> {adviceBusy ? 'Thinking…' : 'Suggest improvements'}
              </button>
              <span className="ml-2 text-[13px] text-slate-700">Optional. You decide what to use.</span>
            </div>
            {adviceError ? <div className="mt-2"><Notice tone="error">{adviceError}</Notice></div> : null}
            {advice ? (
              <div role="region" aria-label="Question suggestions" aria-live="polite" className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[13px] text-slate-900">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{ASSESSMENT[advice.assessment]}</p>
                  <button type="button" onClick={() => setAdvice(null)} className="rounded p-0.5 text-slate-700 outline-none hover:bg-slate-200 focus-visible:ring-2 focus-visible:ring-purple-accent/40" aria-label="Dismiss suggestions"><X size={14} aria-hidden /></button>
                </div>
                {advice.issues.length > 0 ? <ul className="list-disc space-y-0.5 pl-5 text-slate-800">{advice.issues.map(i => <li key={i}>{i}</li>)}</ul> : null}
                {suggestions.map(q => (
                  <div key={q} className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <p>{q}</p>
                    <div className="mt-1.5 flex gap-3">
                      <button type="button" className={cn(btn.link, 'text-[13px]')} onClick={() => pickQuestion(q)}>Use</button>
                      <button type="button" className="rounded text-[13px] font-medium text-slate-700 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-purple-accent/40" onClick={() => setDismissed(d => [...d, q])}>Dismiss</button>
                    </div>
                  </div>
                ))}
                {advice.keyConcepts.length > 0 ? <p className="text-slate-800"><span className="font-medium">Search concepts:</span> {advice.keyConcepts.join(', ')}</p> : null}
              </div>
            ) : null}
          </div>

          {/* Review type */}
          <div>
            <p id="lr-type-label" className="text-[14px] font-medium text-slate-900">Type of review</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px]">
              <span className="font-semibold text-slate-900">{REVIEW_TYPE_LABELS[form.reviewType] ?? form.reviewType}</span>
              {isRecommended(form.reviewType) ? <><span aria-hidden className="text-slate-500">·</span><span className="rounded-full bg-purple-tint px-2 py-0.5 text-[12px] font-semibold text-purple-text">Recommended</span></> : null}
              <span aria-hidden className="text-slate-500">·</span>
              <button ref={changeRef} type="button" onClick={toggleType} aria-expanded={typeOpen} aria-controls="lr-type-panel" className={cn(btn.link, 'text-[14px]')}>
                {typeOpen ? 'Close' : 'Change'}<span className="sr-only"> type of review</span>
              </button>
            </div>
            <p className="mt-0.5 text-[13px] text-slate-700">{REVIEW_TYPE_HINTS[form.reviewType]}</p>
            <div id="lr-type-panel" ref={typeWrapRef} hidden={!typeOpen} className="mt-3">
              {typeOpen ? (
                <SelectableCardGroup ariaLabelledBy="lr-type-label" className="sm:grid-cols-3">
                  <p role="presentation" className="col-span-full text-[12px] font-semibold uppercase tracking-wide text-slate-700">Method</p>
                  {methods.map(typeCard)}
                  {outputs.length > 0 ? (
                    <>
                      <p role="presentation" className="col-span-full mt-1 border-t border-slate-200 pt-3 text-[12px] font-semibold uppercase tracking-wide text-slate-700">Or write it as a thesis chapter</p>
                      {outputs.map(typeCard)}
                    </>
                  ) : null}
                </SelectableCardGroup>
              ) : null}
            </div>
            <p className="mt-2 text-[13px] text-slate-700">
              For a formal systematic review with PRISMA and risk of bias, use <Link to="/app/systematic-review" className={btn.link}>Systematic Review</Link> instead.
            </p>
          </div>

          {/* Level and style */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="lr-level" className="block text-[14px] font-medium text-slate-900">Academic level</label>
              <select id="lr-level" value={form.academicLevel} onChange={set('academicLevel')} className={inputClass + ' mt-1'}>
                {options.academicLevels.map(l => <option key={l} value={l}>{LEVEL_LABELS[l] ?? l}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="lr-style" className="block text-[14px] font-medium text-slate-900">Citation style</label>
              <select id="lr-style" value={form.citationStyle} onChange={set('citationStyle')} className={inputClass + ' mt-1'}>
                {options.citationStyles.map(s => <option key={s} value={s}>{STYLE_LABELS[s] ?? s}</option>)}
              </select>
            </div>
          </div>

          {/* Advanced */}
          <div className="rounded-lg border border-slate-200">
            <button type="button" onClick={toggleAdvanced} aria-expanded={advancedOpen} aria-controls="lr-advanced"
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[14px] font-medium text-slate-900 outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-purple-accent/40">
              {advancedOpen ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
              Advanced options
              <span className="font-normal text-slate-700">
                {advancedOpen ? '' : advancedCount > 0 ? `${advancedCount} set` : 'Subject area, length, years, criteria'}
              </span>
            </button>
            <div id="lr-advanced" hidden={!advancedOpen} className="space-y-4 border-t border-slate-200 p-3 sm:p-4">
              {advancedOpen ? (
                <>
                  <div>
                    <label htmlFor="lr-discipline" className="block text-[14px] font-medium text-slate-900">Subject area <span className="font-normal text-slate-700">(optional)</span></label>
                    <input id="lr-discipline" value={form.discipline} onChange={set('discipline')} maxLength={120} placeholder="For example: public health" className={cn(inputClass, 'mt-1 placeholder:text-slate-600 sm:max-w-sm')} />
                  </div>

                  <div>
                    <p id="lr-length-label" className="text-[14px] font-medium text-slate-900">Target length</p>
                    <SegmentedControl<string>
                      ariaLabelledBy="lr-length-label" className="mt-1 sm:max-w-md"
                      options={[...TARGET_PRESETS.map(n => ({ value: String(n), label: `${n.toLocaleString('en-US')} words` })), { value: 'custom', label: 'Custom' }]}
                      value={lengthValue}
                      onChange={v => {
                        if (v === 'custom') setCustomLength(true)
                        else { setCustomLength(false); setForm(f => ({ ...f, targetWords: v })) }
                      }}
                    />
                    {customLength ? (
                      <div className="mt-2">
                        <label htmlFor="lr-words" className="block text-[13px] font-medium text-slate-900">Custom length (words)</label>
                        <input id="lr-words" type="number" inputMode="numeric" min={options.minTargetWords} max={options.maxTargetWords} step={250}
                          value={form.targetWords} onChange={set('targetWords')} aria-invalid={targetError ? true : undefined} aria-describedby={targetError ? 'lr-words-error' : undefined}
                          className={cn(inputClass, 'mt-1 sm:max-w-[10rem]')} />
                        {targetError ? <p id="lr-words-error" className="mt-1 text-[13px] text-red-800">{targetError}</p> : null}
                      </div>
                    ) : null}
                  </div>

                  <fieldset>
                    <legend className="text-[14px] font-medium text-slate-900">Publication years <span className="font-normal text-slate-700">(optional)</span></legend>
                    <div className="mt-1 grid gap-3 sm:max-w-md sm:grid-cols-2">
                      {([['from', 'Published from', 'yearFrom', 'e.g. 2015'], ['to', 'Published to', 'yearTo', 'e.g. 2025']] as const).map(([w, label, field, ph]) => {
                        const err = showYearError(w, form[field])
                        return (
                          <div key={w}>
                            <label htmlFor={`lr-${w}`} className="block text-[13px] text-slate-800">{label}</label>
                            <input id={`lr-${w}`} type="text" inputMode="numeric" maxLength={4} placeholder={ph} value={form[field]}
                              onChange={set(field)} onBlur={() => setTouched(t => ({ ...t, [w]: true }))}
                              aria-invalid={err ? true : undefined} aria-describedby={err ? `lr-${w}-error` : undefined}
                              className={cn(inputClass, 'mt-1 placeholder:text-slate-600')} />
                            {err ? <p id={`lr-${w}-error`} className="mt-1 text-[13px] text-red-800">{err}</p> : null}
                          </div>
                        )
                      })}
                    </div>
                  </fieldset>

                  <fieldset className="space-y-3">
                    <legend className="text-[14px] font-medium text-slate-900">Setting and key terms <span className="font-normal text-slate-700">(optional)</span></legend>
                    <p className="text-[13px] text-slate-700">Say where the review is about and what a relevant paper must mention. The review then checks that sources come from that setting and mention these terms. Left empty, it reads your question.</p>
                    <div className="grid gap-3 sm:max-w-md sm:grid-cols-2">
                      <div>
                        <label htmlFor="lr-country" className="block text-[13px] text-slate-800">Country</label>
                        <select id="lr-country" value={country} onChange={e => setCountry(e.target.value)} className={inputClass + ' mt-1'}>
                          <option value="">From my question</option>
                          {(options.countries ?? []).map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="lr-sector" className="block text-[13px] text-slate-800">Sector</label>
                        <select id="lr-sector" value={sector} onChange={e => setSector(e.target.value)} className={inputClass + ' mt-1'}>
                          <option value="">Any or from my question</option>
                          <option value="Public">Public sector</option>
                          <option value="Private">Private sector</option>
                        </select>
                      </div>
                    </div>
                    <CriteriaList id="lr-construct" label="What you are studying" items={construct} onChange={setConstruct} placeholder="For example: servant leadership" examples={[]} />
                    <CriteriaList id="lr-outcome" label="The outcome" items={outcome} onChange={setOutcome} placeholder="For example: employee productivity" examples={[]} />
                  </fieldset>

                  <CriteriaList id="lr-include" label="Include studies that…" items={include} onChange={setInclude} placeholder="Type a criterion and press Enter" examples={INCLUDE_EXAMPLES} />
                  <CriteriaList id="lr-exclude" label="Exclude studies that…" items={exclude} onChange={setExclude} placeholder="Type a criterion and press Enter" examples={EXCLUDE_EXAMPLES} />
                </>
              ) : null}
            </div>
          </div>
        </div>

        {error ? <div className="px-4 pb-3 sm:px-5"><Notice tone="error">{error} <button type="button" onClick={() => void persist()} className={btn.link}>Retry</button></Notice></div> : null}

        {/* Sticky footer: one primary action (the shared footer every step ends with). */}
        <StepFooter
          className="mt-0 rounded-b-xl sm:px-5"
          onBack={() => void onBackClick()} backDisabled={navBusy !== null} backHint="to your reviews"
          reason={blockReason} primaryType="submit" primaryDisabled={navBusy !== null}
          primaryLabel={navBusy === 'next' ? 'Saving…' : 'Continue to sources'}
        />
      </form>
      {dialog}
    </Panel>
  )
}

/** Include / exclude criteria as removable chips. Enter (or leaving the field) adds what was typed; a few examples can be added in one click. */
function CriteriaList({ id, label, items, onChange, placeholder, examples }: {
  id: string; label: string; items: string[]; onChange: (v: string[]) => void; placeholder: string; examples: string[]
}) {
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const add = (text = draft) => { if (text.trim()) onChange(cleanList([...items, text])); setDraft('') }
  const remaining = examples.filter(e => !items.some(i => i.toLowerCase() === e.toLowerCase()))
  return (
    <div>
      <label htmlFor={id} className="block text-[14px] font-medium text-slate-900">{label} <span className="font-normal text-slate-700">(optional)</span></label>
      {items.length > 0 ? (
        <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label={label}>
          {items.map(item => (
            <li key={item} className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-300 bg-slate-50 py-0.5 pl-2.5 pr-1 text-[13px] text-slate-900">
              <span className="[overflow-wrap:anywhere]">{item}</span>
              <button type="button" onClick={() => { onChange(items.filter(i => i !== item)); inputRef.current?.focus() }} aria-label={`Remove "${item}"`}
                className="rounded-full p-0.5 outline-none hover:bg-slate-200 focus-visible:ring-2 focus-visible:ring-purple-accent/40"><X size={12} aria-hidden /></button>
            </li>
          ))}
        </ul>
      ) : null}
      <input id={id} ref={inputRef} value={draft} maxLength={300} onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }} onBlur={() => add()}
        placeholder={placeholder} className={cn(inputClass, 'mt-1.5 placeholder:text-slate-600')} />
      {remaining.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[13px] text-slate-700">
          <span>Examples:</span>
          {remaining.map(e => (
            <button key={e} type="button" onMouseDown={ev => ev.preventDefault()} onClick={() => { add(e); inputRef.current?.focus() }}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-400 px-2 py-0.5 text-slate-900 outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-purple-accent/40">
              <Plus size={11} aria-hidden /> {e}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
