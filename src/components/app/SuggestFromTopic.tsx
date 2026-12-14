import { useState } from 'react'
import { AlertTriangle, Loader2, Lightbulb } from 'lucide-react'
import { researchApi, type MethodologySuggestion, type MethodologySuggestionRequest } from '../../api/research'

/**
 * "Suggest from my topic" in the proposal setup dialog. Asks the backend for suggestions for the blank fields and
 * hands them to the dialog, which fills only fields that are still blank. The panel shows why, how sure, and any
 * warnings about what the student already chose.
 */
export function SuggestFromTopic({ request, onSuggestion }: {
  request: MethodologySuggestionRequest
  onSuggestion: (suggestion: MethodologySuggestion) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<MethodologySuggestion | null>(null)
  const canAsk = request.title.trim().length > 0 && !busy

  const ask = async () => {
    if (!canAsk) return
    setBusy(true)
    setError(null)
    try {
      const suggestion = await researchApi.suggestMethodology(request)
      setResult(suggestion)
      onSuggestion(suggestion)
    } catch (e) {
      const message = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      setError(message ?? 'Could not get a suggestion right now. You can still choose yourself.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3.5">
      <div className="flex items-center gap-3">
        <p className="flex-1 text-[12px] text-slate-600">
          Not sure? Get a suggestion from your topic. It fills only the fields you left blank, and you can change anything.
        </p>
        <button type="button" onClick={ask} disabled={!canAsk}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-[12px] font-semibold text-violet-700 hover:bg-violet-50 disabled:opacity-60">
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Lightbulb size={13} />}
          {busy ? 'Suggesting…' : result ? 'Suggest again' : 'Suggest from my topic'}
        </button>
      </div>

      {error && <p role="alert" className="mt-2 text-[12px] text-red-600">{error}</p>}

      {result && (
        <div className="mt-3 border-t border-violet-200 pt-3 text-[12px] text-slate-600 space-y-1.5" aria-live="polite">
          <p>
            <span className="font-semibold text-slate-800">Why: </span>{result.rationale}
            <span className="ml-1 text-slate-500">({result.confidence.toLowerCase()} confidence)</span>
          </p>
          {result.methodologySubType && (
            <p><span className="font-semibold text-slate-800">Suggested design: </span>{result.methodologySubType}</p>
          )}
          {result.hasHumanParticipants !== null && (
            <p>
              <span className="font-semibold text-slate-800">People taking part: </span>
              {result.hasHumanParticipants ? 'Yes, so the proposal will plan for ethics approval and consent.' : 'No participants are recruited.'}
            </p>
          )}
          {result.warnings.length > 0 && (
            <ul className="space-y-1 pt-1">
              {result.warnings.map(w => (
                <li key={w} className="flex gap-1.5 text-amber-800">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

/** Small marker beside a field the suggestion filled, until the student changes it. */
export function SuggestedMark() {
  return <span className="ml-1.5 rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 align-middle">Suggested</span>
}
