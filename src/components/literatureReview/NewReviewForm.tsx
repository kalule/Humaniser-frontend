import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { literatureReviewApi } from '../../api/literatureReview'
import { errorMessage, REVIEW_TYPE_LABELS, typeLabel, type Review, type TypeRecommendation } from '../../lib/literatureReview'
import { Notice } from './ui'
import { btn, inputClass } from './styles'

const RECOMMEND = ''
const SYSTEMATIC = '__systematic'
// Offered here: narrative (thematic), scoping, integrative and the thesis chapter. Systematic opens its own module.
const MANUAL_TYPES = ['Thematic', 'Scoping', 'Integrative', 'ThesisChapter'] as const

/**
 * Create a literature review. "Recommend for me" (the default) analyses the topic first and shows the recommendation inline;
 * choosing a type creates the review straight away. The review stores the chosen type and question; nothing changes the type later
 * unless the student does.
 */
export function NewReviewForm({ onCreated, onCancel }: { onCreated: (r: Review) => void; onCancel: () => void }) {
  const navigate = useNavigate()
  const [input, setInput] = useState('')
  const [choice, setChoice] = useState<string>(RECOMMEND)
  const [busy, setBusy] = useState<'analyse' | 'create' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [rec, setRec] = useState<TypeRecommendation | null>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const selectRef = useRef<HTMLSelectElement>(null)

  const create = async (question: string, reviewType: string) => {
    setBusy('create')
    setError(null)
    try { onCreated(await literatureReviewApi.create({ question, reviewType })) }
    catch (err) { setError(errorMessage(err, 'The review could not be created.')) }
    finally { setBusy(null) }
  }

  const analyse = async () => {
    setBusy('analyse')
    setError(null)
    setNotice(null)
    try { setRec(await literatureReviewApi.recommendType(input)) }
    catch {
      // Neutral: the recommendation is unavailable, nothing is said about the topic or its evidence.
      setRec(null)
      setChoice('Thematic')
      setNotice('A suggestion is not available right now. Choose the type of review yourself.')
      selectRef.current?.focus()
    } finally { setBusy(null) }
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (input.trim().length < 3) { setError('Enter your research topic or question.'); inputRef.current?.focus(); return }
    if (choice === RECOMMEND) void analyse()
    else void create(input, choice)
  }

  const onChoice = (value: string) => {
    if (value === SYSTEMATIC) { navigate('/app/systematic-review'); return }
    setChoice(value)
    setNotice(null)
  }

  return (
    <div className="mb-5 space-y-3">
      <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 p-4" noValidate aria-labelledby="lr-new-heading">
        <div>
          <h2 id="lr-new-heading" className="text-[16px] font-semibold text-slate-900">Create literature review</h2>
          <p className="mt-0.5 text-[14px] text-slate-700">Enter your research topic or question. Humaniser will suggest the most suitable review type.</p>
        </div>
        <div>
          <label htmlFor="lr-new-question" className="block text-[14px] font-medium text-slate-900">Research question or topic</label>
          <textarea id="lr-new-question" ref={inputRef} rows={2} value={input} maxLength={1000} autoFocus
            onChange={e => { setInput(e.target.value); setRec(null) }}
            placeholder={'Topic: Employee performance in public sector institutions in South Africa\nQuestion: How does social media use relate to anxiety in adolescents?'}
            className={inputClass + ' mt-1'} />
        </div>
        <div>
          <label htmlFor="lr-new-type" className="block text-[14px] font-medium text-slate-900">Type of review</label>
          <select id="lr-new-type" ref={selectRef} value={choice} onChange={e => onChoice(e.target.value)} className={inputClass + ' mt-1 max-w-sm'}>
            <option value={RECOMMEND}>Recommend for me</option>
            {MANUAL_TYPES.map(t => <option key={t} value={t}>{REVIEW_TYPE_LABELS[t]}</option>)}
            <option value={SYSTEMATIC}>Systematic review (opens Systematic Review)</option>
          </select>
        </div>
        {notice ? <Notice tone="info">{notice}</Notice> : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div className="flex gap-2">
          <button type="submit" disabled={busy !== null} className={rec ? btn.secondary : btn.primary}>
            {busy === 'analyse' ? 'Analysing…' : busy === 'create' && !rec ? 'Creating…' : choice === RECOMMEND ? 'Analyse topic' : 'Create review'}
          </button>
          <button type="button" onClick={onCancel} className={btn.secondary}>Cancel</button>
        </div>
      </form>

      {rec ? (
        <RecommendationPanel
          key={rec.reasonPlainLanguage + input}
          input={input}
          rec={rec}
          busy={busy === 'create'}
          onUse={(question, type) => type === 'Systematic' ? navigate('/app/systematic-review') : void create(question, type)}
          onChooseAnother={() => { setRec(null); setChoice('Thematic'); setTimeout(() => selectRef.current?.focus(), 0) }}
          onEditQuestion={() => { setRec(null); setTimeout(() => inputRef.current?.focus(), 0) }}
        />
      ) : null}
    </div>
  )
}

function RecommendationPanel({ input, rec, busy, onUse, onChooseAnother, onEditQuestion }: {
  input: string; rec: TypeRecommendation; busy: boolean
  onUse: (question: string, type: string) => void; onChooseAnother: () => void; onEditQuestion: () => void
}) {
  const headingId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const isTopic = rec.questionSuitability === 'topic'
  const [question, setQuestion] = useState(isTopic && rec.suggestedQuestion ? rec.suggestedQuestion : input.trim())
  const [showAlternative, setShowAlternative] = useState(false)
  // Low confidence: one clarifying answer picks the type before anything is created.
  const [clarified, setClarified] = useState<string | null>(null)
  const type = clarified ?? rec.recommendedType
  const needsAnswer = rec.confidenceLabel === 'Low' && rec.clarifyingQuestion !== null && clarified === null

  useEffect(() => { headingRef.current?.focus() }, [])

  return (
    <section role="region" aria-labelledby={headingId} aria-live="polite" className="space-y-3 rounded-xl border border-purple-accent/40 bg-purple-tint/20 p-4">
      <div>
        <p className="text-[12px] font-medium uppercase tracking-wide text-slate-600">Recommended</p>
        <h3 id={headingId} ref={headingRef} tabIndex={-1} className="text-[16px] font-semibold text-slate-900 outline-none">{typeLabel(type)}</h3>
        <p className="mt-0.5 text-[14px] text-slate-800">{clarified ? 'Based on your answer.' : rec.reasonPlainLanguage}</p>
      </div>

      {needsAnswer ? (
        <fieldset className="rounded-lg border border-slate-200 bg-white p-3">
          <legend className="px-1 text-[14px] font-medium text-slate-900">{rec.clarifyingQuestion}</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            <button type="button" className={btn.secondary} onClick={() => setClarified('Thematic')}>Compare what studies found</button>
            <button type="button" className={btn.secondary} onClick={() => setClarified('Scoping')}>Map what kinds of studies exist</button>
          </div>
        </fieldset>
      ) : null}

      <div>
        <label htmlFor={`${headingId}-q`} className="block text-[14px] font-medium text-slate-900">Your question</label>
        {isTopic && rec.suggestedQuestion ? (
          <p className="text-[13px] text-slate-600">You entered a topic. Here is a research question that keeps what you wrote; edit it as you like.</p>
        ) : null}
        <textarea id={`${headingId}-q`} rows={2} value={question} maxLength={1000} onChange={e => setQuestion(e.target.value)} className={inputClass + ' mt-1'} />
        {isTopic && rec.alternativeQuestion ? (
          showAlternative ? (
            <div className="mt-1.5 rounded-lg border border-slate-200 bg-white p-2.5 text-[13px] text-slate-800">
              <p>{rec.alternativeQuestion}</p>
              <button type="button" className={btn.link + ' mt-1 text-[13px]'} onClick={() => setQuestion(rec.alternativeQuestion!)}>Use this question</button>
            </div>
          ) : (
            <button type="button" className={btn.link + ' mt-1 text-[13px]'} onClick={() => setShowAlternative(true)}>Show another question</button>
          )
        ) : null}
      </div>

      <div>
        <p className="text-[14px] font-medium text-slate-900">What this review will do</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[14px] text-slate-800">{rec.whatItWillDo.map(w => <li key={w}>{w}</li>)}</ul>
      </div>

      {rec.caution ? <p className="text-[14px] text-amber-900">{rec.caution}</p> : null}
      {rec.alternativeType && !clarified ? (
        <p className="text-[14px] text-slate-800">Alternative: {typeLabel(rec.alternativeType)} – {rec.alternativeCondition}</p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || needsAnswer || question.trim().length < 3} onClick={() => onUse(question, type)} className={btn.primary}>
          {busy ? 'Creating…' : type === 'Systematic' ? 'Open Systematic Review' : 'Use this recommendation'}
        </button>
        <button type="button" onClick={onChooseAnother} className={btn.secondary}>Choose another type</button>
        <button type="button" onClick={onEditQuestion} className={btn.secondary}>Edit question</button>
      </div>

      <details className="text-[13px] text-slate-700">
        <summary className="cursor-pointer font-medium text-slate-800">Advanced details</summary>
        <dl className="mt-2 space-y-1.5">
          <div><dt className="inline font-medium">Confidence: </dt><dd className="inline">{rec.confidenceLabel}</dd></div>
          {rec.limitations.length > 0 ? (
            <div><dt className="font-medium">Limitations</dt><dd><ul className="list-disc pl-5">{rec.limitations.map(l => <li key={l}>{l}</li>)}</ul></dd></div>
          ) : null}
          {rec.keywords.length > 0 ? <div><dt className="inline font-medium">Search keywords: </dt><dd className="inline">{rec.keywords.join(', ')}</dd></div> : null}
        </dl>
      </details>
    </section>
  )
}
