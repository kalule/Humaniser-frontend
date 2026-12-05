import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { CheckCircle2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react'
import { AdminShell } from '../../components/admin/AdminShell'
import { adminPointsApi } from '../../api/adminPoints'
import type { PointAdjustmentRequest } from '../../api/adminPoints'
import { useAuthStore } from '../../store/authStore'
import { pointsErrorMessage, reasonLabel } from '../../lib/adminPoints'
import { formatDate, formatNumber } from '../../lib/utils'

function RequestRow({ r, myId, onDone }: { r: PointAdjustmentRequest; myId: string | undefined; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null)
  const mine = r.requestedByUserId === myId
  const pending = r.status === 'Pending'

  const act = async (kind: 'approve' | 'reject') => {
    setBusy(kind)
    try {
      if (kind === 'approve') {
        const { result } = await adminPointsApi.approve(r.id, note.trim() || undefined)
        toast.success(`Approved: ${formatNumber(result.points)} points credited to ${r.userEmail}.`)
      } else {
        await adminPointsApi.reject(r.id, note.trim() || undefined)
        toast.success(mine ? 'Request withdrawn.' : 'Request rejected.')
      }
      onDone()
    } catch (e) {
      toast.error(pointsErrorMessage(e))
      onDone()
    } finally {
      setBusy(null)
    }
  }

  return (
    <li className="rounded-lg border border-border bg-card p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-text-main">
            <span className="font-semibold text-emerald-300">+{formatNumber(r.points)}</span> points for{' '}
            <Link to={`/admin/users/${r.userId}#points`} className="font-medium hover:underline break-all">{r.userEmail}</Link>
          </p>
          <p className="text-xs text-slate-400 mt-0.5">
            {reasonLabel(r.reasonCode)}{r.externalReference && ` · ${r.externalReference}`}
            {r.expiresAt && ` · expires ${formatDate(r.expiresAt)}`} · requested by {mine ? 'you' : r.requestedByName} on {formatDate(r.createdAt)}
          </p>
          <p className="text-xs text-amber-200 mt-1">{r.limitExceeded}</p>
          {r.adminNotes && <p className="text-xs text-slate-300 italic mt-1">Note: {r.adminNotes}</p>}
          {!pending && (
            <p className="text-xs text-slate-400 mt-1">
              {r.status} {r.reviewedByName ? `by ${r.reviewedByName}` : ''} {r.reviewedAt ? `on ${formatDate(r.reviewedAt)}` : ''}
              {r.reviewNote ? ` — ${r.reviewNote}` : ''}
            </p>
          )}
        </div>
        {!pending && (
          <span className={r.status === 'Approved' ? 'text-xs text-emerald-300' : 'text-xs text-slate-400'}>{r.status}</span>
        )}
      </div>
      {pending && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            placeholder="Note (optional)"
            aria-label="Review note"
            className="flex-1 min-w-[200px] px-3 py-1.5 text-sm rounded-md bg-dark border border-border text-text-main placeholder:text-slate-500"
          />
          {!mine && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void act('approve')}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <CheckCircle2 size={13} /> {busy === 'approve' ? 'Approving…' : 'Approve'}
            </button>
          )}
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void act('reject')}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5 disabled:opacity-50"
          >
            <XCircle size={13} /> {busy === 'reject' ? 'Saving…' : mine ? 'Withdraw' : 'Reject'}
          </button>
          {mine && <span className="text-xs text-slate-400">A different admin must approve your own request.</span>}
        </div>
      )}
    </li>
  )
}

export function AdminPointsPage() {
  const queryClient = useQueryClient()
  const myId = useAuthStore((s) => s.user?.id)
  const pending = useQuery({ queryKey: ['admin-points-approvals', 'Pending'], queryFn: () => adminPointsApi.approvals('Pending') })
  const recent = useQuery({ queryKey: ['admin-points-approvals', 'all'], queryFn: () => adminPointsApi.approvals() })
  const limits = useQuery({ queryKey: ['admin-points-limits'], queryFn: adminPointsApi.limits })
  const recon = useQuery({ queryKey: ['admin-points-reconciliation'], queryFn: adminPointsApi.reconciliation })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-points-approvals'] })
    void queryClient.invalidateQueries({ queryKey: ['admin-points-limits'] })
    void queryClient.invalidateQueries({ queryKey: ['admin-points-reconciliation'] })
    void queryClient.invalidateQueries({ queryKey: ['admin-stats'] })
    void queryClient.invalidateQueries({ queryKey: ['admin-points'] })
  }

  const decided = (recent.data ?? []).filter((r) => r.status !== 'Pending').slice(0, 20)

  return (
    <AdminShell>
      <div className="space-y-8">
        <section>
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <h2 className="text-base font-semibold text-text-main">Credits waiting for approval</h2>
            {limits.data && (
              <p className="text-xs text-slate-400">
                Your limits: {formatNumber(limits.data.maxSingleCredit)} per credit · {formatNumber(limits.data.dailyCreditLimit)} per UTC day ·{' '}
                {formatNumber(limits.data.creditedTodayByYou)} credited today
              </p>
            )}
          </div>
          {pending.isLoading ? (
            <p className="text-sm text-slate-400">Loading…</p>
          ) : pending.isError ? (
            <p className="text-sm text-red-300">Couldn't load approval requests. <button className="underline" onClick={() => void pending.refetch()}>Try again</button></p>
          ) : (pending.data ?? []).length === 0 ? (
            <p className="rounded-lg border border-border bg-card px-4 py-6 text-sm text-slate-400 text-center">
              Nothing waiting. Credits above an admin's single or daily limit appear here for a different admin to approve.
            </p>
          ) : (
            <ul className="space-y-3">
              {pending.data!.map((r) => <RequestRow key={r.id} r={r} myId={myId} onDone={refresh} />)}
            </ul>
          )}
        </section>

        {decided.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold text-text-main mb-3">Recent decisions</h2>
            <ul className="space-y-2">
              {decided.map((r) => <RequestRow key={r.id} r={r} myId={myId} onDone={refresh} />)}
            </ul>
          </section>
        )}

        <section className="rounded-lg border border-border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-text-main">Ledger reconciliation</h2>
              <p className="text-xs text-slate-400">Every wallet's balance must equal the sum of its ledger entries and of its unspent lots.</p>
            </div>
            <button
              type="button"
              onClick={() => void recon.refetch()}
              disabled={recon.isFetching}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5 disabled:opacity-50"
            >
              <RefreshCw size={13} className={recon.isFetching ? 'animate-spin' : ''} /> Run check
            </button>
          </div>
          {recon.isError ? (
            <p className="text-sm text-red-300">The check could not run. Try again.</p>
          ) : !recon.data ? (
            <p className="text-sm text-slate-400">Checking…</p>
          ) : recon.data.mismatches === 0 ? (
            <p className="flex items-center gap-2 text-sm text-emerald-300">
              <ShieldCheck size={16} /> All {formatNumber(recon.data.walletsChecked)} wallets match their ledger (checked {new Date(recon.data.asOf).toLocaleTimeString()}).
            </p>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-red-300">{recon.data.mismatches} of {recon.data.walletsChecked} wallets do not match their ledger.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-400">
                      {['User', 'Wallet', 'Ledger sum', 'Lots', 'Reserved (wallet / ledger)'].map((h) => <th key={h} className="px-2 py-1.5 font-medium">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {recon.data.rows.map((row) => (
                      <tr key={row.userId} className="border-t border-border/50 text-slate-200 tabular-nums">
                        <td className="px-2 py-1.5"><Link className="hover:underline" to={`/admin/users/${row.userId}#points`}>{row.email}</Link></td>
                        <td className="px-2 py-1.5">{formatNumber(row.walletBalance)}</td>
                        <td className="px-2 py-1.5">{formatNumber(row.ledgerBalance)}</td>
                        <td className="px-2 py-1.5">{formatNumber(row.lotBalance)}</td>
                        <td className="px-2 py-1.5">{formatNumber(row.walletReserved)} / {formatNumber(row.ledgerReserved)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </AdminShell>
  )
}

export default AdminPointsPage
