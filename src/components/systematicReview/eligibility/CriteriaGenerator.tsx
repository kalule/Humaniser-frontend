import { useId, useState } from 'react'
import { Loader2, RefreshCw, Sparkles } from 'lucide-react'
import type { EligibilityCriterion, SuggestedCriterion } from '../../../types/systematicReview'
import { criteriaReplacedBy, criterionTitle, regeneratePlan, type RegenerateMode } from '../../../lib/systematicReviewEligibility'
import { Modal } from '../../ui/Modal'
import { Notice } from '../../literatureReview/ui'
import { btn, inputClass } from '../../literatureReview/styles'

/**
 * Shown only while the review has no criteria: one card at the top of the step, the research question already in it (editable
 * here, for these suggestions only), and the step's single primary button.
 */
export function CriteriaGenerator({ question, busy, error, onGenerate }: {
  question: string
  busy: boolean
  error: string | null
  onGenerate: (question: string) => void
}) {
  const id = useId()
  const [text, setText] = useState(question)
  return (
    <section aria-labelledby={`${id}-title`} className="rounded-xl border border-purple-accent/30 bg-purple-tint/40 p-4 sm:p-5">
      <h3 id={`${id}-title`} className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
        <Sparkles size={16} className="text-purple-accent" aria-hidden /> Start with suggested criteria
      </h3>
      <p className="mt-1 text-[13px] text-slate-800">
        We draft Population, Intervention, Comparator, Outcome and Study Design from your research question. You can edit or delete every one.
      </p>
      <label htmlFor={`${id}-q`} className="mt-3 mb-1 block text-[12px] font-semibold uppercase tracking-wide text-slate-700">Research question</label>
      <textarea
        id={`${id}-q`} rows={3} value={text} onChange={e => setText(e.target.value)} disabled={busy}
        aria-describedby={`${id}-q-help`}
        className={`${inputClass} resize-y`}
      />
      <p id={`${id}-q-help`} className="mt-1 text-[12px] text-slate-600">Edits here shape these suggestions only. Your review's question is not changed.</p>
      {error && <div className="mt-3"><Notice tone="error" role="alert">{error}</Notice></div>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className={btn.primary} disabled={busy || !text.trim()} onClick={() => onGenerate(text.trim())}>
          {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Sparkles size={15} aria-hidden />}
          {busy ? 'Suggesting criteria…' : 'Suggest criteria from your research question'}
        </button>
        <span className="text-[13px] text-slate-700">or use “Add criterion” below to write your own.</span>
      </div>
    </section>
  )
}

/**
 * "Regenerate criteria" when criteria already exist. Fetches fresh suggestions first, then says exactly which criteria would be
 * rewritten before anything changes. Existing criteria stay on screen throughout.
 */
export function RegenerateDialog({ existing, suggestions, loading, error, onConfirm, onClose }: {
  existing: EligibilityCriterion[]
  suggestions: SuggestedCriterion[] | null
  loading: boolean
  error: string | null
  onConfirm: (mode: RegenerateMode) => Promise<void>
  onClose: () => void
}) {
  const [applying, setApplying] = useState<RegenerateMode | null>(null)
  const replaced = suggestions ? criteriaReplacedBy(existing, suggestions) : []
  const keepPlan = suggestions ? regeneratePlan(existing, suggestions, 'keep') : null
  const added = keepPlan ? keepPlan.adds.length + keepPlan.updates.length : 0

  const confirm = async (mode: RegenerateMode) => {
    setApplying(mode)
    try { await onConfirm(mode) } finally { setApplying(null) }
  }

  return (
    <Modal isOpen onClose={() => { if (!applying) onClose() }} title="Regenerate criteria" size="md">
      <div aria-live="polite">
        {loading && <p className="flex items-center gap-2 text-[14px] text-slate-800"><Loader2 size={15} className="animate-spin" aria-hidden /> Drafting new suggestions from your research question…</p>}
        {error && <Notice tone="error" role="alert">{error}</Notice>}
        {suggestions && !loading && (
          <div className="space-y-3 text-[14px] text-slate-900">
            {replaced.length > 0 ? (
              <>
                <p><span className="font-medium">Replace all</span> rewrites {replaced.length === 1 ? 'this criterion' : `these ${replaced.length} criteria`}, including anything you edited:</p>
                <ul className="list-disc space-y-0.5 pl-5">{replaced.map(c => <li key={c.id}>{criterionTitle(c)}</li>)}</ul>
              </>
            ) : <p>None of your criteria would be rewritten.</p>}
            <p>
              <span className="font-medium">Keep my edits and add missing</span>{' '}
              {added > 0 ? `adds ${added === 1 ? '1 criterion' : `${added} criteria`} you don't have yet and leaves the rest alone.` : 'would change nothing: you already have every suggested type.'}
            </p>
            <p className="text-[13px] text-slate-700">You can undo either choice straight afterwards.</p>
          </div>
        )}
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" className={btn.secondary} onClick={onClose} disabled={!!applying}>Cancel</button>
        <button type="button" className={btn.secondary} disabled={!suggestions || loading || !!applying || added === 0} onClick={() => void confirm('keep')}>
          {applying === 'keep' && <Loader2 size={14} className="animate-spin" aria-hidden />} Keep my edits and add missing
        </button>
        <button type="button" className={btn.primary} disabled={!suggestions || loading || !!applying} onClick={() => void confirm('replace')}>
          {applying === 'replace' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />} Replace all
        </button>
      </div>
    </Modal>
  )
}
