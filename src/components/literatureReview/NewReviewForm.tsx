import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { literatureReviewApi } from '../../api/literatureReview'
import {
  errorMessage, REVIEW_TYPE_HINTS, REVIEW_TYPE_LABELS, typeLabel, findSimilarReview,
  type Review, type ReviewSummary, type TypeRecommendation,
} from '../../lib/literatureReview'
import { saveRecommendedType } from '../../lib/literatureReviewScope'
import { cn } from '../../lib/utils'
import { Notice } from './ui'
import { btn, inputClass } from './styles'

const SYSTEMATIC = '__systematic'
// Offered here: narrative (thematic), scoping, integrative and the thesis chapter. Systematic opens its own module.
const MANUAL_TYPES = ['Thematic', 'Scoping', 'Integrative', 'ThesisChapter'] as const

/**
 * Create a literature review in two states, never stacked.
 *  A: the topic, one primary button ("Suggest review type"); the type can be chosen by hand instead.
 *  B: one result card: the recommended type, an editable question, the type choice and a sticky "Create review".
 * Every creation goes through `submit(question, type)`, so the payload is the type and question the student sees.
 * `existing` (optional) lets the form warn before creating a near-duplicate review.
 */
export function NewReviewForm({ onCreated, onCancel, existing = [], onOpenExisting, initialQuestion = '' }: {
  /** Prefills the question, e.g. from the homepage research input (?topic=). */
  initialQuestion?: string
  onCreated: (r: Review) => void
  /** Omitted when the form is the page's empty state and there is nothing to go back to. */
  onCancel?: () => void
  existing?: ReviewSummary[]
  onOpenExisting?: (r: ReviewSummary) => void
}) {
  const navigate = useNavigate()
  const [input, setInput] = useState(initialQuestion)
  const [rec, setRec] = useState<TypeRecommendation | null>(null)
  const [busy, setBusy] = useState<'analyse' | 'create' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [manualOpen, setManualOpen] = useState(false)
  const [manualType, setManualType] = useState<string>('Thematic')
  const [duplicate, setDuplicate] = useState<{ match: ReviewSummary; question: string; type: string } | null>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const create = async (question: string, reviewType: string) => {
    setBusy('create')
    setError(null)
    try {
      const created = await literatureReviewApi.create({ question, reviewType })
      // The Scope step marks this type "Recommended"; the review itself does not store it.
      if (rec && rec.recommendedType !== 'Systematic' && created?.id) saveRecommendedType(created.id, rec.recommendedType)
      onCreated(created)
    }
    catch (err) { setError(errorMessage(err, 'The review could not be created.')) }
    finally { setBusy(null) }
  }

  /** The one place a review is created from. Systematic opens its own module; a near-duplicate asks first. */
  const submit = (question: string, type: string, skipDuplicateCheck = false) => {
    if (type === 'Systematic' || type === SYSTEMATIC) { navigate('/app/systematic-review'); return }
    if (!skipDuplicateCheck) {
      const match = findSimilarReview(question, existing)
      if (match) { setDuplicate({ match, question, type }); return }
    }
    setDuplicate(null)
    void create(question, type)
  }

  const analyse = async () => {
    setBusy('analyse')
    setError(null)
    try { setRec(await literatureReviewApi.recommendType(input)) }
    catch {
      // Neutral: nothing is said about the topic or its evidence. The text stays; the type can be chosen by hand.
      setRec(null)
      setManualOpen(true)
      setError('A suggestion is not available right now.')
    } finally { setBusy(null) }
  }

  const onSubmitA = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = input.trim()
    if (trimmed.length === 0) { setError('Enter your research topic or question.'); inputRef.current?.focus(); return }
    if (trimmed.length < 3) { setError('Enter at least 3 characters for your research topic or question.'); inputRef.current?.focus(); return }
    if (manualOpen) submit(trimmed, manualType)
    else void analyse()
  }

  if (rec) {
    return (
      <ResultCard
        key={rec.reasonPlainLanguage + input}
        input={input}
        rec={rec}
        busy={busy === 'create'}
        error={error}
        duplicate={duplicate}
        onEdit={() => { setRec(null); setError(null); setDuplicate(null); setTimeout(() => inputRef.current?.focus(), 0) }}
        onSubmit={(q, t) => submit(q, t)}
        onCreateAnyway={() => duplicate && submit(duplicate.question, duplicate.type, true)}
        onOpenExisting={onOpenExisting}
      />
    )
  }

  const analysing = busy === 'analyse'
  return (
    <form onSubmit={onSubmitA} className="mb-5 space-y-3 rounded-xl border border-slate-200 p-4" noValidate aria-label="New literature review">
      <div>
        <label htmlFor="lr-new-question" className="block text-[14px] font-medium text-slate-900">Research question or topic</label>
        <textarea id="lr-new-question" ref={inputRef} rows={2} value={input} maxLength={1000} autoFocus disabled={analysing}
          aria-describedby="lr-new-help"
          onChange={e => { setInput(e.target.value); setError(null); setDuplicate(null) }}
          placeholder="Type your topic or question"
          className={cn(inputClass, 'mt-1 placeholder:text-slate-600')} />
        <p id="lr-new-help" className="mt-1 text-[13px] text-slate-700">
          Topic: Employee performance in public sector institutions in South Africa<br />
          Question: How does social media use relate to anxiety in adolescents?
        </p>
      </div>

      {manualOpen ? (
        <div>
          <label htmlFor="lr-new-type" className="block text-[14px] font-medium text-slate-900">Type of review</label>
          <select id="lr-new-type" value={manualType}
            onChange={e => { if (e.target.value === SYSTEMATIC) navigate('/app/systematic-review'); else setManualType(e.target.value) }}
            className={inputClass + ' mt-1 max-w-sm'}>
            {MANUAL_TYPES.map(t => <option key={t} value={t}>{REVIEW_TYPE_LABELS[t]}</option>)}
            <option value={SYSTEMATIC}>Systematic review (opens Systematic Review)</option>
          </select>
        </div>
      ) : null}

      {analysing ? <p role="status" className="text-[14px] text-slate-800">Choosing the best review type…</p> : null}
      {error ? (
        <Notice tone={error === 'A suggestion is not available right now.' ? 'info' : 'error'}>
          {error}{' '}
          {error === 'A suggestion is not available right now.' ? (
            <>Choose the type yourself, or <button type="button" onClick={() => void analyse()} className={btn.link}>try again</button>.</>
          ) : null}
        </Notice>
      ) : null}
      {duplicate ? (
        <DuplicateNotice match={duplicate.match} busy={busy === 'create'} onOpen={onOpenExisting} onCreateAnyway={() => submit(duplicate.question, duplicate.type, true)} />
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy !== null} className={btn.primary}>
          {analysing ? 'Analysing…' : busy === 'create' ? 'Creating…' : manualOpen ? 'Create review' : 'Suggest review type'}
        </button>
        <button type="button" aria-expanded={manualOpen} onClick={() => setManualOpen(v => !v)} className={btn.link}>
          {manualOpen ? 'Get a suggestion instead' : 'Choose type manually'}
        </button>
        {onCancel ? <button type="button" onClick={onCancel} className="text-[14px] text-slate-700 underline outline-none hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-purple-accent/40 rounded">Cancel</button> : null}
      </div>
    </form>
  )
}

function DuplicateNotice({ match, busy, onOpen, onCreateAnyway }: {
  match: ReviewSummary; busy: boolean; onOpen?: (r: ReviewSummary) => void; onCreateAnyway: () => void
}) {
  return (
    <Notice tone="warning" role="alert">
      <p className="font-medium">You already have a review on this topic.</p>
      <p className="mt-0.5">“{match.title}”. Open it or create a new one?</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {onOpen ? <button type="button" className={btn.small} onClick={() => onOpen(match)}>Open existing review</button> : null}
        <button type="button" disabled={busy} className={btn.small} onClick={onCreateAnyway}>{busy ? 'Creating…' : 'Create a new one'}</button>
      </div>
    </Notice>
  )
}

function ResultCard({ input, rec, busy, error, duplicate, onEdit, onSubmit, onCreateAnyway, onOpenExisting }: {
  input: string; rec: TypeRecommendation; busy: boolean; error: string | null
  duplicate: { match: ReviewSummary } | null
  onEdit: () => void; onSubmit: (question: string, type: string) => void; onCreateAnyway: () => void
  onOpenExisting?: (r: ReviewSummary) => void
}) {
  const headingId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const cardRef = useRef<HTMLElement>(null)
  const isTopic = rec.questionSuitability === 'topic'
  const wordings: { label: string; text: string }[] = []
  for (const [label, text] of [['Suggested', isTopic ? rec.suggestedQuestion : null], ['Another wording', isTopic ? rec.alternativeQuestion : null], ['My wording', input.trim()]] as const) {
    if (text && text.trim() && !wordings.some(w => w.text === text)) wordings.push({ label, text })
  }
  const [question, setQuestion] = useState(wordings[0]?.text ?? input.trim())
  const [type, setType] = useState<string>(rec.recommendedType)
  // Low confidence: one clarifying answer (or choosing a type) comes before anything is created.
  const [answered, setAnswered] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const needsAnswer = rec.confidenceLabel === 'Low' && rec.clarifyingQuestion !== null && !answered

  const options = [
    { type: rec.recommendedType as string, recommended: true, hint: REVIEW_TYPE_HINTS[rec.recommendedType] ?? rec.reasonPlainLanguage },
    ...(rec.alternativeType && rec.alternativeType !== rec.recommendedType
      ? [{ type: rec.alternativeType, recommended: false, hint: alternativeHint(rec) }]
      : []),
  ]

  useEffect(() => {
    // Bring the card to the top of the visible area (scroll-mt keeps it clear of the page header), then move focus without a second scroll.
    cardRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
    headingRef.current?.focus({ preventScroll: true })
  }, [])

  const choose = (t: string) => { setType(t); setAnswered(true) }

  return (
    <div className="mb-5 space-y-3">
      <p className="text-[14px] text-slate-800">
        <span className="font-medium text-slate-900">Topic:</span> <span className="[overflow-wrap:anywhere]">{input.trim()}</span>{' '}
        <button type="button" onClick={onEdit} className={btn.link}>Edit</button>
      </p>

      <section ref={cardRef} role="region" aria-labelledby={headingId} className="scroll-mt-20 rounded-xl border border-purple-accent/40 bg-white">
        <div className="space-y-4 p-4">
          <div>
            <h3 id={headingId} ref={headingRef} tabIndex={-1} className="text-[16px] font-semibold text-slate-900 outline-none">Recommended: {typeLabel(rec.recommendedType)}</h3>
            <p className="mt-0.5 text-[14px] text-slate-800">{rec.reasonPlainLanguage}</p>
          </div>

          {needsAnswer ? (
            <fieldset className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <legend className="px-1 text-[14px] font-medium text-slate-900">{rec.clarifyingQuestion}</legend>
              <div className="mt-1 flex flex-wrap gap-2">
                <button type="button" className={btn.secondary} onClick={() => choose('Thematic')}>Compare what studies found</button>
                <button type="button" className={btn.secondary} onClick={() => choose('Scoping')}>Map what kinds of studies exist</button>
              </div>
            </fieldset>
          ) : null}

          <div>
            <label htmlFor={`${headingId}-q`} className="block text-[14px] font-medium text-slate-900">Your question</label>
            {isTopic && rec.suggestedQuestion ? <p className="text-[13px] text-slate-700">You entered a topic. This question keeps what you wrote; edit it as you like.</p> : null}
            <textarea id={`${headingId}-q`} rows={2} value={question} maxLength={1000} onChange={e => setQuestion(e.target.value)} className={inputClass + ' mt-1'} />
            {wordings.length > 1 ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5" role="group" aria-label="Try another wording">
                <span className="text-[13px] text-slate-700">Try another wording:</span>
                {wordings.map(w => (
                  <button key={w.text} type="button" aria-pressed={question === w.text} onClick={() => setQuestion(w.text)} title={w.text}
                    className={cn('rounded-full border px-2.5 py-0.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
                      question === w.text ? 'border-purple-accent bg-purple-tint text-purple-text' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50')}>
                    {w.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <fieldset>
            <legend className="text-[14px] font-medium text-slate-900">Type of review</legend>
            <div role="radiogroup" aria-label="Type of review" className="mt-1.5 grid gap-2 sm:grid-cols-2">
              {options.map(o => (
                <label key={o.type} className={cn('flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 focus-within:ring-2 focus-within:ring-purple-accent/40',
                  type === o.type ? 'border-purple-accent bg-purple-tint/40' : 'border-slate-300 bg-white hover:bg-slate-50')}>
                  <input type="radio" name={`${headingId}-type`} value={o.type} checked={type === o.type} onChange={() => choose(o.type)} className="mt-1 accent-purple-accent" />
                  <span>
                    <span className="block text-[14px] font-medium text-slate-900">{typeLabel(o.type)}{o.recommended ? <span className="ml-1.5 text-[12px] font-normal text-slate-700">(recommended)</span> : null}</span>
                    <span className="block text-[13px] text-slate-700">{o.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <button type="button" aria-expanded={detailsOpen} onClick={() => setDetailsOpen(v => !v)} className="text-[14px] font-medium text-slate-900 underline outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 rounded">
              {detailsOpen ? 'Hide' : 'Show'} what this review will do
            </button>
            {detailsOpen ? <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[14px] text-slate-800">{rec.whatItWillDo.map(w => <li key={w}>{w}</li>)}</ul> : null}
          </div>

          {rec.caution ? <p className="text-[14px] text-amber-900">{rec.caution}</p> : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
          {duplicate ? <DuplicateNotice match={duplicate.match} busy={busy} onOpen={onOpenExisting} onCreateAnyway={onCreateAnyway} /> : null}
        </div>

        <div className="sticky bottom-0 flex items-center gap-4 rounded-b-xl border-t border-slate-200 bg-white px-4 py-3">
          <button type="button" disabled={busy || needsAnswer || question.trim().length < 3} onClick={() => onSubmit(question.trim(), type)} className={btn.primary}>
            {busy ? 'Creating…' : type === 'Systematic' ? 'Open Systematic Review' : 'Create review'}
          </button>
          <button type="button" onClick={onEdit} className={btn.link}>Back</button>
        </div>
      </section>
    </div>
  )
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
function alternativeHint(rec: TypeRecommendation): string {
  const c = rec.alternativeCondition?.trim()
  if (!c) return REVIEW_TYPE_HINTS[rec.alternativeType ?? ''] ?? ''
  return /^choose this/i.test(c) ? capitalise(c) : `Choose this if ${c}`
}
