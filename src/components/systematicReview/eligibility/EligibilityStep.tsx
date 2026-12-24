import { useCallback, useEffect, useId, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { AlertTriangle, ChevronDown, Loader2, Plus, RefreshCw } from 'lucide-react'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { systematicReviewApi } from '../../../api/systematicReview'
import type {
  CriterionType, EligibilityCriterion, SourceAvailability, SuggestedCriterion, SystematicReviewDetail,
} from '../../../types/systematicReview'
import {
  PRESET_CRITERIA, criteriaWarnings, criterionTitle, defaultSearchStringUse, missingCriterionTypes, regeneratePlan,
  screenedRecordCount, type RegenerateMode,
} from '../../../lib/systematicReviewEligibility'
import { Modal } from '../../ui/Modal'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'
import { useSaveTracker } from '../saveTracker'
import { CriterionCard } from './CriterionCard'
import { CriteriaGenerator, RegenerateDialog } from './CriteriaGenerator'
import { applyPlan } from './criteriaWriter'
import { SourcesFiltersPanel } from './SourcesFiltersPanel'
import { ProtocolLockPanel } from './ProtocolLockPanel'

const SUGGEST_ERROR = "Couldn't suggest criteria just now. Try again, or add criteria yourself."

function undoToast(message: string, undo: () => Promise<void>) {
  toast(t => (
    <span className="flex items-center gap-3 text-[14px]">
      {message}
      <button
        type="button"
        onClick={() => { toast.dismiss(t.id); void undo().then(() => toast.success('Undone.')).catch(() => toast.error("Couldn't undo. Please check your criteria.")) }}
        className="rounded font-semibold text-purple-deep underline outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"
      >
        Undo
      </button>
    </span>
  ), { duration: 10_000 })
}

/** "Add criterion": only the types the review does not have yet, common non-PICO criteria, and Custom. */
function AddCriterionMenu({ criteria, disabled, onAdd }: {
  criteria: EligibilityCriterion[]
  disabled: boolean
  onAdd: (choice: { type: CriterionType; name: string }) => void
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [menuPos, setMenuPos] = useState<{ openUp: boolean; maxHeight: number }>({ openUp: false, maxHeight: 288 })
  const root = useRef<HTMLDivElement>(null)
  const { standard, presets } = missingCriterionTypes(criteria)

  useEffect(() => {
    if (!open) return
    const rect = root.current?.getBoundingClientRect()
    if (rect) {
      const scrollEl = root.current?.closest<HTMLElement>('.overflow-y-auto')
      const bounds = scrollEl?.getBoundingClientRect()
      const topBound = bounds ? bounds.top : 0
      // StepFooter sits inside the scroll container as sticky bottom-0 (~76px tall)
      const bottomBound = (bounds ? bounds.bottom : window.innerHeight) - 80
      const spaceBelow = Math.max(0, bottomBound - rect.bottom)
      const spaceAbove = Math.max(0, rect.top - topBound)
      const openUp = spaceBelow < 280 && spaceAbove > spaceBelow
      const available = openUp ? spaceAbove : spaceBelow
      setMenuPos({ openUp, maxHeight: Math.max(140, Math.min(288, available - 8)) })
    }
    root.current?.querySelector<HTMLButtonElement>('[data-choice]')?.focus()
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const pick = (choice: { type: CriterionType; name: string }) => { setOpen(false); onAdd(choice) }
  const item = 'block w-full rounded-md px-3 py-1.5 text-left text-[14px] text-slate-900 outline-none hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:ring-2 focus-visible:ring-purple-accent/40'

  return (
    <div ref={root} className="relative" onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); root.current?.querySelector<HTMLButtonElement>('button')?.focus() } }}>
      <button type="button" className={btn.secondary} disabled={disabled} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(o => !o)}>
        <Plus size={15} aria-hidden /> Add criterion <ChevronDown size={14} aria-hidden />
      </button>
      {open && (
        <div
          id={id}
          style={{ maxHeight: menuPos.maxHeight }}
          className={`absolute left-0 z-40 w-64 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg ${menuPos.openUp ? 'bottom-full mb-1' : 'mt-1'}`}
        >
          {standard.length > 0 && (
            <div role="group" aria-label="Core criteria">
              <p className="px-3 pb-0.5 pt-1.5 text-[12px] font-semibold uppercase tracking-wide text-slate-700">Core</p>
              {standard.map(t => <button key={t.type} data-choice type="button" className={item} onClick={() => pick({ type: t.type, name: t.label })}>{t.label}</button>)}
            </div>
          )}
          {presets.length > 0 && (
            <div role="group" aria-label="Other common criteria">
              <p className="px-3 pb-0.5 pt-1.5 text-[12px] font-semibold uppercase tracking-wide text-slate-700">Other common criteria</p>
              {presets.map(p => <button key={p.key} data-choice type="button" className={item} onClick={() => pick({ type: 'Custom', name: p.name })}>{p.name}</button>)}
            </div>
          )}
          <div className="mt-1 border-t border-slate-100 pt-1">
            <button data-choice type="button" className={item} onClick={() => pick({ type: 'Custom', name: 'Custom criterion' })}>Custom…</button>
          </div>
        </div>
      )}
    </div>
  )
}

function DeleteCriterionDialog({ criterion, screened, onClose, onConfirm }: {
  criterion: EligibilityCriterion
  screened: number
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const title = criterionTitle(criterion)
  const decided = criterion.decidedCount
  return (
    <Modal isOpen onClose={() => { if (!busy) onClose() }} title={`Delete the ${title} criterion?`} size="md">
      <div className="space-y-3 text-[14px] text-slate-900">
        <p>Screening will no longer check “{title}”.</p>
        {decided != null && decided > 0 && (
          <Notice tone="warning">{decided === 1 ? '1 screening decision was' : `${decided} screening decisions were`} made against this criterion. They will be deleted, and Undo cannot bring them back.</Notice>
        )}
        {decided == null && screened > 0 && (
          <Notice tone="warning">{screened === 1 ? '1 record has' : `${screened} records have`} been screened. Decisions made against this criterion will be deleted.</Notice>
        )}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className={btn.secondary} onClick={onClose} disabled={busy}>Cancel</button>
        <button
          type="button" disabled={busy}
          onClick={async () => { setBusy(true); try { await onConfirm() } finally { setBusy(false) } }}
          className="inline-flex items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-[14px] font-medium text-white outline-none hover:bg-red-800 focus-visible:ring-2 focus-visible:ring-red-700/40 disabled:opacity-60"
        >
          {busy && <Loader2 size={14} className="animate-spin" aria-hidden />} Delete {title}
        </button>
      </div>
    </Modal>
  )
}

/**
 * Step 1 of a systematic review. The generator sits on top while there are no criteria; once there are, it becomes a small
 * "Regenerate criteria" action that confirms what it would rewrite. Criteria are collapsed summaries. Sources and filters are
 * edited here and nowhere else. Once the protocol is locked everything is read-only until the student opens an amendment.
 */
export function EligibilityStep({ detail }: { detail: SystematicReviewDetail }) {
  const store = useSystematicReviewStore()
  const tracker = useSaveTracker()
  const reviewId = detail.id
  const [generating, setGenerating] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)
  const [regen, setRegen] = useState<{ loading: boolean; suggestions: SuggestedCriterion[] | null; error: string | null } | null>(null)
  const [deleting, setDeleting] = useState<EligibilityCriterion | null>(null)
  const [amendmentReason, setAmendmentReason] = useState<string | null>(null)
  const [availability, setAvailability] = useState<SourceAvailability[] | null>(null)
  const [expandId, setExpandId] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [logKey, setLogKey] = useState(0)

  const lockedAt = detail.protocol.lockedAt ?? null
  const readOnly = !!lockedAt && !amendmentReason
  const criteria = detail.criteria
  const warnings = criteriaWarnings(criteria)
  const screened = screenedRecordCount(detail)

  useEffect(() => {
    let cancelled = false
    systematicReviewApi.getSourceAvailability().then(a => { if (!cancelled) setAvailability(a) }).catch(() => {})
    return () => { cancelled = true }
  }, [])

  const getProtocolAmendments = useSystematicReviewStore(s => s.getProtocolAmendments)
  const loadAmendments = useCallback(() => getProtocolAmendments(reviewId), [getProtocolAmendments, reviewId])
  // Every write may add an amendment row once locked; refresh the log after each save.
  useEffect(() => { if (tracker.state === 'saved') setLogKey(k => k + 1) }, [tracker.state, tracker.savedAt])

  const announce = (text: string) => setAnnouncement(text)

  const generateFirst = async (question: string) => {
    setGenerating(true)
    setGenError(null)
    try {
      const suggestions = await store.suggestCriteria(reviewId, question)
      if (suggestions.length === 0) { setGenError("No criteria could be drawn from that question. Add some more detail, or add criteria yourself."); return }
      const plan = regeneratePlan(criteria, suggestions, 'replace')
      const undo = await tracker.track(() => applyPlan(store, reviewId, plan, amendmentReason))
      const n = plan.adds.length + plan.updates.length
      announce(`${n} suggested ${n === 1 ? 'criterion' : 'criteria'} added.`)
      undoToast(`${n} criteria added.`, () => tracker.track(undo))
    } catch {
      setGenError(SUGGEST_ERROR)
    } finally {
      setGenerating(false)
    }
  }

  const openRegenerate = async () => {
    setRegen({ loading: true, suggestions: null, error: null })
    try {
      const suggestions = await store.suggestCriteria(reviewId, detail.researchQuestion?.trim() ?? '')
      setRegen({ loading: false, suggestions, error: suggestions.length ? null : 'No criteria could be drawn from the research question.' })
    } catch {
      setRegen({ loading: false, suggestions: null, error: SUGGEST_ERROR })
    }
  }

  const applyRegenerate = async (mode: RegenerateMode) => {
    if (!regen?.suggestions) return
    const plan = regeneratePlan(criteria, regen.suggestions, mode)
    try {
      const undo = await tracker.track(() => applyPlan(store, reviewId, plan, amendmentReason))
      setRegen(null)
      const message = mode === 'keep'
        ? `${plan.adds.length + plan.updates.length} missing criteria added; your edits were kept.`
        : `${plan.updates.length} criteria replaced and ${plan.adds.length} added.`
      announce(message)
      undoToast(message, () => tracker.track(undo))
    } catch {
      toast.error("Couldn't apply the new criteria. Nothing else was changed.")
    }
  }

  const add = async ({ type, name }: { type: CriterionType; name: string }) => {
    try {
      const c = await tracker.track(() => store.addCriterion(reviewId, { type, name, description: '', searchStringUse: defaultSearchStringUse(type), amendmentReason }))
      setExpandId(c.id)
      announce(`${criterionTitle(c)} criterion added.`)
    } catch {
      toast.error("Couldn't add the criterion.")
    }
  }

  const addTimePeriod = (from: number | null, to: number | null) => {
    const preset = PRESET_CRITERIA.find(p => p.key === 'time-period')!
    const existing = criteria.find(c => c.type === 'Custom' && c.name.trim().toLowerCase() === preset.name.toLowerCase())
    const rule = from != null && to != null ? `Published ${from} to ${to}` : from != null ? `Published ${from} or later` : `Published ${to} or earlier`
    const payload = { name: preset.name, description: `Studies must be ${rule.toLowerCase()}.`, include: rule, exclude: null, searchStringUse: 'ScreeningOnly' as const, amendmentReason }
    void tracker.track(async () => {
      if (existing) await store.updateCriterion(reviewId, existing.id, payload)
      else setExpandId((await store.addCriterion(reviewId, { type: 'Custom', ...payload })).id)
    }).then(() => announce('Time period criterion saved.')).catch(() => toast.error("Couldn't add the Time period criterion."))
  }

  const confirmDelete = async () => {
    const c = deleting!
    try {
      await tracker.track(() => store.deleteCriterion(reviewId, c.id, amendmentReason))
      setDeleting(null)
      announce(`${criterionTitle(c)} criterion deleted.`)
      undoToast(`${criterionTitle(c)} deleted.`, () => tracker.track(async () => {
        await store.addCriterion(reviewId, { type: c.type, name: c.name, description: c.description, include: c.include, exclude: c.exclude, searchStringUse: c.searchStringUse, amendmentReason })
      }))
    } catch {
      toast.error("Couldn't delete the criterion.")
    }
  }

  const lock = async () => {
    try {
      await tracker.track(() => store.lockProtocol(reviewId))
      announce('Protocol locked.')
    } catch {
      toast.error("Couldn't lock the protocol. Please try again.")
      throw new Error('lock failed')
    }
  }

  const lockPanel = (
    <ProtocolLockPanel
      detail={detail}
      amendmentReason={amendmentReason}
      onStartAmend={r => { setAmendmentReason(r); announce('Amending the protocol. Changes will be logged with your reason.') }}
      onFinishAmend={() => { setAmendmentReason(null); announce('Amendment finished. The protocol is read-only again.') }}
      onLock={lock}
      loadAmendments={loadAmendments}
      refreshKey={logKey}
    />
  )

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[20px] font-bold text-slate-900">Eligibility criteria</h2>
        <p className="mt-0.5 text-[14px] text-slate-800">Decide which studies belong in your review, and where to look for them.</p>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>

      {lockedAt && lockPanel}

      {criteria.length === 0 && !readOnly ? (
        <CriteriaGenerator question={detail.researchQuestion ?? ''} busy={generating} error={genError} onGenerate={q => void generateFirst(q)} />
      ) : null}

      <section aria-labelledby="sr-criteria-title" className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id="sr-criteria-title" className="mr-auto text-[15px] font-semibold text-slate-900">
            Criteria {criteria.length > 0 && <span className="font-normal text-slate-700">({criteria.length})</span>}
          </h3>
          {!readOnly && <AddCriterionMenu criteria={criteria} disabled={generating} onAdd={c => void add(c)} />}
          {!readOnly && criteria.length > 0 && (
            <button type="button" className={btn.secondary} onClick={() => void openRegenerate()} disabled={!detail.researchQuestion?.trim()}>
              <RefreshCw size={14} aria-hidden /> Regenerate criteria
            </button>
          )}
        </div>

        {criteria.length === 0 && readOnly && <p className="text-[14px] text-slate-800">No criteria yet.</p>}

        <ul className="space-y-2">
          {criteria.map(c => (
            <li key={c.id}>
              <CriterionCard
                reviewId={reviewId} criterion={c} readOnly={readOnly} amendmentReason={amendmentReason}
                defaultExpanded={c.id === expandId} onDelete={setDeleting}
              />
            </li>
          ))}
        </ul>

        {warnings.length > 0 && (
          <div className="rounded-lg border border-amber-accent/50 bg-amber-tint/40 p-3">
            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900"><AlertTriangle size={14} className="text-amber-text" aria-hidden /> Check before you continue</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13px] text-slate-900">
              {warnings.map(w => <li key={w.key}>{w.message}</li>)}
            </ul>
          </div>
        )}
      </section>

      <SourcesFiltersPanel
        reviewId={reviewId} protocol={detail.protocol} question={detail.researchQuestion}
        readOnly={readOnly} amendmentReason={amendmentReason} availability={availability}
        onAddTimePeriod={readOnly ? undefined : addTimePeriod}
      />

      {!lockedAt && lockPanel}

      {regen && (
        <RegenerateDialog
          existing={criteria} suggestions={regen.suggestions} loading={regen.loading} error={regen.error}
          onConfirm={applyRegenerate} onClose={() => setRegen(null)}
        />
      )}
      {deleting && <DeleteCriterionDialog criterion={deleting} screened={screened} onClose={() => setDeleting(null)} onConfirm={confirmDelete} />}
    </div>
  )
}

