import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import {
  Users,
  FileText,
  TrendingUp,
  CreditCard,
  CheckCircle2,
  XCircle,
  XOctagon,
  Clock,
  RefreshCw,
  AlertTriangle,
  Ban,
  Activity,
  Coins,
  Gift,
  MinusCircle,
  Wallet,
  Bug,
  Flame,
} from 'lucide-react'
import { cn, formatNumber, formatDate } from '../../lib/utils'
import { planDisplayName } from '../../lib/planNames'
import { adminApi } from '../../api/admin'
import type { AdminStats, AdminUser, StatSection } from '../../api/admin'
import { Badge } from '../../components/ui/Badge'
import { AdminShell } from '../../components/admin/AdminShell'
import { AdminProposalRunsCard } from '../../components/admin/AdminProposalRunsCard'

const STATS_KEY = ['admin-stats']
const SECTIONS = ['users', 'subscriptions', 'payments', 'usage', 'points', 'signupsByDay', 'wordsByTone', 'recentUsers'] as const

function isSection(v: unknown): boolean {
  const s = v as { status?: unknown } | null | undefined
  return !!s && (s.status === 'ok' || s.status === 'error')
}

/**
 * Rejects a response that isn't the current stats shape (e.g. an API still running an older build), so the page
 * shows an error banner instead of crashing on a missing field.
 */
export function assertStatsShape(raw: unknown): AdminStats {
  const s = raw as Record<string, unknown> | null
  const ok = !!s && typeof s.asOf === 'string' && SECTIONS.every((k) => isSection(s[k]))
  if (!ok) throw new Error('The API sent stats in an older format. Restart the backend so it runs the current build.')
  return s as unknown as AdminStats
}

function loadStats(refresh = false): Promise<AdminStats> {
  return adminApi.getStats(refresh).then((r) => assertStatsShape(r.data))
}

/** A section's data when it loaded; null while loading, when the request failed, or when that section errored. */
function ok<T>(section: StatSection<T> | undefined): T | null {
  return section?.status === 'ok' ? section.data : null
}

function ChartTooltip({
  active,
  payload,
  label,
  unit,
  formatLabel,
}: {
  active?: boolean
  payload?: { value: number }[]
  label?: string
  unit: string
  formatLabel?: (label: string) => string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-card border border-border rounded-md px-3 py-2 shadow-elevated text-xs">
      <p className="text-muted mb-1">{label && formatLabel ? formatLabel(label) : label}</p>
      <p className="font-semibold text-text-main">
        {formatNumber(payload[0]?.value ?? 0)} {unit}
      </p>
    </div>
  )
}

/** "3 min ago", "2 days ago". Admin-only, so English and coarse is fine. */
function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return `${d} day${d === 1 ? '' : 's'} ago`
}

/** "2026-11-14" → "14 Nov", read as a UTC date so a UTC+2 browser doesn't shift it a day. */
function shortDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

interface StatCardProps {
  label: string
  /** null = unknown (failed to load). Rendered as "—", never as 0. */
  value: number | string | null
  /** The time window or a breakdown, always shown under the number. */
  hint?: string
  icon: React.ReactNode
  loading?: boolean
  to?: string
  /** Amber highlight, e.g. pending payments waiting on something. */
  attention?: boolean
}

function StatCard({ label, value, hint, icon, loading, to, attention }: StatCardProps) {
  if (loading) {
    return (
      <div className="bg-card border border-border rounded-lg p-5 animate-pulse space-y-3" aria-busy="true">
        <div className="flex items-center justify-between">
          <div className="h-3.5 bg-white/10 rounded-full w-24" />
          <div className="w-8 h-8 rounded-lg bg-white/10" />
        </div>
        <div className="h-8 bg-white/10 rounded-full w-1/3" />
        <div className="h-3 bg-white/10 rounded-full w-28" />
      </div>
    )
  }

  const unknown = value === null
  const body = (
    <>
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-medium text-text-main/85">{label}</p>
        <span
          className={cn(
            'w-8 h-8 rounded-lg flex items-center justify-center',
            attention ? 'bg-amber-400/15 text-amber-300' : 'bg-primary/15 text-indigo-300',
          )}
          aria-hidden
        >
          {icon}
        </span>
      </div>
      <p
        className={cn(
          'text-3xl font-bold tabular-nums',
          unknown ? 'text-muted' : attention ? 'text-amber-300' : 'text-text-main',
        )}
        title={unknown ? 'Could not load this number' : undefined}
      >
        {unknown ? '—' : typeof value === 'number' ? formatNumber(value) : value}
      </p>
      {hint && <p className="mt-1.5 text-xs text-slate-400">{hint}</p>}
    </>
  )

  const cls = cn(
    'block bg-card border rounded-lg p-5 transition-colors',
    attention ? 'border-amber-400/40' : 'border-border',
    to && 'hover:border-primary/60 hover:bg-white/[0.02] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
  )
  return to ? (
    <Link to={to} className={cls} aria-label={`${label}: ${unknown ? 'unknown' : value}. Open list`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

function Section({
  title,
  note,
  error,
  onRetry,
  children,
}: {
  title: string
  note?: string
  /** The section's own error: cards show "—" and this line offers a retry. */
  error?: string | null
  onRetry: () => void
  children: React.ReactNode
}) {
  return (
    <section>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 mb-3">
        <h2 className="text-sm font-semibold text-text-main">{title}</h2>
        {note && <span className="text-xs text-slate-400">{note}</span>}
        {error && (
          <span role="alert" className="inline-flex items-center gap-1.5 text-xs text-red-300">
            <AlertTriangle size={12} /> {error}
            <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2">Retry</button>
          </span>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">{children}</div>
    </section>
  )
}

function SkeletonChart() {
  return (
    <div className="bg-card border border-border rounded-lg p-5 animate-pulse">
      <div className="h-4 bg-white/10 rounded-full w-32 mb-6" />
      <div className="h-48 bg-white/5 rounded-lg" />
    </div>
  )
}

function SkeletonRow() {
  return (
    <tr className="border-b border-border/50">
      {Array.from({ length: 5 }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <div className="h-3 bg-white/10 rounded-full animate-pulse" style={{ width: `${60 + i * 10}%` }} />
        </td>
      ))}
    </tr>
  )
}

function ChartMessage({ title, detail, onRetry }: { title: string; detail?: string; onRetry?: () => void }) {
  return (
    <div className="h-[200px] flex flex-col items-center justify-center text-center gap-1">
      <p className="text-sm text-text-main/85">{title}</p>
      {detail && <p className="text-xs text-slate-400">{detail}</p>}
      {onRetry && (
        <button type="button" onClick={onRetry} className="text-xs font-semibold text-indigo-300 underline mt-1">
          Retry
        </button>
      )}
    </div>
  )
}

function PlanBadge({ plan }: { plan: string }) {
  const variant = plan === 'Pro' ? 'plan-pro' : plan === 'Unlimited' ? 'plan-unlimited' : ('plan-free' as const)
  return <Badge variant={variant}>{planDisplayName(plan)}</Badge>
}

export function AdminOverviewPage() {
  const queryClient = useQueryClient()
  const [refreshing, setRefreshing] = useState(false)
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: STATS_KEY,
    queryFn: () => loadStats(),
    refetchInterval: 60_000,
    retry: (count, err) => count < 2 && !String((err as Error)?.message).includes('older format'),
  })

  // Bypasses the server's 60-second cache, unlike the background refetch. Also the retry for a failed section.
  const refresh = async () => {
    setRefreshing(true)
    try {
      const fresh = await loadStats(true)
      queryClient.setQueryData<AdminStats>(STATS_KEY, fresh)
    } catch {
      await refetch()
    } finally {
      setRefreshing(false)
    }
  }
  const retry = () => void refresh()

  const loading = isLoading
  const users = ok(data?.users)
  const subs = ok(data?.subscriptions)
  const payments = ok(data?.payments)
  const usage = ok(data?.usage)
  const points = ok(data?.points)
  const signups = ok(data?.signupsByDay)
  const tones = ok(data?.wordsByTone)
  const recent = ok(data?.recentUsers)
  const sectionError = (s: StatSection<unknown> | undefined) => (s?.status === 'error' ? s.error ?? 'Could not load.' : null)
  const pending = payments?.pending ?? 0
  const signupsTotal = (signups ?? []).reduce((sum, d) => sum + d.count, 0)

  return (
    <AdminShell>
      <div className="space-y-8">
        {/* Freshness + refresh */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-400" aria-live="polite">
            {data ? (
              <>
                Numbers as of{' '}
                <time dateTime={data.asOf} title={new Date(data.asOf).toLocaleString()}>
                  {new Date(data.asOf).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </time>{' '}
                ({timeAgo(data.asOf)}). Days are UTC days.
              </>
            ) : loading ? (
              'Loading…'
            ) : (
              'Numbers not loaded.'
            )}
          </p>
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-text-main hover:bg-white/5 disabled:opacity-50"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {isError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 bg-red-500/10 border border-red-500/30 rounded-lg px-5 py-4 text-sm text-red-300"
          >
            <span className="inline-flex flex-wrap items-center gap-2">
              <AlertTriangle size={16} />
              {data
                ? `Couldn't update the numbers. Showing the last ones loaded, from ${timeAgo(data.asOf)}.`
                : "Couldn't load the admin numbers. Cards show — until they load."}
              {error instanceof Error && error.message.includes('older format') && (
                <span className="block w-full text-xs text-red-200/90">{error.message}</span>
              )}
            </span>
            <button type="button" onClick={refresh} className="text-xs font-semibold underline underline-offset-2">
              Try again
            </button>
          </div>
        )}

        <Section title="Users" error={sectionError(data?.users)} onRetry={retry}>
          <StatCard
            label="Total users"
            value={users?.total ?? null}
            hint={users ? `${formatNumber(users.newToday)} new today` : undefined}
            icon={<Users size={16} />}
            loading={loading}
            to="/admin/users"
          />
          <StatCard label="Free users" value={users?.free ?? null} hint="Free plan" icon={<Users size={16} />} loading={loading} to="/admin/users?plan=Free" />
          <StatCard
            label="Paid users"
            value={users?.paid ?? null}
            hint={users ? `${formatNumber(users.starter)} ${planDisplayName('Pro')} · ${formatNumber(users.professional)} ${planDisplayName('Unlimited')}` : undefined}
            icon={<CreditCard size={16} />}
            loading={loading}
          />
          <StatCard label="New users" value={users?.newLast7Days ?? null} hint="Last 7 days" icon={<TrendingUp size={16} />} loading={loading} />
        </Section>

        <Section title="Subscriptions" error={sectionError(data?.subscriptions)} onRetry={retry}>
          <StatCard label="Active" value={subs?.active ?? null} hint="Right now" icon={<CreditCard size={16} />} loading={loading} to="/admin/subscriptions?status=Active" />
          <StatCard label="Cancelled" value={subs?.cancelled ?? null} hint="All time" icon={<XOctagon size={16} />} loading={loading} to="/admin/subscriptions?status=Cancelled" />
        </Section>

        <Section title="Payments" note="All time" error={sectionError(data?.payments)} onRetry={retry}>
          <StatCard label="Succeeded" value={payments?.succeeded ?? null} icon={<CheckCircle2 size={16} />} loading={loading} to="/admin/payments?status=Succeeded" />
          <StatCard
            label="Pending"
            value={payments?.pending ?? null}
            hint={pending > 0 ? 'Not yet confirmed by the payment provider' : undefined}
            icon={<Clock size={16} />}
            loading={loading}
            to="/admin/payments?status=Pending"
            attention={pending > 0}
          />
          <StatCard label="Failed" value={payments?.failed ?? null} icon={<XCircle size={16} />} loading={loading} to="/admin/payments?status=Failed" />
          <StatCard label="Cancelled" value={payments?.cancelled ?? null} icon={<Ban size={16} />} loading={loading} to="/admin/payments?status=Cancelled" />
        </Section>

        <Section
          title="Research Points"
          note={points?.enforcementMode === 'Shadow' ? 'All time · Shadow mode: features record points but do not charge yet' : 'All time'}
          error={sectionError(data?.points)}
          onRetry={retry}
        >
          <StatCard
            label="Allocated"
            value={points?.totalAllocated ?? null}
            hint={points ? `${formatNumber(points.subscriptionAllocated)} subscription · ${formatNumber(points.freeAllocated)} free · ${formatNumber(points.topUps)} top-ups` : undefined}
            icon={<Coins size={16} />}
            loading={loading}
          />
          <StatCard label="Consumed by features" value={points?.totalConsumed ?? null} hint="Net of refunds" icon={<Flame size={16} />} loading={loading} />
          <StatCard
            label="Outstanding available"
            value={points?.outstandingAvailable ?? null}
            hint={points && points.outstandingReserved > 0 ? `${formatNumber(points.outstandingReserved)} more held by running operations` : 'Across all wallets'}
            icon={<Wallet size={16} />}
            loading={loading}
          />
          <StatCard
            label="Expired"
            value={points?.expired ?? null}
            icon={<Clock size={16} />}
            loading={loading}
          />
          <StatCard label="Admin credits issued" value={points?.adminCreditsIssued ?? null} icon={<Gift size={16} />} loading={loading} />
          <StatCard label="Bug report / goodwill credits" value={points?.bugGoodwillCreditsIssued ?? null} hint="Part of admin credits" icon={<Bug size={16} />} loading={loading} />
          <StatCard label="Admin deductions" value={points?.adminDeductions ?? null} icon={<MinusCircle size={16} />} loading={loading} />
          <StatCard
            label="Waiting for approval"
            value={points?.pendingApprovals ?? null}
            hint={
              points
                ? points.walletMismatches > 0
                  ? `${points.walletMismatches} wallet${points.walletMismatches === 1 ? '' : 's'} do not match the ledger`
                  : 'Every wallet matches its ledger'
                : undefined
            }
            icon={<AlertTriangle size={16} />}
            loading={loading}
            to="/admin/points"
            attention={!!points && (points.pendingApprovals > 0 || points.walletMismatches > 0)}
          />
        </Section>

        <Section title="Humaniser usage" note="Words humanised; other tools use Research Points" error={sectionError(data?.usage)} onRetry={retry}>
          <StatCard label="Words today" value={usage?.wordsToday ?? null} hint="Since 00:00 UTC" icon={<FileText size={16} />} loading={loading} />
          <StatCard label="Words, 7 days" value={usage?.wordsLast7Days ?? null} hint="Last 7 days" icon={<FileText size={16} />} loading={loading} />
          <StatCard label="Words, 30 days" value={usage?.wordsLast30Days ?? null} hint="Last 30 days" icon={<TrendingUp size={16} />} loading={loading} />
          <StatCard
            label="Last used"
            value={usage ? (usage.lastUsageAt ? timeAgo(usage.lastUsageAt) : 'Never') : null}
            hint={usage?.lastUsageAt ? formatDate(usage.lastUsageAt) : undefined}
            icon={<Activity size={16} />}
            loading={loading}
          />
        </Section>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {loading ? (
            <SkeletonChart />
          ) : (
            <div className="bg-card border border-border rounded-lg p-5">
              <div className="flex items-baseline justify-between mb-4">
                <h2 className="text-sm font-semibold text-text-main">Signups per day, last 30 days</h2>
                {signups && <span className="text-xs text-slate-400">{formatNumber(signupsTotal)} total</span>}
              </div>
              {!signups ? (
                <ChartMessage title={sectionError(data?.signupsByDay) ?? 'Not loaded'} onRetry={retry} />
              ) : (
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={signups} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
                    <XAxis dataKey="date" tick={{ fill: '#CBD5E1', fontSize: 11 }} tickFormatter={shortDay} interval={6} tickLine={false} />
                    <YAxis tick={{ fill: '#CBD5E1', fontSize: 11 }} allowDecimals={false} tickLine={false} />
                    <Tooltip content={<ChartTooltip unit="signups" formatLabel={shortDay} />} />
                    <Line
                      type="linear"
                      dataKey="count"
                      stroke="#818CF8"
                      strokeWidth={2}
                      dot={{ r: 2, fill: '#818CF8' }}
                      activeDot={{ r: 4, fill: '#818CF8' }}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          )}

          {loading ? (
            <SkeletonChart />
          ) : (
            <div className="bg-card border border-border rounded-lg p-5">
              <h2 className="text-sm font-semibold text-text-main mb-4">Humaniser words by tone, last 30 days</h2>
              {!tones ? (
                <ChartMessage title={sectionError(data?.wordsByTone) ?? 'Not loaded'} onRetry={retry} />
              ) : tones.length === 0 ? (
                <ChartMessage
                  title="No Humaniser use in the last 30 days"
                  detail={usage?.lastUsageAt ? `Last used ${formatDate(usage.lastUsageAt)}` : usage ? 'It has never been used' : undefined}
                />
              ) : (
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={tones} margin={{ top: 4, right: 8, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
                    <XAxis dataKey="tone" tick={{ fill: '#CBD5E1', fontSize: 11 }} tickLine={false} />
                    <YAxis tick={{ fill: '#CBD5E1', fontSize: 11 }} allowDecimals={false} tickLine={false} />
                    <Tooltip content={<ChartTooltip unit="words" />} />
                    <Bar dataKey="words" fill="#818CF8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          )}
        </div>

        {/* Recent users */}
        <div className="bg-card border border-border rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text-main">Newest users</h2>
            <Link to="/admin/users" className="text-xs text-indigo-300 hover:underline">
              View all users →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border bg-white/[0.02]">
                  {['Email', 'Plan', 'Words used', 'Joined', 'Email check'].map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-medium text-slate-400">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
                ) : !recent ? (
                  <tr>
                    <td colSpan={5} className="text-center py-10 text-sm text-muted">
                      {sectionError(data?.recentUsers) ?? 'Not loaded'}{' '}
                      <button type="button" onClick={retry} className="underline text-indigo-300">Retry</button>
                    </td>
                  </tr>
                ) : recent.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-10 text-sm text-muted">
                      No users yet
                    </td>
                  </tr>
                ) : (
                  recent.map((user: AdminUser) => (
                    <tr key={user.id} className="border-b border-border/50 last:border-b-0 hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3">
                        <Link
                          to={`/admin/users/${user.id}`}
                          className="block text-sm text-text-main font-medium truncate max-w-[240px] hover:underline"
                        >
                          {user.email}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <PlanBadge plan={user.plan} />
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-300 tabular-nums">{formatNumber(user.wordsUsed)}</td>
                      <td className="px-4 py-3 text-sm text-slate-300">{formatDate(user.createdAt)}</td>
                      <td className="px-4 py-3">
                        {user.isEmailVerified ? (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                            <CheckCircle2 size={12} />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-amber-400">
                            <XCircle size={12} />
                            Not verified
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <AdminProposalRunsCard />
      </div>
    </AdminShell>
  )
}

export default AdminOverviewPage
