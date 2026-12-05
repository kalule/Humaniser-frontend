import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { AlertTriangle, ArrowRight, CheckCircle2, Clock } from 'lucide-react'
import { Modal } from '../../ui/Modal'
import { adminPointsApi } from '../../../api/adminPoints'
import type { AdminLedgerEntry, AdminPointsResult } from '../../../api/adminPoints'
import {
  CREDIT_REASONS,
  DEDUCTION_REASONS,
  REFERENCE_MAX,
  NOTES_MAX,
  approvalNeeded,
  expiryInstant,
  newRequestKey,
  notesError,
  parsePoints,
  pointsErrorMessage,
  signedPoints,
  todayUtc,
} from '../../../lib/adminPoints'
import { cn, formatNumber } from '../../../lib/utils'

export interface PointsTarget {
  id: string
  email: string
}

/** Matches ResearchPointsLedger.UserNoteMaxLength on the server. */
const USER_NOTE_MAX = 500
const fieldCls =
  'w-full px-3 py-2 text-sm rounded-md bg-dark border border-border text-text-main placeholder:text-slate-500 focus:outline-none focus:border-primary'
const labelCls = 'block text-xs font-medium text-slate-300 mb-1.5'
const errorCls = 'mt-1 text-xs text-red-300'

/** Everything that shows points for a user: refreshed after any change. */
export function invalidatePoints(queryClient: ReturnType<typeof useQueryClient>, userId: string) {
  void queryClient.invalidateQueries({ queryKey: ['admin-points', userId] })
  void queryClient.invalidateQueries({ queryKey: ['admin-points-approvals'] })
  void queryClient.invalidateQueries({ queryKey: ['admin-points-limits'] })
  void queryClient.invalidateQueries({ queryKey: ['admin-users'] })
  void queryClient.invalidateQueries({ queryKey: ['admin-user', userId] })
  void queryClient.invalidateQueries({ queryKey: ['admin-stats'] })
}

function BalanceLine({ label, before, after }: { label: string; before: number | undefined; after: number | null }) {
  return (
    <div className="flex items-center justify-between rounded-md bg-white/[0.03] border border-border px-3 py-2.5">
      <span className="text-xs text-slate-400">{label}</span>
      <span className="inline-flex items-center gap-2 text-sm tabular-nums">
        <span className="text-text-main">{before === undefined ? '…' : formatNumber(before)}</span>
        <ArrowRight size={13} className="text-slate-500" aria-hidden />
        <span className={cn('font-semibold', after === null ? 'text-slate-500' : 'text-text-main')}>
          {after === null ? '—' : formatNumber(after)}
        </span>
      </span>
    </div>
  )
}

function SummaryRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-slate-400">{label}</dt>
      <dd className="text-text-main text-right break-words min-w-0">{children}</dd>
    </div>
  )
}

function Buttons({
  onBack,
  backLabel,
  onNext,
  nextLabel,
  disabled,
  busy,
  danger,
}: {
  onBack: () => void
  backLabel: string
  onNext: () => void
  nextLabel: string
  disabled?: boolean
  busy?: boolean
  danger?: boolean
}) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button
        type="button"
        onClick={onBack}
        disabled={busy}
        className="px-4 py-2 text-sm rounded-md border border-border text-slate-300 hover:bg-white/5 disabled:opacity-50"
      >
        {backLabel}
      </button>
      <button
        type="button"
        onClick={onNext}
        disabled={disabled || busy}
        className={cn(
          'px-4 py-2 text-sm font-semibold rounded-md text-white disabled:opacity-50 disabled:cursor-not-allowed',
          danger ? 'bg-red-600 hover:bg-red-500' : 'bg-primary hover:bg-primary/90',
        )}
      >
        {busy ? 'Saving…' : nextLabel}
      </button>
    </div>
  )
}

function ResultView({ result, verb, onClose }: { result: AdminPointsResult; verb: string; onClose: () => void }) {
  const waiting = result.outcome === 'NeedsApproval'
  return (
    <div className="space-y-4">
      <div className={cn('flex items-start gap-3 rounded-md border px-4 py-3', waiting ? 'border-amber-400/40 bg-amber-400/10' : 'border-emerald-500/30 bg-emerald-500/10')}>
        {waiting ? <Clock size={18} className="text-amber-300 mt-0.5 shrink-0" /> : <CheckCircle2 size={18} className="text-emerald-300 mt-0.5 shrink-0" />}
        <div className="text-sm">
          {waiting ? (
            <>
              <p className="font-semibold text-amber-200">Waiting for a second admin</p>
              <p className="text-amber-100/90 mt-1">
                {result.limitExceeded}. Nothing has changed yet: another admin must approve this on the Points tab.
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold text-emerald-200">
                {result.outcome === 'AlreadyApplied' ? 'Already saved' : `Points ${verb}`}
              </p>
              <p className="text-emerald-100/90 mt-1">
                {result.outcome === 'AlreadyApplied'
                  ? 'This exact request was saved earlier, so nothing was added twice.'
                  : `${signedPoints(result.points)} points. Balance ${formatNumber(result.balanceBefore)} → ${formatNumber(result.balanceAfter)}.`}
                {result.shortfallPoints > 0 && ` ${formatNumber(result.shortfallPoints)} points had already been spent and could not be taken back.`}
              </p>
            </>
          )}
        </div>
      </div>
      <div className="flex justify-end">
        <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-semibold rounded-md bg-primary text-white hover:bg-primary/90">
          Done
        </button>
      </div>
    </div>
  )
}

// ── Credit ────────────────────────────────────────────────────────────────────

export function CreditPointsDialog({ target, open, onClose }: { target: PointsTarget | null; open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const userId = target?.id ?? ''
  const summary = useQuery({ queryKey: ['admin-points', userId, 'summary'], queryFn: () => adminPointsApi.summary(userId), enabled: open && !!userId })
  const limits = useQuery({ queryKey: ['admin-points-limits'], queryFn: adminPointsApi.limits, enabled: open })

  const [step, setStep] = useState<'form' | 'confirm' | 'done'>('form')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [userNote, setUserNote] = useState('')
  const [expiry, setExpiry] = useState('')
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AdminPointsResult | null>(null)
  const [requestKey, setRequestKey] = useState(newRequestKey)

  useEffect(() => {
    if (!open) return
    setStep('form'); setAmount(''); setReason(''); setReference(''); setNotes(''); setUserNote(''); setExpiry('')
    setTouched(false); setBusy(false); setError(null); setResult(null); setRequestKey(newRequestKey())
  }, [open, userId])

  const hardMax = limits.data?.hardMaxPerTransaction ?? 1_000_000
  const parsed = parsePoints(amount, hardMax)
  const exp = expiryInstant(expiry)
  const notesErr = notesError(notes, reason)
  const refErr = reference.length > REFERENCE_MAX ? `The reference can be at most ${REFERENCE_MAX} characters.` : null
  const reasonErr = reason ? null : 'Choose a reason.'
  const userNoteErr = userNote.trim().length > USER_NOTE_MAX ? `The note to the user can be at most ${USER_NOTE_MAX} characters.` : null
  const valid = !parsed.error && !exp.error && !notesErr && !refErr && !reasonErr && !userNoteErr
  const available = summary.data?.availablePoints
  const projected = parsed.points !== null && available !== undefined ? available + parsed.points : null
  const needsApproval = parsed.points !== null ? approvalNeeded(parsed.points, limits.data) : null
  const reasonText = CREDIT_REASONS.find((r) => r.value === reason)?.label.replace(' (notes required)', '')

  const submit = async () => {
    if (!target || parsed.points === null) return
    setBusy(true)
    setError(null)
    try {
      const r = await adminPointsApi.credit(target.id, {
        points: parsed.points,
        reason,
        notes: notes.trim() || undefined,
        externalReference: reference.trim() || undefined,
        expiresAt: exp.iso ?? undefined,
        idempotencyKey: requestKey,
        userNote: userNote.trim() || undefined,
      })
      setResult(r)
      setStep('done')
      invalidatePoints(queryClient, target.id)
      if (r.outcome === 'Applied') toast.success(`${formatNumber(r.points)} points credited.`)
      if (r.outcome === 'NeedsApproval') toast('Sent for a second admin to approve.', { icon: '⏳' })
    } catch (e) {
      setError(pointsErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal isOpen={open} onClose={busy ? () => {} : onClose} title="Credit points" size="md">
      {!target ? null : step === 'done' && result ? (
        <ResultView result={result} verb="credited" onClose={onClose} />
      ) : step === 'confirm' && parsed.points !== null ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-300">Check the details. This writes a permanent ledger entry and an audit-log record.</p>
          <dl className="divide-y divide-border/60 rounded-md border border-border px-3">
            <SummaryRow label="User">{target.email}</SummaryRow>
            <SummaryRow label="Amount"><span className="font-semibold text-emerald-300">{signedPoints(parsed.points)} points</span></SummaryRow>
            <SummaryRow label="Reason">{reasonText}{reference.trim() && ` · ${reference.trim()}`}</SummaryRow>
            <SummaryRow label="Expires">{exp.iso ? `${expiry} (end of day, UTC)` : 'Never'}</SummaryRow>
            {notes.trim() && <SummaryRow label="Admin notes">{notes.trim()}</SummaryRow>}
            {userNote.trim() && <SummaryRow label="Note in the user's email">{userNote.trim()}</SummaryRow>}
          </dl>
          <BalanceLine label="Available balance" before={available} after={needsApproval ? available ?? null : projected} />
          {needsApproval && (
            <p className="flex gap-2 text-xs text-amber-200 bg-amber-400/10 border border-amber-400/30 rounded-md px-3 py-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              {needsApproval}. Submitting records a request; the balance only changes when another admin approves it.
            </p>
          )}
          {error && <p className={cn(errorCls, 'text-sm')} role="alert">{error}</p>}
          <Buttons
            onBack={() => setStep('form')}
            backLabel="Back"
            onNext={submit}
            nextLabel={needsApproval ? 'Request approval' : `Credit ${formatNumber(parsed.points)} points`}
            busy={busy}
          />
        </div>
      ) : (
        <form
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            setTouched(true)
            if (valid) setStep('confirm')
          }}
        >
          <div className="rounded-md bg-white/[0.03] border border-border px-3 py-2.5">
            <p className="text-xs text-slate-400">User</p>
            <p className="text-sm text-text-main font-medium break-all">{target.email}</p>
          </div>

          <div>
            <label htmlFor="credit-amount" className={labelCls}>Points to credit</label>
            <input id="credit-amount" inputMode="numeric" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 5000" className={fieldCls} />
            {touched && parsed.error && <p className={errorCls}>{parsed.error}</p>}
          </div>

          <BalanceLine label="Available now → after this credit" before={available} after={projected} />
          {summary.isError && <p className={errorCls}>Couldn't load the current balance. You can still continue.</p>}

          <div>
            <label htmlFor="credit-reason" className={labelCls}>Reason</label>
            <select id="credit-reason" value={reason} onChange={(e) => setReason(e.target.value)} className={fieldCls}>
              <option value="" disabled>Choose a reason…</option>
              {CREDIT_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
            {touched && reasonErr && <p className={errorCls}>{reasonErr}</p>}
          </div>

          {(reason === 'BugReportReward' || reason === 'SupportCompensation') && (
            <div>
              <label htmlFor="credit-ref" className={labelCls}>Bug report or ticket reference (optional)</label>
              <input id="credit-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. BUG-142 or support ticket #8812" className={fieldCls} />
              {refErr && <p className={errorCls}>{refErr}</p>}
            </div>
          )}

          <div>
            <label htmlFor="credit-notes" className={labelCls}>
              Admin notes {reason === 'Other' ? '(required)' : '(optional, not shown to the user)'}
            </label>
            <textarea id="credit-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={NOTES_MAX + 100} className={fieldCls} />
            {touched && notesErr && <p className={errorCls}>{notesErr}</p>}
          </div>

          <div>
            <label htmlFor="credit-user-note" className={labelCls}>Note to the user (optional, shown in their email)</label>
            <textarea id="credit-user-note" rows={2} value={userNote} onChange={(e) => setUserNote(e.target.value)} maxLength={USER_NOTE_MAX + 50}
              placeholder="e.g. Thanks for reporting the export bug." className={fieldCls} />
            <p className="text-xs text-muted mt-1">The user gets a "points added" email with the amount, reason and new balance{userNote.trim() ? ', and this note' : ''}.</p>
            {touched && userNoteErr && <p className={errorCls}>{userNoteErr}</p>}
          </div>

          <div>
            <label htmlFor="credit-expiry" className={labelCls}>Expiry date (optional, for promotional credits)</label>
            <input id="credit-expiry" type="date" min={todayUtc()} value={expiry} onChange={(e) => setExpiry(e.target.value)} className={fieldCls} />
            <p className="mt-1 text-xs text-slate-400">
              {exp.error ? <span className="text-red-300">{exp.error}</span> : expiry ? 'Unspent points expire at the end of this day (UTC) and are spent before points that never expire.' : 'Leave empty and the points never expire.'}
            </p>
          </div>

          {limits.data && (
            <p className="text-xs text-slate-400">
              Your limits: {formatNumber(limits.data.maxSingleCredit)} per credit, {formatNumber(limits.data.dailyCreditLimit)} per day
              ({formatNumber(limits.data.remainingToday)} left today, UTC). Above that, a second admin approves.
            </p>
          )}

          <Buttons onBack={onClose} backLabel="Cancel" onNext={() => { setTouched(true); if (valid) setStep('confirm') }} nextLabel="Review" disabled={touched && !valid} />
        </form>
      )}
    </Modal>
  )
}

// ── Deduct ────────────────────────────────────────────────────────────────────

export function DeductPointsDialog({ target, open, onClose }: { target: PointsTarget | null; open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const userId = target?.id ?? ''
  const summary = useQuery({ queryKey: ['admin-points', userId, 'summary'], queryFn: () => adminPointsApi.summary(userId), enabled: open && !!userId })
  const limits = useQuery({ queryKey: ['admin-points-limits'], queryFn: adminPointsApi.limits, enabled: open })

  const [step, setStep] = useState<'form' | 'confirm' | 'done'>('form')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState('')
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AdminPointsResult | null>(null)
  const [requestKey, setRequestKey] = useState(newRequestKey)

  useEffect(() => {
    if (!open) return
    setStep('form'); setAmount(''); setReason(''); setNotes('')
    setTouched(false); setBusy(false); setError(null); setResult(null); setRequestKey(newRequestKey())
  }, [open, userId])

  const parsed = parsePoints(amount, limits.data?.hardMaxPerTransaction ?? 1_000_000)
  const available = summary.data?.availablePoints
  const overAvailable = parsed.points !== null && available !== undefined && parsed.points > available
  const amountErr = parsed.error ?? (overAvailable ? `Only ${formatNumber(available!)} points are available. Balances cannot go below zero.` : null)
  const notesErr = notesError(notes, reason)
  const reasonErr = reason ? null : 'Choose a reason.'
  const valid = !amountErr && !notesErr && !reasonErr
  const projected = parsed.points !== null && available !== undefined && !overAvailable ? available - parsed.points : null
  const reasonText = DEDUCTION_REASONS.find((r) => r.value === reason)?.label.replace(' (notes required)', '')

  const submit = async () => {
    if (!target || parsed.points === null) return
    setBusy(true)
    setError(null)
    try {
      const r = await adminPointsApi.deduct(target.id, { points: parsed.points, reason, notes: notes.trim() || undefined, idempotencyKey: requestKey })
      setResult(r)
      setStep('done')
      invalidatePoints(queryClient, target.id)
      if (r.outcome === 'Applied') toast.success(`${formatNumber(r.points * -1)} points deducted.`)
    } catch (e) {
      setError(pointsErrorMessage(e))
      void summary.refetch()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal isOpen={open} onClose={busy ? () => {} : onClose} title="Deduct points" size="md">
      {!target ? null : step === 'done' && result ? (
        <ResultView result={result} verb="deducted" onClose={onClose} />
      ) : step === 'confirm' && parsed.points !== null ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-300">Check the details. This writes a permanent ledger entry and an audit-log record.</p>
          <dl className="divide-y divide-border/60 rounded-md border border-border px-3">
            <SummaryRow label="User">{target.email}</SummaryRow>
            <SummaryRow label="Amount"><span className="font-semibold text-red-300">{signedPoints(-parsed.points)} points</span></SummaryRow>
            <SummaryRow label="Reason">{reasonText}</SummaryRow>
            {notes.trim() && <SummaryRow label="Admin notes">{notes.trim()}</SummaryRow>}
          </dl>
          <BalanceLine label="Available balance" before={available} after={projected} />
          {error && <p className={cn(errorCls, 'text-sm')} role="alert">{error}</p>}
          <Buttons onBack={() => setStep('form')} backLabel="Back" onNext={submit} nextLabel={`Deduct ${formatNumber(parsed.points)} points`} busy={busy} danger />
        </div>
      ) : (
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); setTouched(true); if (valid) setStep('confirm') }}>
          <div className="rounded-md bg-white/[0.03] border border-border px-3 py-2.5">
            <p className="text-xs text-slate-400">User</p>
            <p className="text-sm text-text-main font-medium break-all">{target.email}</p>
          </div>
          <div>
            <label htmlFor="deduct-amount" className={labelCls}>Points to deduct</label>
            <input id="deduct-amount" inputMode="numeric" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} className={fieldCls} />
            {(touched || overAvailable) && amountErr && <p className={errorCls}>{amountErr}</p>}
          </div>
          <BalanceLine label="Available now → after this deduction" before={available} after={projected} />
          <div>
            <label htmlFor="deduct-reason" className={labelCls}>Reason</label>
            <select id="deduct-reason" value={reason} onChange={(e) => setReason(e.target.value)} className={fieldCls}>
              <option value="" disabled>Choose a reason…</option>
              {DEDUCTION_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
            {touched && reasonErr && <p className={errorCls}>{reasonErr}</p>}
          </div>
          <div>
            <label htmlFor="deduct-notes" className={labelCls}>Admin notes {reason === 'Other' ? '(required)' : '(optional)'}</label>
            <textarea id="deduct-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={fieldCls} />
            {touched && notesErr && <p className={errorCls}>{notesErr}</p>}
          </div>
          <p className="text-xs text-slate-400">Only available points can be deducted. Points held by a running operation, and balances below zero, are never allowed.</p>
          <Buttons onBack={onClose} backLabel="Cancel" onNext={() => { setTouched(true); if (valid) setStep('confirm') }} nextLabel="Review" disabled={touched && !valid} />
        </form>
      )}
    </Modal>
  )
}

// ── Reverse ───────────────────────────────────────────────────────────────────

export function ReverseEntryDialog({
  entry,
  userId,
  available,
  open,
  onClose,
}: {
  entry: AdminLedgerEntry | null
  userId: string
  available: number | undefined
  open: boolean
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AdminPointsResult | null>(null)

  useEffect(() => {
    if (!open) return
    setReason(''); setNotes(''); setBusy(false); setError(null); setResult(null)
  }, [open, entry?.id])

  const effect = useMemo(() => {
    if (!entry) return ''
    if (entry.points > 0) {
      const take = available === undefined ? entry.points : Math.min(entry.points, available)
      const short = entry.points - take
      return short > 0
        ? `Takes back ${formatNumber(take)} of the ${formatNumber(entry.points)} credited points. ${formatNumber(short)} have already been spent and are recorded as a shortfall.`
        : `Takes back the ${formatNumber(entry.points)} credited points.`
    }
    return entry.kind === 'Settle'
      ? `Refunds the ${formatNumber(-entry.points)} points this feature charged.`
      : `Gives back the ${formatNumber(-entry.points)} deducted points.`
  }, [entry, available])

  const submit = async () => {
    if (!entry || !reason.trim()) return
    setBusy(true)
    setError(null)
    try {
      const r = await adminPointsApi.reverse(entry.id, { reason: reason.trim(), notes: notes.trim() || undefined })
      setResult(r)
      invalidatePoints(queryClient, userId)
      toast.success('Entry reversed.')
    } catch (e) {
      setError(pointsErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal isOpen={open} onClose={busy ? () => {} : onClose} title="Reverse this entry" size="md">
      {!entry ? null : result ? (
        <ResultView result={result} verb="reversed" onClose={onClose} />
      ) : (
        <div className="space-y-4">
          <dl className="divide-y divide-border/60 rounded-md border border-border px-3">
            <SummaryRow label="Entry">{entry.kindLabel}</SummaryRow>
            <SummaryRow label="Change">{signedPoints(entry.points)} points</SummaryRow>
            <SummaryRow label="Reason">{entry.reason}</SummaryRow>
            <SummaryRow label="Date">{new Date(entry.createdAt).toLocaleString()}</SummaryRow>
          </dl>
          <p className="text-sm text-slate-300">
            {effect} The original entry stays in the history; a new linked reversal entry is added. An entry can be reversed once.
          </p>
          <div>
            <label htmlFor="reverse-reason" className={labelCls}>Why is this being reversed?</label>
            <input id="reverse-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} className={fieldCls} />
          </div>
          <div>
            <label htmlFor="reverse-notes" className={labelCls}>Admin notes (optional)</label>
            <textarea id="reverse-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={fieldCls} />
          </div>
          {error && <p className={cn(errorCls, 'text-sm')} role="alert">{error}</p>}
          <Buttons onBack={onClose} backLabel="Cancel" onNext={submit} nextLabel="Reverse entry" disabled={!reason.trim()} busy={busy} danger />
        </div>
      )}
    </Modal>
  )
}
