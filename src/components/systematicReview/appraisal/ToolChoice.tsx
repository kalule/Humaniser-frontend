import { useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { systematicReviewApi } from '../../../api/systematicReview'
import { clearWarning } from '../../../lib/appraisalAids'
import { APPRAISAL_TOOLS } from '../../../lib/appraisalTools'
import type { AppraisalClearImpact, RiskOfBiasTool } from '../../../types/systematicReview'
import ConfirmActionModal from '../../app/ConfirmActionModal'
import { Notice } from '../../literatureReview/ui'

const apiMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? fallback

const TOOLS: RiskOfBiasTool[] = ['RobTwo', 'RobinsI', 'JbiCrossSectional', 'CaspQualitative', 'Mmat']

/**
 * Which appraisal tool the review uses. It can be changed freely until ratings exist; after that, changing it deletes the ratings, so
 * the choice goes through a confirmation that says what is lost. The studies' designs suggest a tool and that sentence stays beside the choice.
 */
export function ToolChoice({ reviewId, tool, note, mismatch, hasRatings, locked, onChanged }: {
  reviewId: string
  tool: RiskOfBiasTool
  note: string | null | undefined
  mismatch: string | null | undefined
  hasRatings: boolean
  /** True while a run is reading: the tool does not change under it. */
  locked: boolean
  onChanged: () => Promise<void> | void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<{ to: RiskOfBiasTool; impact: AppraisalClearImpact } | null>(null)

  const change = async (to: RiskOfBiasTool, clear: boolean) => {
    setBusy(true)
    setError(null)
    try {
      if (clear) await systematicReviewApi.clearAppraisal(reviewId)
      await systematicReviewApi.setRiskOfBiasTool(reviewId, to)
      await onChanged()
    } catch (err) {
      setError(apiMessage(err, "Couldn't change the tool. Nothing was changed."))
    } finally { setBusy(false) }
  }

  const choose = async (to: RiskOfBiasTool) => {
    if (to === tool) return
    if (!hasRatings) { await change(to, false); return }
    try {
      setPending({ to, impact: await systematicReviewApi.getAppraisalClearImpact(reviewId) })
    } catch {
      setError("Couldn't check what changing the tool would delete. Nothing was changed.")
    }
  }

  return (
    <section aria-labelledby="sr-app-tool" className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 id="sr-app-tool" className="text-[15px] font-semibold text-slate-900">Appraisal tool</h3>
      <fieldset className="mt-2" disabled={busy || locked}>
        <legend className="sr-only">Appraisal tool</legend>
        <div className="space-y-1">
          {TOOLS.map(id => {
            const t = APPRAISAL_TOOLS[id]
            return (
              <label key={id} className="flex items-start gap-2 text-[14px] text-slate-900">
                <input type="radio" name="appraisal-tool" className="mt-1" checked={tool === id} onChange={() => void choose(id)} />
                <span><span className="font-medium">{t.name}</span> <span className="text-slate-700">· for {t.fitsFor}, {t.domains} domains</span></span>
              </label>
            )
          })}
        </div>
      </fieldset>
      {hasRatings && <p className="mt-2 text-[13px] text-slate-700">Ratings exist, so changing the tool deletes them first. You will be asked to confirm.</p>}
      {note && <p className="mt-2 text-[13px] text-slate-800">{note}</p>}
      {mismatch && <div className="mt-2"><Notice tone="warning">{mismatch}</Notice></div>}
      {error && <div className="mt-2"><Notice tone="error" role="alert">{error}</Notice></div>}

      <AnimatePresence>
        {pending && (
          <ConfirmActionModal
            title={`Change to ${APPRAISAL_TOOLS[pending.to].name}?`}
            message={clearWarning(pending.impact)}
            confirmLabel="Delete ratings and change tool"
            onClose={() => setPending(null)}
            onConfirm={async () => { const to = pending.to; setPending(null); await change(to, true) }}
          />
        )}
      </AnimatePresence>
    </section>
  )
}
