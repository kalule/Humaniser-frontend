import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Megaphone, RefreshCw, Users } from 'lucide-react'
import {
  ADMIN_MESSAGE_BODY_MAX,
  ADMIN_MESSAGE_SUBJECT_MAX,
  adminEmailApi,
  emailErrorCode,
  emailErrorMessage,
  newIdempotencyKey,
} from '../../../api/adminEmail'
import type { AnnouncementPlan } from '../../../api/adminEmail'
import { planDisplayName } from '../../../lib/planNames'
import { formatNumber } from '../../../lib/utils'
import { useConfirm } from '../../ui/ConfirmDialog'
import { CharCount, EmptyRow, ErrorLine, Panel, SkeletonRows, When, fieldCls, labelCls, primaryBtnCls, selectCls, smallBtnCls, thCls } from './shared'
import { EMAIL_DASHBOARD_KEY } from './CommsDashboard'

const PLANS: { value: AnnouncementPlan; label: string }[] = [
  { value: '', label: 'All plans' },
  { value: 'Free', label: 'Free' },
  { value: 'Starter', label: 'Starter' },
  { value: 'Professional', label: 'Professional' },
]

const planLabel = (plan: string | null) => (plan ? planDisplayName(plan) : 'All plans')

export function AnnouncementsPanel() {
  const queryClient = useQueryClient()
  const { confirm, dialog } = useConfirm()
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [plan, setPlan] = useState<AnnouncementPlan>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const audience = useQuery({
    queryKey: ['admin-email-audience', plan],
    queryFn: () => adminEmailApi.audience(plan),
  })
  const past = useQuery({ queryKey: ['admin-email-announcements'], queryFn: adminEmailApi.announcements })

  // One key per composed announcement; kept across retries of the same send so it can never go out twice.
  const signature = useMemo(() => JSON.stringify([subject, body, plan]), [subject, body, plan])
  const [round, setRound] = useState(0)
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey)
  useEffect(() => {
    setIdempotencyKey(newIdempotencyKey())
    setError(null)
  }, [signature, round])

  const s = subject.trim()
  const b = body.trim()
  const fieldsOk = s.length > 0 && s.length <= ADMIN_MESSAGE_SUBJECT_MAX && b.length > 0 && b.length <= ADMIN_MESSAGE_BODY_MAX
  const count = audience.data?.recipients ?? null
  const audienceText = planLabel(plan === '' ? null : plan)

  const send = async () => {
    if (!fieldsOk || count === null) return
    setError(null)
    let confirmCount = count
    let changedFrom: number | null = null
    // count_changed: the audience moved between the count and the send. Re-fetch it and ask again with the new number.
    for (;;) {
      const ok = await confirm({
        title: `Send this announcement to ${formatNumber(confirmCount)} ${confirmCount === 1 ? 'person' : 'people'}?`,
        message: (
          <>
            {changedFrom !== null && (
              <span className="block mb-2 font-medium text-amber-700">
                The audience changed from {formatNumber(changedFrom)} to {formatNumber(confirmCount)} while you were confirming.
              </span>
            )}
            “{s}” goes to every opted-in user on {audienceText === 'All plans' ? 'every plan' : `the ${audienceText} plan`}: exactly{' '}
            <strong>{formatNumber(confirmCount)}</strong> email{confirmCount === 1 ? '' : 's'}. It cannot be recalled.
          </>
        ),
        confirmLabel: `Send to ${formatNumber(confirmCount)}`,
        tone: 'warning',
      })
      if (!ok) return
      setBusy(true)
      try {
        const sent = await adminEmailApi.announce({ subject: s, body: b, plan: plan || null, confirmRecipientCount: confirmCount, idempotencyKey })
        toast.success(`Announcement queued for ${formatNumber(sent.recipientCount)} ${sent.recipientCount === 1 ? 'person' : 'people'}.`)
        setSubject('')
        setBody('')
        setRound((n) => n + 1)
        void queryClient.invalidateQueries({ queryKey: ['admin-email-announcements'] })
        void queryClient.invalidateQueries({ queryKey: ['admin-email-logs'] })
        void queryClient.invalidateQueries({ queryKey: EMAIL_DASHBOARD_KEY })
        return
      } catch (e) {
        const code = emailErrorCode(e)
        if (code === 'count_changed') {
          const fresh = await audience.refetch()
          const n = fresh.data?.recipients
          if (n === undefined || fresh.isError) {
            setError('The audience changed and the new count could not be loaded. Refresh the count and try again.')
            return
          }
          if (n === 0) {
            setError('Nobody in this audience has opted in to announcements any more.')
            return
          }
          changedFrom = confirmCount
          confirmCount = n
          continue
        }
        if (code === 'no_recipients') void audience.refetch()
        setError(
          code === 'rate_limited'
            ? emailErrorMessage(e, 'The daily announcement limit is reached. Try again tomorrow (UTC).')
            : emailErrorMessage(e, 'The announcement was not sent. Try again.'),
        )
        return
      } finally {
        setBusy(false)
      }
    }
  }

  return (
    <div className="space-y-8 max-w-4xl">
      <Panel
        title="New announcement"
        description="Sent once, right away, to every user who opted in to announcements. No scheduling."
      >
        <div className="space-y-4">
          <fieldset disabled={busy} className="space-y-4">
            <div>
              <label htmlFor="ann-plan" className={labelCls}>Who gets it</label>
              <select id="ann-plan" value={plan} onChange={(e) => setPlan(e.target.value as AnnouncementPlan)} className={selectCls}>
                {PLANS.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </div>

            <div className="rounded-md border border-border bg-white/[0.03] px-4 py-3" aria-live="polite">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-2 text-sm text-text-main">
                  <Users size={15} className="text-indigo-300" aria-hidden />
                  {audience.isLoading ? (
                    'Counting recipients…'
                  ) : count === null ? (
                    <span className="text-muted">— recipients (count not loaded)</span>
                  ) : (
                    <span>
                      <strong className="tabular-nums">{formatNumber(count)}</strong> opted-in user{count === 1 ? '' : 's'} will get this
                      {plan ? ` (${audienceText} plan)` : ''}
                    </span>
                  )}
                </p>
                <button type="button" onClick={() => void audience.refetch()} disabled={audience.isFetching} className={smallBtnCls}>
                  <RefreshCw size={13} className={audience.isFetching ? 'animate-spin' : ''} /> Recount
                </button>
              </div>
              {audience.data && (
                <p className="mt-1 text-xs text-slate-400">
                  Counted <When iso={audience.data.asOf} />.
                </p>
              )}
              {audience.isError && <ErrorLine message={emailErrorMessage(audience.error, "Couldn't count the recipients.")} onRetry={() => void audience.refetch()} className="mt-2 text-xs" />}
              <p className="mt-2 text-xs text-slate-400">
                Only users who opted in to announcements are included. Every email carries an unsubscribe link.
              </p>
            </div>

            <div>
              <div className="flex items-baseline justify-between">
                <label htmlFor="ann-subject" className={labelCls}>Subject</label>
                <CharCount value={s} max={ADMIN_MESSAGE_SUBJECT_MAX} />
              </div>
              <input id="ann-subject" type="text" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={ADMIN_MESSAGE_SUBJECT_MAX + 50} className={fieldCls} />
            </div>
            <div>
              <div className="flex items-baseline justify-between">
                <label htmlFor="ann-body" className={labelCls}>Message</label>
                <CharCount value={b} max={ADMIN_MESSAGE_BODY_MAX} />
              </div>
              <textarea id="ann-body" rows={10} value={body} onChange={(e) => setBody(e.target.value)} aria-describedby="ann-body-hint" className={fieldCls} />
              <p id="ann-body-hint" className="mt-1 text-xs text-slate-400">Plain text. Leave a blank line to start a new paragraph.</p>
            </div>
          </fieldset>

          {error && <ErrorLine message={error} />}

          <div className="flex flex-wrap items-center justify-end gap-3">
            {count === 0 && <span className="text-xs text-amber-200">Nobody in this audience has opted in.</span>}
            <button type="button" onClick={() => void send()} disabled={busy || !fieldsOk || count === null || count === 0 || audience.isFetching} className={primaryBtnCls}>
              <Megaphone size={14} /> {busy ? 'Sending…' : count ? `Send to ${formatNumber(count)}…` : 'Send…'}
            </button>
          </div>
        </div>
      </Panel>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text-main">Past announcements</h2>
        {past.isError && <ErrorLine message={emailErrorMessage(past.error, "Couldn't load past announcements.")} onRetry={() => void past.refetch()} />}
        <div className="bg-card border border-border rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border bg-white/[0.02]">
                  {['Sent', 'Subject', 'Audience', 'Recipients'].map((h) => (
                    <th key={h} className={thCls}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {past.isLoading ? (
                  <SkeletonRows rows={3} cols={4} />
                ) : past.isError && !past.data ? (
                  <EmptyRow cols={4}>Not loaded.</EmptyRow>
                ) : (past.data ?? []).length === 0 ? (
                  <EmptyRow cols={4}>No announcements sent yet.</EmptyRow>
                ) : (
                  past.data!.map((a) => (
                    <tr key={a.id} className="border-b border-border/50 last:border-b-0 hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3 text-sm text-muted whitespace-nowrap"><When iso={a.createdAt} /></td>
                      <td className="px-4 py-3 text-sm text-text-main break-words max-w-[360px]">{a.subject}</td>
                      <td className="px-4 py-3 text-sm text-muted">{planLabel(a.plan)}</td>
                      <td className="px-4 py-3 text-sm text-text-main tabular-nums">{formatNumber(a.recipientCount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        {past.data && past.data.length >= 50 && <p className="text-xs text-slate-400">Showing the latest 50.</p>}
      </section>
      {dialog}
    </div>
  )
}
