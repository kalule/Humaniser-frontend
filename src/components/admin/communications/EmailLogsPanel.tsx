import { Fragment, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { ChevronDown, ChevronRight, RotateCcw, Search, X } from 'lucide-react'
import { adminEmailApi, EMAIL_STATUSES, emailErrorMessage, emailStatusLabel } from '../../../api/adminEmail'
import type { EmailLog, EmailStatusFilter, ProblemEvent } from '../../../api/adminEmail'
import { Pagination } from '../Pagination'
import { useConfirm } from '../../ui/ConfirmDialog'
import { Badge } from '../../ui/Badge'
import {
  EmailStatusBadge,
  EmptyRow,
  ErrorLine,
  SkeletonRows,
  When,
  selectCls,
  smallBtnCls,
  thCls,
} from './shared'
import { EMAIL_DASHBOARD_KEY } from './CommsDashboard'

const PAGE_SIZE = 25
const EVENTS_PAGE_SIZE = 10

/** A yyyy-mm-dd from a date input, as the start or end of that day in the admin's local time. */
function dayBoundary(ymd: string, end: boolean): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return undefined
  const d = new Date(`${ymd}T${end ? '23:59:59.999' : '00:00:00'}`)
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd className="text-sm text-text-main break-words">{children}</dd>
    </div>
  )
}

function LogDetails({ log }: { log: EmailLog }) {
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-3">
      <Detail label="Category">{log.category}</Detail>
      <Detail label="Template">
        {log.template}
        {log.templateVersion != null && log.templateVersion !== '' && <span className="text-slate-400"> · v{String(log.templateVersion)}</span>}
      </Detail>
      <Detail label="Provider">{log.provider ?? '—'}</Detail>
      <Detail label="Provider message id"><span className="font-mono text-xs">{log.providerMessageId ?? '—'}</span></Detail>
      <Detail label="Queued"><When iso={log.createdAt} /></Detail>
      <Detail label="Sent"><When iso={log.sentAt} /></Detail>
      <Detail label="Delivered"><When iso={log.deliveredAt} /></Detail>
      <Detail label="Next attempt"><When iso={log.nextAttemptAt} /></Detail>
      {log.bouncedAt && <Detail label="Bounced"><When iso={log.bouncedAt} /></Detail>}
      {log.complainedAt && <Detail label="Complained"><When iso={log.complainedAt} /></Detail>}
      {log.failedAt && <Detail label="Failed"><When iso={log.failedAt} /></Detail>}
      <Detail label="User">
        {log.userId ? <Link to={`/admin/users/${log.userId}`} className="text-indigo-300 hover:underline">Open user</Link> : '—'}
      </Detail>
      <Detail label="Sent by an admin">
        {log.actorUserId ? <Link to={`/admin/users/${log.actorUserId}`} className="text-indigo-300 hover:underline">Open admin</Link> : 'No, sent by the system'}
      </Detail>
      <Detail label="Event"><span className="font-mono text-xs">{log.eventId ?? '—'}</span></Detail>
      {log.lastError && (
        <div className="sm:col-span-2 lg:col-span-4">
          <dt className="text-xs text-slate-400">Last error</dt>
          <dd className="text-sm text-red-200 whitespace-pre-wrap break-words">{log.lastError}</dd>
        </div>
      )}
    </dl>
  )
}

function EventsTable() {
  const queryClient = useQueryClient()
  const { confirm, dialog } = useConfirm()
  const [page, setPage] = useState(1)
  const [busyId, setBusyId] = useState<string | null>(null)
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-email-events', page],
    queryFn: () => adminEmailApi.events({ page, pageSize: EVENTS_PAGE_SIZE }),
  })

  const retry = async (ev: ProblemEvent) => {
    if (!(await confirm({ title: 'Retry this event?', message: `The "${ev.type}" event goes back on the queue and its emails are sent again if they were never sent.`, confirmLabel: 'Retry event', tone: 'warning' }))) return
    setBusyId(ev.id)
    try {
      await adminEmailApi.retryEvent(ev.id)
      toast.success('Event queued for another attempt.')
      void queryClient.invalidateQueries({ queryKey: ['admin-email-events'] })
      void queryClient.invalidateQueries({ queryKey: EMAIL_DASHBOARD_KEY })
    } catch (e) {
      toast.error(emailErrorMessage(e, 'The event was not retried. Try again.'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section id="events" className="space-y-3 scroll-mt-4">
      <div>
        <h2 className="text-base font-semibold text-text-main">Failed and dead-lettered events</h2>
        <p className="text-xs text-slate-400">Domain events (sign-ups, payments, points changes…) whose emails could not be prepared.</p>
      </div>
      {isError && <ErrorLine message={emailErrorMessage(error, "Couldn't load the events.")} onRetry={() => void refetch()} />}
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-white/[0.02]">
                {['Occurred', 'Type', 'Status', 'Attempts', 'Last error', 'Next attempt', ''].map((h, i) => (
                  <th key={i} className={thCls}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <SkeletonRows rows={3} cols={7} />
              ) : isError && !data ? (
                <EmptyRow cols={7}>Not loaded.</EmptyRow>
              ) : (data?.items ?? []).length === 0 ? (
                <EmptyRow cols={7}>No failed or dead-lettered events.</EmptyRow>
              ) : (
                data!.items.map((ev) => (
                  <tr key={ev.id} className="border-b border-border/50 last:border-b-0 hover:bg-white/[0.02] transition-colors align-top">
                    <td className="px-4 py-3 text-sm text-muted whitespace-nowrap"><When iso={ev.occurredAt} /></td>
                    <td className="px-4 py-3 text-sm text-text-main">
                      {ev.type}
                      {ev.userId && (
                        <Link to={`/admin/users/${ev.userId}`} className="block text-xs text-indigo-300 hover:underline">Open user</Link>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={ev.status === 'DeadLettered' ? 'error' : 'warning'}>{emailStatusLabel(ev.status)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-sm text-muted tabular-nums">{ev.attempts}</td>
                    <td className="px-4 py-3 text-xs text-red-200 max-w-[320px] break-words">{ev.lastError ?? '—'}</td>
                    <td className="px-4 py-3 text-sm text-muted whitespace-nowrap"><When iso={ev.nextAttemptAt} /></td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => void retry(ev)} disabled={busyId !== null} className={smallBtnCls}>
                        <RotateCcw size={13} className={busyId === ev.id ? 'animate-spin' : ''} />
                        {busyId === ev.id ? 'Retrying…' : 'Retry'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {data && <Pagination page={data.page} totalPages={data.totalPages} onPageChange={setPage} />}
      {dialog}
    </section>
  )
}

export function EmailLogsPanel() {
  const queryClient = useQueryClient()
  const location = useLocation()
  const { confirm, dialog } = useConfirm()
  const [params, setParams] = useSearchParams()
  const status = (params.get('status') ?? '') as EmailStatusFilter | ''
  const template = params.get('template') ?? ''
  const search = params.get('search') ?? ''
  const userId = params.get('userId') ?? ''
  const fromDay = params.get('from') ?? ''
  const toDay = params.get('to') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)

  const [searchInput, setSearchInput] = useState(search)
  useEffect(() => setSearchInput(search), [search])
  const [open, setOpen] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  // Filters live in the URL so the dashboard and the Send tab can link to a filtered log.
  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if (!('page' in patch)) next.delete('page')
    setParams(next, { replace: true })
  }

  // The dashboard links to #events; scroll there once the page has rendered.
  useEffect(() => {
    if (location.hash === '#events') document.getElementById('events')?.scrollIntoView({ behavior: 'smooth' })
  }, [location.hash])

  const templates = useQuery({ queryKey: ['admin-email-templates'], queryFn: adminEmailApi.templates, staleTime: 5 * 60_000 })
  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: ['admin-email-logs', page, status, template, search, userId, fromDay, toDay],
    queryFn: () =>
      adminEmailApi.logs({
        page,
        pageSize: PAGE_SIZE,
        status,
        template,
        search,
        userId,
        from: dayBoundary(fromDay, false),
        to: dayBoundary(toDay, true),
      }),
  })

  const onSearch = (e: FormEvent) => {
    e.preventDefault()
    update({ search: searchInput.trim() })
  }

  const retry = async (log: EmailLog) => {
    if (!(await confirm({ title: 'Send this email again?', message: `"${log.subject}" to ${log.toAddress} goes back on the queue for another attempt.`, confirmLabel: 'Retry email', tone: 'warning' }))) return
    setBusyId(log.id)
    try {
      const updated = await adminEmailApi.retryLog(log.id)
      toast.success(`Queued again: ${updated.toAddress}.`)
      void queryClient.invalidateQueries({ queryKey: ['admin-email-logs'] })
      void queryClient.invalidateQueries({ queryKey: EMAIL_DASHBOARD_KEY })
    } catch (e) {
      toast.error(emailErrorMessage(e, 'The email was not retried. Try again.'))
    } finally {
      setBusyId(null)
    }
  }

  const filtered = !!(status || template || search || userId || fromDay || toDay)
  const COLS = 7

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-text-main">Email logs</h2>
            <button type="button" onClick={() => void refetch()} disabled={isFetching} className={smallBtnCls}>
              <RotateCcw size={13} className={isFetching ? 'animate-spin' : ''} /> {isFetching ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2 items-end">
            <form onSubmit={onSearch} className="relative" role="search">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search address or subject…"
                aria-label="Search email logs by address or subject"
                className="pl-8 pr-3 py-2 text-sm rounded-md bg-card border border-border text-text-main placeholder:text-muted focus:outline-none focus:border-primary w-64 max-w-full"
              />
            </form>
            <select value={status} onChange={(e) => update({ status: e.target.value })} aria-label="Status" className={selectCls}>
              <option value="">All statuses</option>
              <option value="problems">Problems (failed, dead-lettered, bounced, complained)</option>
              {EMAIL_STATUSES.map((s) => (
                <option key={s} value={s}>{emailStatusLabel(s)}</option>
              ))}
            </select>
            <select
              value={template}
              onChange={(e) => update({ template: e.target.value })}
              aria-label="Template"
              disabled={!templates.data && !template}
              className={selectCls}
            >
              <option value="">All templates</option>
              {template && !templates.data?.all.includes(template) && <option value={template}>{template}</option>}
              {(templates.data?.all ?? []).map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-xs text-slate-400">
              From
              <input type="date" value={fromDay} max={toDay || undefined} onChange={(e) => update({ from: e.target.value })} className={selectCls} />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-400">
              To
              <input type="date" value={toDay} min={fromDay || undefined} onChange={(e) => update({ to: e.target.value })} className={selectCls} />
            </label>
          </div>
          {(userId || filtered) && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              {userId && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-slate-200">
                  One user only ·{' '}
                  <Link to={`/admin/users/${userId}`} className="text-indigo-300 hover:underline">open user</Link>
                  <button type="button" onClick={() => update({ userId: '' })} aria-label="Show every user" className="text-slate-400 hover:text-text-main">
                    <X size={12} />
                  </button>
                </span>
              )}
              {(fromDay || toDay) && <span>Dates are in your local time.</span>}
              {filtered && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('')
                    setParams(new URLSearchParams(), { replace: true })
                  }}
                  className="underline underline-offset-2 hover:text-text-main"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}
          {templates.isError && <ErrorLine message="Couldn't load the template list." onRetry={() => void templates.refetch()} className="text-xs" />}
        </div>

        {isError && <ErrorLine message={emailErrorMessage(error, "Couldn't load the email log.")} onRetry={() => void refetch()} />}

        <div className="bg-card border border-border rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border bg-white/[0.02]">
                  {['', 'Queued', 'To', 'Template', 'Subject', 'Status', ''].map((h, i) => (
                    <th key={i} className={thCls}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <SkeletonRows rows={8} cols={COLS} />
                ) : isError && !data ? (
                  <EmptyRow cols={COLS}>Not loaded.</EmptyRow>
                ) : (data?.items ?? []).length === 0 ? (
                  <EmptyRow cols={COLS}>{filtered ? 'No emails match these filters.' : 'No emails yet.'}</EmptyRow>
                ) : (
                  data!.items.map((log) => {
                    const expanded = open === log.id
                    const reason = log.status === 'Suppressed' || log.status === 'Blocked' || log.status === 'Failed' || log.status === 'DeadLettered' || log.status === 'Bounced' || log.status === 'Complained'
                    return (
                      <Fragment key={log.id}>
                        <tr className="border-b border-border/50 hover:bg-white/[0.02] transition-colors align-top">
                          <td className="pl-3 pr-0 py-3 w-8">
                            <button
                              type="button"
                              onClick={() => setOpen(expanded ? null : log.id)}
                              aria-expanded={expanded}
                              aria-label={expanded ? 'Hide details' : 'Show details'}
                              className="p-1 rounded text-slate-400 hover:text-text-main hover:bg-white/5"
                            >
                              {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            </button>
                          </td>
                          <td className="px-4 py-3 text-sm text-muted whitespace-nowrap"><When iso={log.createdAt} /></td>
                          <td className="px-4 py-3">
                            <p className="text-sm text-text-main font-medium break-all">{log.toAddress}</p>
                            {log.toName && <p className="text-xs text-muted">{log.toName}</p>}
                          </td>
                          <td className="px-4 py-3 text-sm text-muted whitespace-nowrap">
                            {log.template}
                            {log.category === 'Marketing' && <span className="block text-xs text-slate-500">Marketing</span>}
                          </td>
                          <td className="px-4 py-3 text-sm text-text-main max-w-[280px] break-words">{log.subject}</td>
                          <td className="px-4 py-3">
                            <EmailStatusBadge status={log.status} />
                            {log.attempts > 1 && <span className="block mt-1 text-xs text-slate-500">{log.attempts} attempts</span>}
                            {reason && log.lastError && (
                              <span className="block mt-1 text-xs text-slate-400 max-w-[240px] break-words" title={log.lastError}>
                                {log.lastError.length > 120 ? `${log.lastError.slice(0, 120)}…` : log.lastError}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {log.canRetry && (
                              <button type="button" onClick={() => void retry(log)} disabled={busyId !== null} className={smallBtnCls}>
                                <RotateCcw size={13} className={busyId === log.id ? 'animate-spin' : ''} />
                                {busyId === log.id ? 'Retrying…' : 'Retry'}
                              </button>
                            )}
                          </td>
                        </tr>
                        {expanded && (
                          <tr className="border-b border-border/50 bg-white/[0.02]">
                            <td />
                            <td colSpan={COLS - 1} className="px-4 py-4">
                              <LogDetails log={log} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        {data && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-400">{data.total.toLocaleString()} email{data.total === 1 ? '' : 's'}</p>
          </div>
        )}
        {data && <Pagination page={data.page} totalPages={data.totalPages} onPageChange={(p) => update({ page: String(p) })} />}
      </section>

      <EventsTable />
      {dialog}
    </div>
  )
}
