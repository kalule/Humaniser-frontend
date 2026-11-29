import { useId, useState } from 'react'
import { CheckCircle2, Loader2, RefreshCw, Sparkles } from 'lucide-react'
import type { MethodologyRecommendation } from '../../lib/methodologyRecommendation'

interface Props {
  suggestion: MethodologyRecommendation | null
  /** The approach the student has confirmed, if any. */
  confirmed?: string
  loading: boolean
  error: boolean
  /** The title/topic/location changed after this suggestion was made. */
  stale: boolean
  onAccept: (approach: string) => void
  onRerun: (clarificationAnswer?: string) => void
}

const btnSecondary = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent focus-visible:ring-offset-2'

/**
 * Compact AI suggestion line for the Methodology Type step. The three approach cards are the choice; this
 * only says what the AI would pick and why. It never changes the confirmed approach by itself.
 */
export function MethodologySuggestion({ suggestion, confirmed, loading, error, stale, onAccept, onRerun }: Props) {
  const [showWhy, setShowWhy] = useState(false)
  const whyId = useId()
  const matches = !!suggestion && !!confirmed && confirmed === suggestion.approach
  const canAccept = !!suggestion && suggestion.approach !== 'Undetermined' && !matches
  const design = suggestion?.design && suggestion.design !== 'Unspecified' ? suggestion.design : null
  const basis = suggestion?.confidenceReason?.trim()

  return (
    <section aria-label="AI suggestion" className="mb-4 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Sparkles size={14} className="text-purple-accent shrink-0" aria-hidden="true" />
        {loading && (
          <p role="status" className="flex items-center gap-2">
            <Loader2 size={13} className="animate-spin" aria-hidden="true" /> Reviewing the saved title and context…
          </p>
        )}
        {!loading && suggestion && (
          <p>
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>AI suggestion: {suggestion.approach}</span>
            {basis && <> · {suggestion.confidence} confidence</>}
          </p>
        )}
        {!loading && suggestion && (
          <button
            type="button"
            aria-expanded={showWhy}
            aria-controls={whyId}
            onClick={() => setShowWhy(v => !v)}
            className="font-semibold underline underline-offset-2 text-purple-text rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent focus-visible:ring-offset-2"
          >
            Why this suggestion?
          </button>
        )}
        <button
          type="button"
          onClick={() => onRerun()}
          disabled={loading}
          title="Ask the AI to look at your title and context again. Your confirmed approach stays as it is."
          className={`${btnSecondary} ml-auto inline-flex items-center gap-1.5 disabled:opacity-60`}
        >
          <RefreshCw size={12} aria-hidden="true" /> {suggestion ? 'Re-run suggestion' : 'Try again'}
        </button>
      </div>

      {!loading && suggestion && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 pl-[22px]">
          {design && <p>Suggested design: {design}</p>}
          {matches && (
            <p className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--color-green-text)' }}>
              <CheckCircle2 size={15} aria-hidden="true" /> Confirmed: {confirmed}
            </p>
          )}
          {confirmed && !matches && suggestion.approach !== 'Undetermined' && (
            <p role="note">Suggestion differs from your confirmed approach ({confirmed}). Your choice is what's saved.</p>
          )}
          {canAccept && <button type="button" onClick={() => onAccept(suggestion.approach)} className={btnSecondary}>Accept suggestion</button>}
        </div>
      )}

      {showWhy && !loading && suggestion && (
        <div id={whyId} className="mt-3 ml-[22px] border-l-2 border-slate-200 pl-3 text-[12px] leading-relaxed">
          <p>{suggestion.rationale}</p>
          {basis && <p className="mt-1"><b>Confidence basis:</b> {basis}</p>}
          {suggestion.signals.length > 0 && <p className="mt-1"><b>Signals:</b> {suggestion.signals.join(', ')}</p>}
          {suggestion.assumptions.length > 0 && <p className="mt-1"><b>Assumptions:</b> {suggestion.assumptions.join(' ')}</p>}
          {suggestion.missingInformation.length > 0 && <p className="mt-1"><b>Missing:</b> {suggestion.missingInformation.join('; ')}.</p>}
          {suggestion.alternative && <p className="mt-1"><b>Alternative:</b> {suggestion.alternative}</p>}
        </div>
      )}

      {!loading && suggestion?.clarificationQuestion && (
        <div className="mt-3 ml-[22px] rounded-lg border border-slate-200 bg-white p-2.5">
          <p className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>{suggestion.clarificationQuestion}</p>
          {suggestion.clarificationOptions && suggestion.clarificationOptions.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {suggestion.clarificationOptions.map(option => (
                <button key={option} type="button" onClick={() => onRerun(option)} className={btnSecondary}>{option}</button>
              ))}
            </div>
          )}
        </div>
      )}

      {stale && !loading && suggestion && (
        <p className="mt-2 pl-[22px] text-[12px]" style={{ color: 'var(--color-amber-text)' }}>
          Your title or context changed after this suggestion. Re-run it; your confirmed approach stays as it is.
        </p>
      )}
      {!loading && error && <p role="alert" className="mt-2 pl-[22px] text-[12px] text-red-700">Suggestion unavailable. Choose an approach below.</p>}
    </section>
  )
}
