import { useEffect, useId, useState } from 'react'
import { ChevronDown, Loader2, Lock, PenLine, Unlock } from 'lucide-react'
import { cn, formatDate } from '../../../lib/utils'
import type { ProtocolAmendment, SystematicReviewDetail } from '../../../types/systematicReview'
import { screenedRecordCount } from '../../../lib/systematicReviewEligibility'
import { Modal } from '../../ui/Modal'
import { Notice } from '../../literatureReview/ui'
import { btn, inputClass } from '../../literatureReview/styles'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Asks why the protocol is being amended. The reason is stored with every change made until the amendment is finished. */
export function AmendmentReasonDialog({ screened, onConfirm, onClose }: {
  screened: number
  onConfirm: (reason: string) => void
  onClose: () => void
}) {
  const id = useId()
  const [reason, setReason] = useState('')
  return (
    <Modal isOpen onClose={onClose} title="Amend the locked protocol" size="md">
      <form onSubmit={e => { e.preventDefault(); if (reason.trim()) onConfirm(reason.trim()) }} className="space-y-3">
        <p className="text-[14px] text-slate-900">
          Changes are logged as an amendment with your reason, the date and what changed, and the log goes into your exports.
        </p>
        {screened > 0 && (
          <Notice tone="warning">
            {plural(screened, 'screened record')} may need re-checking. Changing a criterion's wording sends its decisions back for screening again.
          </Notice>
        )}
        <div>
          <label htmlFor={`${id}-reason`} className="mb-1 block text-[13px] font-medium text-slate-900">Reason for the amendment</label>
          <textarea id={`${id}-reason`} rows={3} required value={reason} onChange={e => setReason(e.target.value)} autoFocus
            placeholder="e.g. Pilot screening showed 'mobile learning' needed a clearer definition"
            className={cn(inputClass, 'resize-y')} />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn.secondary} onClick={onClose}>Cancel</button>
          <button type="submit" className={btn.primary} disabled={!reason.trim()}>Start amending</button>
        </div>
      </form>
    </Modal>
  )
}

/**
 * Protocol state for the Eligibility step: offer to lock, show when it was locked, open an amendment with a reason, and list
 * the amendment log.
 */
export function ProtocolLockPanel({ detail, amendmentReason, onStartAmend, onFinishAmend, onLock, loadAmendments, refreshKey }: {
  detail: SystematicReviewDetail
  amendmentReason: string | null
  onStartAmend: (reason: string) => void
  onFinishAmend: () => void
  onLock: () => Promise<void>
  loadAmendments: () => Promise<ProtocolAmendment[]>
  refreshKey: number
}) {
  const id = useId()
  const [confirmLock, setConfirmLock] = useState(false)
  const [locking, setLocking] = useState(false)
  const [asking, setAsking] = useState(false)
  const [logOpen, setLogOpen] = useState(false)
  const [amendments, setAmendments] = useState<ProtocolAmendment[]>([])
  const lockedAt = detail.protocol.lockedAt ?? null
  const screened = screenedRecordCount(detail)

  useEffect(() => {
    let cancelled = false
    loadAmendments().then(a => { if (!cancelled) setAmendments(a) }).catch(() => {})
    return () => { cancelled = true }
  }, [loadAmendments, refreshKey])

  const lock = async () => {
    setLocking(true)
    try { await onLock(); setConfirmLock(false) } finally { setLocking(false) }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start gap-3">
        {lockedAt ? <Lock size={18} className="mt-0.5 text-slate-800" aria-hidden /> : <Unlock size={18} className="mt-0.5 text-slate-700" aria-hidden />}
        <div className="min-w-0 flex-1">
          <h3 id={`${id}-title`} className="text-[15px] font-semibold text-slate-900">
            {lockedAt ? `Protocol locked on ${formatDate(lockedAt)}` : 'Protocol not locked'}
          </h3>
          <p className="mt-0.5 text-[13px] text-slate-800">
            {lockedAt
              ? amendmentReason
                ? 'You are amending the protocol. Every change is logged with your reason.'
                : 'Criteria, sources, filters and search strings are read-only. To change them, amend the protocol and give a reason.'
              : (detail.paperCount ?? 0) > 0
                ? 'Papers were fetched before protocol locking existed. Lock now so later changes are logged with a reason.'
                : 'Locking fixes your criteria and search strings, as a registered protocol would. It locks automatically when you first fetch papers.'}
          </p>
          {amendmentReason && <p className="mt-1 text-[13px] text-slate-900"><span className="font-medium">Reason:</span> {amendmentReason}</p>}
        </div>
        {!lockedAt && (
          <button type="button" className={btn.secondary} onClick={() => setConfirmLock(true)}><Lock size={14} aria-hidden /> Lock protocol</button>
        )}
        {lockedAt && !amendmentReason && (
          <button type="button" className={btn.secondary} onClick={() => setAsking(true)}><PenLine size={14} aria-hidden /> Amend protocol</button>
        )}
        {lockedAt && amendmentReason && (
          <button type="button" className={btn.secondary} onClick={onFinishAmend}>Finish amending</button>
        )}
      </div>

      {amendments.length > 0 && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          <button type="button" aria-expanded={logOpen} aria-controls={`${id}-log`} onClick={() => setLogOpen(v => !v)}
            className="flex items-center gap-1.5 rounded text-[13px] font-medium text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
            <ChevronDown size={14} aria-hidden className={cn('transition-transform', logOpen && 'rotate-180')} />
            Amendment log ({amendments.length})
          </button>
          {logOpen && (
            <ol id={`${id}-log`} className="mt-2 space-y-2">
              {amendments.map(a => (
                <li key={a.id} className="rounded-lg border border-slate-200 px-3 py-2 text-[13px]">
                  <p><span className="font-medium text-slate-900">{a.field}</span> <span className="text-slate-700">· {formatDate(a.changedAt)}</span></p>
                  <p className="mt-0.5 break-words text-slate-800">
                    <span className="line-through decoration-slate-500">{a.oldValue || '—'}</span> → {a.newValue || '—'}
                  </p>
                  {a.reason && <p className="mt-0.5 text-slate-800"><span className="font-medium">Reason:</span> {a.reason}</p>}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {confirmLock && (
        <Modal isOpen onClose={() => { if (!locking) setConfirmLock(false) }} title="Lock the protocol?" size="md">
          <p className="text-[14px] text-slate-900">
            Your criteria, sources, filters and search strings become the review's protocol. You can still amend it later, but each change needs a reason and is logged.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={btn.secondary} onClick={() => setConfirmLock(false)} disabled={locking}>Cancel</button>
            <button type="button" className={btn.primary} onClick={() => void lock()} disabled={locking}>
              {locking && <Loader2 size={14} className="animate-spin" aria-hidden />} Lock protocol
            </button>
          </div>
        </Modal>
      )}
      {asking && (
        <AmendmentReasonDialog screened={screened} onClose={() => setAsking(false)} onConfirm={r => { setAsking(false); onStartAmend(r) }} />
      )}
    </section>
  )
}
