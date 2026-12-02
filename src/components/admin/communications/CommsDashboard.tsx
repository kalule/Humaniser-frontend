import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Inbox,
  Mail,
  MailCheck,
  MailWarning,
  MailX,
  RefreshCw,
  Send,
  ShieldOff,
  Users,
  Webhook,
  XCircle,
} from 'lucide-react'
import { adminEmailApi } from '../../../api/adminEmail'
import type { EmailCounts, EmailDashboard } from '../../../api/adminEmail'
import { cn, formatNumber } from '../../../lib/utils'
import { localDateTime, parseUtc, sectionData, sectionError, timeAgo } from './shared'

export const EMAIL_DASHBOARD_KEY = ['admin-email-dashboard']

interface CardProps {
  label: string
  /** null = unknown (failed to load). Rendered as "—", never as 0. */
  value: number | string | null
  hint?: string
  hintTitle?: string
  icon: ReactNode
  loading?: boolean
  to?: string
  attention?: boolean
}

function Card({ label, value, hint, hintTitle, icon, loading, to, attention }: CardProps) {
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
        className={cn('text-3xl font-bold tabular-nums', unknown ? 'text-muted' : attention ? 'text-amber-300' : 'text-text-main')}
        title={unknown ? 'Could not load this number' : undefined}
      >
        {unknown ? '—' : typeof value === 'number' ? formatNumber(value) : value}
      </p>
      {hint && (
        <p className="mt-1.5 text-xs text-slate-400" title={hintTitle}>
          {hint}
        </p>
      )}
    </>
  )
  const cls = cn(
    'block bg-card border rounded-lg p-5 transition-colors',
    attention ? 'border-amber-400/40' : 'border-border',
    to && 'hover:border-primary/60 hover:bg-white/[0.02] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
  )
  return to ? (
    <Link to={to} className={cls} aria-label={`${label}: ${unknown ? 'unknown' : value}. Open email logs`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

function Section({ title, note, error, onRetry, children }: {
  title: string
  note?: string
  error?: string | null
  onRetry: () => void
  children: ReactNode
}) {
  return (
    <section>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 mb-3">
        <h2 className="text-sm font-semibold text-text-main">{title}</h2>
        {note && <span className="text-xs text-slate-400">{note}</span>}
        {error && (
          <span role="alert" className="inline-flex items-center gap-1.5 text-xs text-red-300">
            <AlertTriangle size={12} /> {error}
            <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2">
              Retry
            </button>
          </span>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">{children}</div>
    </section>
  )
}

function WindowSection({ title, fallbackWindow, counts, error, loading, onRetry }: {
  title: string
  fallbackWindow: string
  counts: EmailCounts | null
  error: string | null
  loading: boolean
  onRetry: () => void
}) {
  const w = counts?.window ?? fallbackWindow
  return (
    <Section title={title} note={w} error={error} onRetry={onRetry}>
      <Card label="Sent" value={counts?.sent ?? null} hint={w} icon={<Send size={16} />} loading={loading} />
      <Card label="Delivered" value={counts?.delivered ?? null} hint={w} icon={<MailCheck size={16} />} loading={loading} />
      <Card label="Bounced" value={counts?.bounced ?? null} hint={w} icon={<MailX size={16} />} loading={loading} attention={!!counts && counts.bounced > 0} />
      <Card label="Complaints" value={counts?.complained ?? null} hint={`${w} · marked as spam`} icon={<MailWarning size={16} />} loading={loading} attention={!!counts && counts.complained > 0} />
      <Card label="Failed" value={counts?.failed ?? null} hint={`${w} · will be retried`} icon={<XCircle size={16} />} loading={loading} attention={!!counts && counts.failed > 0} />
      <Card label="Dead-lettered" value={counts?.deadLettered ?? null} hint={`${w} · gave up after all attempts`} icon={<Inbox size={16} />} loading={loading} attention={!!counts && counts.deadLettered > 0} />
      <Card label="Suppressed" value={counts?.suppressed ?? null} hint={`${w} · address on the suppression list`} icon={<ShieldOff size={16} />} loading={loading} />
      <Card label="Blocked" value={counts?.blocked ?? null} hint={`${w} · not sent, see the reason in the log`} icon={<Ban size={16} />} loading={loading} />
    </Section>
  )
}

export function CommsDashboard() {
  const { data, isLoading, isError, isFetching, refetch } = useQuery<EmailDashboard>({
    queryKey: EMAIL_DASHBOARD_KEY,
    queryFn: adminEmailApi.dashboard,
    refetchInterval: 60_000,
  })
  const retry = () => void refetch()
  const loading = isLoading
  const provider = sectionData(data?.provider)
  const day = sectionData(data?.last24Hours)
  const week = sectionData(data?.last7Days)
  const queue = sectionData(data?.queue)
  const events = sectionData(data?.events)
  const audience = sectionData(data?.audience)

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-400" aria-live="polite">
          {data ? (
            <>
              As of{' '}
              <time dateTime={data.asOf} title={parseUtc(data.asOf).toUTCString().replace('GMT', 'UTC')}>
                {parseUtc(data.asOf).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </time>{' '}
              ({timeAgo(data.asOf)}). Updates every minute.
            </>
          ) : loading ? (
            'Loading…'
          ) : (
            'Numbers not loaded.'
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/admin/communications/logs?status=problems" className="text-xs text-indigo-300 hover:underline">
            View problem emails →
          </Link>
          <button
            type="button"
            onClick={retry}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-text-main hover:bg-white/5 disabled:opacity-50"
          >
            <RefreshCw size={13} className={isFetching ? 'animate-spin' : ''} />
            {isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {isError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 bg-red-500/10 border border-red-500/30 rounded-lg px-5 py-4 text-sm text-red-300"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle size={16} />
            {data
              ? `Couldn't update the numbers. Showing the last ones loaded, from ${timeAgo(data.asOf)}.`
              : "Couldn't load the email numbers. Cards show — until they load."}
          </span>
          <button type="button" onClick={retry} className="text-xs font-semibold underline underline-offset-2">
            Try again
          </button>
        </div>
      )}

      {provider && !provider.enabled && (
        <div role="status" className="flex items-start gap-3 rounded-lg border border-amber-400/40 bg-amber-400/10 px-5 py-4 text-sm text-amber-200">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          Sending is paused — emails are queued and will go out when Email:Enabled is turned back on.
        </div>
      )}

      <Section title="Provider" note="Right now" error={sectionError(data?.provider)} onRetry={retry}>
        <Card label="Provider" value={provider?.provider ?? null} hint={provider ? (provider.sandboxMode ? 'Sandbox mode: only allowed recipients get mail' : 'Live sending') : undefined} icon={<Mail size={16} />} loading={loading} attention={!!provider?.sandboxMode} />
        <Card
          label="Sending"
          value={provider ? (provider.enabled ? 'On' : 'Paused') : null}
          hint={provider ? (provider.enabled ? 'Email:Enabled is on' : 'Emails wait in the queue') : undefined}
          icon={provider?.enabled === false ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
          loading={loading}
          attention={provider?.enabled === false}
        />
        <Card
          label="Last webhook"
          value={provider ? (provider.lastWebhookAt ? timeAgo(provider.lastWebhookAt) : 'Never') : null}
          hint={provider?.lastWebhookAt ? localDateTime(provider.lastWebhookAt) : provider ? 'No delivery reports received yet' : undefined}
          icon={<Webhook size={16} />}
          loading={loading}
        />
        <Card label="Webhooks received" value={provider?.webhooks24h ?? null} hint="Last 24 hours" icon={<Webhook size={16} />} loading={loading} />
      </Section>

      <WindowSection title="Emails" fallbackWindow="Last 24 hours" counts={day} error={sectionError(data?.last24Hours)} loading={loading} onRetry={retry} />
      <WindowSection title="Emails" fallbackWindow="Last 7 days" counts={week} error={sectionError(data?.last7Days)} loading={loading} onRetry={retry} />

      <Section title="Outbox queue" note="Right now" error={sectionError(data?.queue)} onRetry={retry}>
        <Card
          label="Queued"
          value={queue?.queued ?? null}
          hint={queue ? (queue.oldestQueuedAt ? `Oldest waiting since ${timeAgo(queue.oldestQueuedAt)}` : 'Nothing waiting') : undefined}
          hintTitle={queue?.oldestQueuedAt ? localDateTime(queue.oldestQueuedAt) : undefined}
          icon={<Clock size={16} />}
          loading={loading}
          to="/admin/communications/logs?status=Queued"
        />
        <Card label="Retrying" value={queue?.retrying ?? null} hint="Failed once, will try again" icon={<RefreshCw size={16} />} loading={loading} to="/admin/communications/logs?status=Failed" attention={!!queue && queue.retrying > 0} />
        <Card label="Dead-lettered" value={queue?.deadLettered ?? null} hint="Gave up · needs a manual retry" icon={<Inbox size={16} />} loading={loading} to="/admin/communications/logs?status=DeadLettered" attention={!!queue && queue.deadLettered > 0} />
      </Section>

      <Section title="Domain events" note="Right now · events that trigger emails" error={sectionError(data?.events)} onRetry={retry}>
        <Card
          label="Pending"
          value={events?.pending ?? null}
          hint={events ? (events.oldestPendingAt ? `Oldest since ${timeAgo(events.oldestPendingAt)}` : 'Nothing waiting') : undefined}
          hintTitle={events?.oldestPendingAt ? localDateTime(events.oldestPendingAt) : undefined}
          icon={<Clock size={16} />}
          loading={loading}
        />
        <Card label="Retrying" value={events?.retrying ?? null} hint="Failed once, will try again" icon={<RefreshCw size={16} />} loading={loading} to="/admin/communications/logs#events" attention={!!events && events.retrying > 0} />
        <Card label="Dead-lettered" value={events?.deadLettered ?? null} hint="Needs a manual retry" icon={<Inbox size={16} />} loading={loading} to="/admin/communications/logs#events" attention={!!events && events.deadLettered > 0} />
      </Section>

      <Section title="Audience" note="Right now" error={sectionError(data?.audience)} onRetry={retry}>
        <Card label="Opted in to announcements" value={audience?.marketingOptedIn ?? null} hint="Get announcement emails" icon={<Users size={16} />} loading={loading} to="/admin/communications/announcements" />
        <Card label="Suppressed addresses" value={audience?.suppressed ?? null} hint="Bounced, complained or blocked by hand" icon={<ShieldOff size={16} />} loading={loading} to="/admin/communications/settings" />
      </Section>
    </div>
  )
}
