import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Clock, Minus, Plus, RotateCcw } from 'lucide-react'
import { adminPointsApi } from '../../../api/adminPoints'
import type { AdminLedgerEntry, HistoryFilter } from '../../../api/adminPoints'
import { reasonLabel, signedPoints } from '../../../lib/adminPoints'
import { cn, formatDate, formatNumber } from '../../../lib/utils'
import { Pagination } from '../Pagination'
import { CreditPointsDialog, DeductPointsDialog, ReverseEntryDialog } from './PointsDialogs'
import type { PointsTarget } from './PointsDialogs'

const FILTERS: { value: HistoryFilter; label: string }[] = [
  { value: 'all', label: 'All changes' },
  { value: 'allocations', label: 'Plan allocations and top-ups' },
  { value: 'admin', label: 'Admin credits and deductions' },
  { value: 'usage', label: 'Feature usage and refunds' },
  { value: 'reversals', label: 'Reversals and refunds' },
  { value: 'expiry', label: 'Expired points' },
  { value: 'holds', label: 'Holds (operations in progress)' },
]

const PAGE_SIZE = 15

function Stat({ label, value, hint }: { label: string; value: number | undefined; hint?: string }) {
  return (
    <div>
      <p className="text-xs text-slate-400">{label}</p>
      <p className="text-base font-semibold text-text-main tabular-nums">{value === undefined ? '—' : formatNumber(value)}</p>
      {hint && <p className="text-[11px] text-slate-500">{hint}</p>}
    </div>
  )
}

function HistoryRow({ e, onReverse }: { e: AdminLedgerEntry; onReverse: (e: AdminLedgerEntry) => void }) {
  return (
    <tr className="border-b border-border/50 last:border-b-0 align-top">
      <td className="px-4 py-3 text-xs text-slate-300 whitespace-nowrap">
        <time dateTime={e.createdAt} title={new Date(e.createdAt).toLocaleString()}>{formatDate(e.createdAt)}</time>
      </td>
      <td className="px-4 py-3 text-sm text-text-main whitespace-nowrap">{e.kindLabel}</td>
      <td className={cn('px-4 py-3 text-sm font-semibold tabular-nums whitespace-nowrap', e.points > 0 ? 'text-emerald-300' : e.points < 0 ? 'text-red-300' : 'text-slate-400')}>
        {signedPoints(e.points)}
        {e.unappliedPoints > 0 && (
          <span className="block text-[11px] font-normal text-amber-300" title="Points that could not be applied (already spent, or above a cap)">
            {formatNumber(e.unappliedPoints)} not applied
          </span>
        )}
      </td>
      <td className="px-4 py-3 text-xs text-slate-300 tabular-nums whitespace-nowrap">
        {formatNumber(e.balanceBefore)} → {formatNumber(e.balanceAfter)}
      </td>
      <td className="px-4 py-3 text-sm text-slate-200 min-w-[220px]">
        <p>{e.reason}</p>
        {e.reasonCode && e.reasonCode !== 'Reversal' && <p className="text-[11px] text-slate-500">{reasonLabel(e.reasonCode)}</p>}
        {e.adminNotes && <p className="mt-1 text-xs text-slate-400 italic">Note: {e.adminNotes}</p>}
        {e.expiresAt && <p className="mt-1 text-[11px] text-amber-200">Expires {formatDate(e.expiresAt)}</p>}
      </td>
      <td className="px-4 py-3 text-xs text-slate-300 min-w-[140px]">
        {e.actorName ?? <span className="text-slate-500">System</span>}
        {e.approvedByName && <p className="text-[11px] text-slate-500">Approved by {e.approvedByName}</p>}
      </td>
      <td className="px-4 py-3 text-right whitespace-nowrap">
        {e.reversedByEntryId ? (
          <span className="text-xs text-slate-400">Reversed</span>
        ) : e.canReverse ? (
          <button
            type="button"
            onClick={() => onReverse(e)}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-slate-200 hover:bg-white/5"
          >
            <RotateCcw size={12} />
            Reverse
          </button>
        ) : null}
        {e.relatedEntryId && <p className="text-[11px] text-slate-500">Reverses an earlier entry</p>}
      </td>
    </tr>
  )
}

/** Points on the admin user page: balance, lifetime totals, expiring points, history, credit / deduct / reverse. */
export function UserPointsPanel({ user }: { user: PointsTarget }) {
  const [filter, setFilter] = useState<HistoryFilter>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [dialog, setDialog] = useState<'credit' | 'deduct' | null>(null)
  const [reversing, setReversing] = useState<AdminLedgerEntry | null>(null)

  const summary = useQuery({ queryKey: ['admin-points', user.id, 'summary'], queryFn: () => adminPointsApi.summary(user.id) })
  const history = useQuery({
    queryKey: ['admin-points', user.id, 'history', filter, from, to, page],
    queryFn: () =>
      adminPointsApi.history(user.id, {
        page,
        pageSize: PAGE_SIZE,
        filter,
        from: from ? `${from}T00:00:00Z` : undefined,
        // "to" is inclusive in the UI: up to the end of that UTC day.
        to: to ? new Date(Date.parse(`${to}T00:00:00Z`) + 86_400_000).toISOString() : undefined,
      }),
    placeholderData: (prev) => prev,
  })
  const pending = useQuery({
    queryKey: ['admin-points-approvals', 'Pending', user.id],
    queryFn: () => adminPointsApi.approvals('Pending', user.id),
  })

  const s = summary.data
  const totalPages = history.data ? Math.max(1, Math.ceil(history.data.total / history.data.pageSize)) : 1

  return (
    <section id="points" className="bg-card border border-border rounded-lg overflow-hidden scroll-mt-6" aria-labelledby="points-heading">
      <div className="px-5 py-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 id="points-heading" className="text-sm font-semibold text-text-main">Research Points</h3>
          <p className="text-xs text-slate-400">One balance for every feature. Every change below is a permanent ledger entry.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setDialog('credit')} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary/90">
            <Plus size={13} /> Credit points
          </button>
          <button type="button" onClick={() => setDialog('deduct')} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5">
            <Minus size={13} /> Deduct points
          </button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {summary.isError ? (
          <div className="flex items-center justify-between gap-3 rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            Couldn't load this user's points.
            <button type="button" onClick={() => void summary.refetch()} className="text-xs font-semibold underline">Try again</button>
          </div>
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-[minmax(0,220px)_1fr]">
              <div className="rounded-lg border border-primary/40 bg-primary/10 p-4">
                <p className="text-xs text-indigo-200">Available now</p>
                <p className="text-3xl font-bold text-text-main tabular-nums">{s ? formatNumber(s.availablePoints) : '…'}</p>
                {s && s.reservedPoints > 0 && (
                  <p className="text-xs text-slate-300 mt-1">{formatNumber(s.reservedPoints)} more held by running operations</p>
                )}
                {s && !s.reconciled && (
                  <p className="mt-2 flex gap-1 text-xs text-red-300"><AlertTriangle size={13} /> Wallet does not match its ledger</p>
                )}
              </div>
              <div>
                <p className="text-xs font-medium text-slate-300 mb-2">Lifetime totals (not the balance)</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3">
                  <Stat label="Total credited" value={s?.totalCredited} hint="every grant, all sources" />
                  <Stat label="Subscription allocations" value={s?.totalSubscriptionAllocations} />
                  <Stat label="Consumed by features" value={s?.totalConsumed} hint={s && s.totalRefunded > 0 ? `${formatNumber(s.totalRefunded)} refunded` : undefined} />
                  <Stat label="Admin credits" value={s?.totalAdminCredits} hint={s && s.totalBugGoodwillCredits > 0 ? `${formatNumber(s.totalBugGoodwillCredits)} bug / goodwill` : undefined} />
                  <Stat label="Admin deductions" value={s?.totalAdminDeductions} />
                  <Stat label="Free allocations" value={s?.totalFreeAllocations} />
                  <Stat label="Top-ups bought" value={s?.totalTopUps} />
                  <Stat label="Expired" value={s?.totalExpired} />
                </div>
              </div>
            </div>

            {s && s.enforcementMode === 'Shadow' && (
              <p className="text-xs text-slate-400 border-l-2 border-amber-400/60 pl-3">
                Points are in Shadow mode: features record what they would cost but do not charge yet, so this balance is not spent until enforcement is switched on.
              </p>
            )}

            {s && s.expiringPoints.length > 0 && (
              <div>
                <p className="text-xs font-medium text-slate-300 mb-2">Points with an expiry date</p>
                <ul className="flex flex-wrap gap-2">
                  {s.expiringPoints.map((l) => (
                    <li key={l.lotId} className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-xs text-amber-100">
                      <Clock size={12} />
                      {formatNumber(l.remainingPoints)} {l.source.toLowerCase()} · expires {formatDate(l.expiresAt)}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(pending.data?.length ?? 0) > 0 && (
              <div className="rounded-md border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
                {pending.data!.length} credit{pending.data!.length === 1 ? '' : 's'} for this user {pending.data!.length === 1 ? 'is' : 'are'} waiting for a second admin
                ({pending.data!.map((p) => `${formatNumber(p.points)} by ${p.requestedByName}`).join('; ')}).{' '}
                <Link to="/admin/points" className="underline font-medium">Review on the Points tab</Link>
              </div>
            )}
          </>
        )}

        {/* History */}
        <div>
          <div className="flex flex-wrap items-end gap-3 mb-3">
            <h4 className="text-sm font-semibold text-text-main mr-auto">Points history</h4>
            <label className="text-xs text-slate-400">
              <span className="block mb-1">Show</span>
              <select value={filter} onChange={(e) => { setFilter(e.target.value as HistoryFilter); setPage(1) }} className="px-2 py-1.5 text-sm rounded-md bg-dark border border-border text-text-main">
                {FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-400">
              <span className="block mb-1">From (UTC)</span>
              <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1) }} className="px-2 py-1.5 text-sm rounded-md bg-dark border border-border text-text-main" />
            </label>
            <label className="text-xs text-slate-400">
              <span className="block mb-1">To (UTC)</span>
              <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1) }} className="px-2 py-1.5 text-sm rounded-md bg-dark border border-border text-text-main" />
            </label>
          </div>

          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border bg-white/[0.02]">
                  {['Date', 'Type', 'Change', 'Balance', 'Reason', 'By', ''].map((h, i) => (
                    <th key={i} className="text-left px-4 py-2.5 text-xs font-medium text-slate-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {history.isLoading ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-400">Loading…</td></tr>
                ) : history.isError ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-red-300">
                      Couldn't load the history. <button type="button" onClick={() => void history.refetch()} className="underline">Try again</button>
                    </td>
                  </tr>
                ) : (history.data?.items.length ?? 0) === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-400">No points changes {filter === 'all' && !from && !to ? 'yet' : 'match these filters'}.</td></tr>
                ) : (
                  history.data!.items.map((e) => <HistoryRow key={e.id} e={e} onReverse={setReversing} />)
                )}
              </tbody>
            </table>
          </div>
          {history.data && (
            <p className="mt-2 text-xs text-slate-500">{formatNumber(history.data.total)} entries</p>
          )}
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </div>
      </div>

      <CreditPointsDialog target={user} open={dialog === 'credit'} onClose={() => setDialog(null)} />
      <DeductPointsDialog target={user} open={dialog === 'deduct'} onClose={() => setDialog(null)} />
      <ReverseEntryDialog entry={reversing} userId={user.id} available={s?.availablePoints} open={reversing !== null} onClose={() => setReversing(null)} />
    </section>
  )
}
