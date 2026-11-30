import { useEffect, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import toast from 'react-hot-toast'
import { ArrowDown, ArrowUp, Loader2, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import { systematicReviewApi } from '../../../api/systematicReview'
import { removalWarning } from '../../../lib/extractionAids'
import type { ExtractionVariable, ExtractionVariableImpact, SuggestedExtractionVariable } from '../../../types/systematicReview'
import ConfirmActionModal from '../../app/ConfirmActionModal'
import { Notice } from '../../literatureReview/ui'
import { btn, inputClass } from '../../literatureReview/styles'

const apiMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? fallback

// Reviews already offered suggestions in this tab, so coming back to the step does not ask the model again.
const suggested = new Set<string>()

/**
 * The columns of the table. Each variable has a name the model reads for, an optional description (unit, format, time point) that is
 * sent with it, and an Outcome flag: outcomes are the rows Evidence Grading rates. Nothing is added without the student choosing it,
 * and removing one says what goes with it.
 */
export function VariablesPanel({ reviewId, variables, hasStudies, locked, onChanged }: {
  reviewId: string
  variables: ExtractionVariable[]
  hasStudies: boolean
  /** True while a run is reading: the columns do not change under it. */
  locked: boolean
  onChanged: () => Promise<void> | void
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<SuggestedExtractionVariable[]>([])
  const [suggesting, setSuggesting] = useState(false)
  const [editing, setEditing] = useState<{ id: string; name: string; description: string } | null>(null)
  const [removing, setRemoving] = useState<{ variable: ExtractionVariable; impact: ExtractionVariableImpact } | null>(null)
  const [clearing, setClearing] = useState(false)

  const guard = async (action: () => Promise<unknown>, failure: string) => {
    setBusy(true)
    setError(null)
    try { await action(); await onChanged(); return true } catch (err) { setError(apiMessage(err, failure)); return false } finally { setBusy(false) }
  }

  const fetchSuggestions = async () => {
    setSuggesting(true)
    setError(null)
    try {
      const list = await systematicReviewApi.suggestExtractionVariables(reviewId)
      const have = new Set(variables.map(v => v.name.toLowerCase()))
      setSuggestions(list.filter(s => !have.has(s.name.toLowerCase())))
    } catch {
      setError("Couldn't get suggestions. Add your own below, or try again.")
    } finally { setSuggesting(false) }
  }

  // A new review has no columns yet: offer a starting set (not saved until the student adds them).
  useEffect(() => {
    if (variables.length > 0 || !hasStudies || suggested.has(reviewId)) return
    suggested.add(reviewId)
    void fetchSuggestions()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewId, variables.length, hasStudies])

  const add = async () => {
    const n = name.trim()
    if (!n) return
    const ok = await guard(() => systematicReviewApi.addExtractionVariables(reviewId, [{ name: n, description: description.trim() || null }]),
      "Couldn't add that variable.")
    if (ok) { setName(''); setDescription('') }
  }

  const addSuggestions = async (list: SuggestedExtractionVariable[]) => {
    const ok = await guard(() => systematicReviewApi.addExtractionVariables(reviewId,
      list.map(s => ({ name: s.name, isAiSuggested: true, isOutcome: s.isOutcome }))), "Couldn't add those variables.")
    if (ok) setSuggestions(prev => prev.filter(p => !list.includes(p)))
  }

  const move = (index: number, by: -1 | 1) => {
    const ids = variables.map(v => v.id)
    const target = index + by
    if (target < 0 || target >= ids.length) return
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    void guard(() => systematicReviewApi.reorderExtractionVariables(reviewId, ids), "Couldn't change the order.")
  }

  const askRemove = async (variable: ExtractionVariable) => {
    try {
      setRemoving({ variable, impact: await systematicReviewApi.getExtractionVariableImpact(reviewId, variable.id) })
    } catch {
      setError("Couldn't check what removing this variable would delete. Nothing was removed.")
    }
  }

  const saveEdit = async () => {
    if (!editing || !editing.name.trim()) return
    const ok = await guard(() => systematicReviewApi.updateExtractionVariable(reviewId, editing.id,
      { name: editing.name, description: editing.description }), "Couldn't save that change.")
    if (ok) setEditing(null)
  }

  return (
    <section aria-labelledby="sr-ext-vars" className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 id="sr-ext-vars" className="text-[15px] font-semibold text-slate-900">What to extract</h3>
      <p className="mt-0.5 max-w-3xl text-[13px] text-slate-700">
        Each variable becomes a column that the model reads out of every included study. A description (the unit, the format, the time point)
        is sent with the name and makes the answers consistent. Tick <strong>Outcome</strong> for the results you want graded in Evidence Grading.
      </p>

      {error && <div className="mt-3"><Notice tone="error" role="alert">{error}</Notice></div>}

      {variables.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {variables.map((v, i) => (
            <li key={v.id} className="px-3 py-2">
              {editing?.id === v.id ? (
                <div className="space-y-2">
                  <label className="block text-[13px] font-medium text-slate-900">Name
                    <input className={inputClass + ' mt-1'} value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} />
                  </label>
                  <label className="block text-[13px] font-medium text-slate-900">Description (optional)
                    <input className={inputClass + ' mt-1'} maxLength={300} placeholder="e.g. in weeks, as a number"
                      value={editing.description} onChange={e => setEditing({ ...editing, description: e.target.value })} />
                  </label>
                  <div className="flex gap-2">
                    <button type="button" className={btn.primary} disabled={busy || !editing.name.trim()} onClick={() => void saveEdit()}>Save</button>
                    <button type="button" className={btn.secondary} onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-slate-900">{v.name}</p>
                    {v.description && <p className="text-[13px] text-slate-700">{v.description}</p>}
                  </div>
                  <label className="flex items-center gap-1.5 text-[13px] text-slate-900">
                    <input type="checkbox" checked={v.isOutcome} disabled={locked || busy}
                      onChange={e => void guard(() => systematicReviewApi.updateExtractionVariable(reviewId, v.id, { isOutcome: e.target.checked }), "Couldn't save that change.")} />
                    Outcome <span className="text-slate-700">(graded later)</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <button type="button" className={btn.small} aria-label={`Move ${v.name} up`} disabled={locked || busy || i === 0} onClick={() => move(i, -1)}><ArrowUp size={13} aria-hidden /></button>
                    <button type="button" className={btn.small} aria-label={`Move ${v.name} down`} disabled={locked || busy || i === variables.length - 1} onClick={() => move(i, 1)}><ArrowDown size={13} aria-hidden /></button>
                    <button type="button" className={btn.small} aria-label={`Edit ${v.name}`} disabled={locked || busy}
                      onClick={() => setEditing({ id: v.id, name: v.name, description: v.description ?? '' })}><Pencil size={13} aria-hidden /> Edit</button>
                    <button type="button" className={btn.small} aria-label={`Remove ${v.name}`} disabled={locked || busy} onClick={() => void askRemove(v)}><Trash2 size={13} aria-hidden /> Remove</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {suggestions.length > 0 && (
        <div className="mt-3 rounded-lg border border-purple-accent/30 bg-purple-50/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[14px] font-semibold text-slate-900">Suggested variables</p>
            <div className="flex gap-2">
              <button type="button" className={btn.primary} disabled={busy || locked} onClick={() => void addSuggestions(suggestions)}>Add all {suggestions.length}</button>
              <button type="button" className={btn.secondary} onClick={() => setSuggestions([])}>Dismiss</button>
            </div>
          </div>
          <ul className="mt-2 flex flex-wrap gap-2">
            {suggestions.map(s => (
              <li key={s.name} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white py-1 pl-2.5 pr-1 text-[13px] text-slate-900">
                {s.name}{s.isOutcome && <span className="rounded bg-purple-100 px-1.5 text-[12px] font-medium text-purple-deep">Outcome</span>}
                <button type="button" className={btn.small} aria-label={`Add ${s.name}`} disabled={busy || locked} onClick={() => void addSuggestions([s])}><Plus size={13} aria-hidden /> Add</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <form className="mt-3 grid gap-2 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end" onSubmit={e => { e.preventDefault(); void add() }}>
        <label className="block text-[13px] font-medium text-slate-900">Variable
          <input className={inputClass + ' mt-1'} value={name} placeholder="e.g. Sample size" onChange={e => setName(e.target.value)} disabled={locked} />
        </label>
        <label className="block text-[13px] font-medium text-slate-900">Description (optional)
          <input className={inputClass + ' mt-1'} value={description} maxLength={300} placeholder="e.g. number randomised, not analysed" onChange={e => setDescription(e.target.value)} disabled={locked} />
        </label>
        <button type="submit" className={btn.secondary} disabled={busy || locked || !name.trim()}>
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Plus size={14} aria-hidden />} Add variable
        </button>
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className={btn.secondary} disabled={suggesting || locked || !hasStudies} onClick={() => void fetchSuggestions()}>
          {suggesting ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Sparkles size={14} aria-hidden />} Suggest variables
        </button>
        {variables.length > 0 && !locked && (
          <button type="button" className={btn.link + ' ml-auto text-[13px]'} onClick={() => setClearing(true)}>Remove all variables</button>
        )}
      </div>

      <AnimatePresence>
        {removing && (
          <ConfirmActionModal
            title={`Remove "${removing.variable.name}"?`}
            message={removalWarning(removing.variable.name, removing.impact)}
            confirmLabel="Remove variable"
            onClose={() => setRemoving(null)}
            onConfirm={async () => {
              const id = removing.variable.id
              setRemoving(null)
              await guard(() => systematicReviewApi.deleteExtractionVariable(reviewId, id), "Couldn't remove that variable.")
            }}
          />
        )}
        {clearing && (
          <ConfirmActionModal
            title="Remove all variables?"
            message="This deletes every variable and every value extracted for them, including the ones you edited, and any evidence grading that depends on them. It can't be undone."
            confirmLabel="Remove all"
            onClose={() => setClearing(false)}
            onConfirm={async () => {
              setClearing(false)
              const ok = await guard(() => systematicReviewApi.clearExtractionVariables(reviewId), "Couldn't remove the variables.")
              if (ok) toast.success('Variables removed.')
            }}
          />
        )}
      </AnimatePresence>
    </section>
  )
}
