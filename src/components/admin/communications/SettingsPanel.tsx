import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { AlertTriangle, Copy, FlaskConical, Info } from 'lucide-react'
import { adminEmailApi, emailErrorMessage } from '../../../api/adminEmail'
import type { EmailSettings } from '../../../api/adminEmail'
import { Badge } from '../../ui/Badge'
import { formatNumber } from '../../../lib/utils'
import { ErrorLine, Panel, When, smallBtnCls, timeAgo } from './shared'
import { SuppressionList } from './SuppressionList'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4 py-2 border-b border-border/50 last:border-b-0">
      <dt className="text-sm text-slate-400 shrink-0">{label}</dt>
      <dd className="text-sm text-text-main sm:text-right break-words min-w-0">{children}</dd>
    </div>
  )
}

function Secret({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-muted">—</span>
  const configured = value === 'configured'
  return <Badge variant={configured ? 'success' : 'warning'}>{configured ? 'Configured' : 'Not configured'}</Badge>
}

const yesNo = (v: boolean) => (v ? 'Yes' : 'No')
const seconds = (n: number) => `${formatNumber(n)} s`

function ConfigGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted mb-1">{title}</h3>
      <dl>{children}</dl>
    </div>
  )
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Webhook URL copied.')
  } catch {
    toast.error("Couldn't copy. Select the URL and copy it by hand.")
  }
}

function Effective({ s }: { s: EmailSettings }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-10 gap-y-6">
      <ConfigGroup title="Sending">
        <Row label="Enabled">{s.enabled ? 'Yes' : <span className="text-amber-300">No, paused</span>}</Row>
        <Row label="Provider">{s.provider}</Row>
        <Row label="App base URL">{s.appBaseUrl || '—'}</Row>
        <Row label="Transactional from">{s.transactionalFrom || '—'}</Row>
        <Row label="Marketing from">{s.marketingFrom || '—'}</Row>
        <Row label="Support reply-to">{s.supportReplyTo || '—'}</Row>
      </ConfigGroup>
      <ConfigGroup title="Credentials">
        <Row label="API key"><Secret value={s.apiKey} /></Row>
        <Row label="Webhook secret"><Secret value={s.webhookSecret} /></Row>
        <Row label="SMTP host">{s.smtpHost || '—'}</Row>
        <Row label="SMTP password"><Secret value={s.smtpPassword} /></Row>
      </ConfigGroup>
      <ConfigGroup title="Outbox">
        <Row label="Poll interval">{seconds(s.outbox.pollIntervalSeconds)}</Row>
        <Row label="Batch size">{formatNumber(s.outbox.batchSize)}</Row>
        <Row label="Max attempts">{formatNumber(s.outbox.maxAttempts)}</Row>
        <Row label="Backoff base">{seconds(s.outbox.backoffBaseSeconds)}</Row>
        <Row label="Lock timeout">{seconds(s.outbox.lockTimeoutSeconds)}</Row>
        <Row label="Workers run on this server">{yesNo(s.outbox.runWorkers)}</Row>
      </ConfigGroup>
      <ConfigGroup title="Notifications">
        <Row label="Low points warning below">{formatNumber(s.notifications.lowPointsThreshold)} points</Row>
        <Row label="Points expiry reminders">
          {s.notifications.pointsExpiryReminderDays.length
            ? `${s.notifications.pointsExpiryReminderDays.join(', ')} days before`
            : 'None'}
        </Row>
        <Row label="Research complete email after">{formatNumber(s.notifications.researchCompleteMinMinutes)} min of work</Row>
      </ConfigGroup>
      <ConfigGroup title="Document sharing">
        <Row label="Link expiry">{formatNumber(s.sharing.linkExpiryDays)} days</Row>
        <Row label="Max shares per user">
          {formatNumber(s.sharing.maxPerUserPerHour)} per hour · {formatNumber(s.sharing.maxPerUserPerDay)} per day
        </Row>
      </ConfigGroup>
      <ConfigGroup title="Marketing and sandbox">
        <Row label="Marketing needs opt-in">{yesNo(s.marketingRequiresOptIn)}</Row>
        <Row label="Announcements per day">{formatNumber(s.announcementsPerDay)}</Row>
        <Row label="Sandbox mode">{s.sandboxMode ? <span className="text-amber-300">On</span> : 'Off'}</Row>
        <Row label="Sandbox allowed recipients">
          {s.sandboxAllowedRecipients.length ? (
            <span className="inline-flex flex-col sm:items-end">
              {s.sandboxAllowedRecipients.map((r) => <span key={r} className="break-all">{r}</span>)}
            </span>
          ) : (
            'None'
          )}
        </Row>
      </ConfigGroup>
    </div>
  )
}

export function SettingsPanel() {
  const { data: s, isLoading, isError, error, refetch } = useQuery({ queryKey: ['admin-email-settings'], queryFn: adminEmailApi.settings })

  return (
    <div className="space-y-8">
      <p className="flex items-start gap-2 text-xs text-slate-400">
        <Info size={14} className="mt-px shrink-0" aria-hidden />
        Read-only. These settings are changed in the server configuration (the Email section), not here. Secrets are never shown.
      </p>

      {isError && <ErrorLine message={emailErrorMessage(error, "Couldn't load the email settings.")} onRetry={() => void refetch()} />}
      {isLoading && <p className="text-sm text-slate-400">Loading settings…</p>}

      {s && (
        <>
          {!s.enabled && (
            <div role="alert" className="flex items-start gap-3 rounded-lg border border-amber-400/40 bg-amber-400/10 px-5 py-4 text-sm text-amber-200">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              Sending is paused — emails are queued and will go out when Email:Enabled is turned back on.
            </div>
          )}
          {s.sandboxMode && (
            <div role="alert" className="flex items-start gap-3 rounded-lg border border-amber-400/40 bg-amber-400/10 px-5 py-4 text-sm text-amber-200">
              <FlaskConical size={16} className="mt-0.5 shrink-0" />
              <span>
                Sandbox mode is on — only {s.sandboxAllowedRecipients.length ? 'the allowed recipients listed below' : 'allowed recipients (none are set)'} get
                real email. Everyone else's email is blocked.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel
              title="Provider health"
              description={`Checked against ${s.health.provider}`}
              actions={
                <Badge variant={s.health.status === 'ok' ? 'success' : s.health.status === 'warning' ? 'warning' : 'error'}>
                  {s.health.status === 'ok' ? 'Healthy' : s.health.status === 'warning' ? 'Warning' : 'Error'}
                </Badge>
              }
            >
              {s.health.detail && <p className="text-sm text-slate-200 mb-3 break-words">{s.health.detail}</p>}
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted mb-1">Sending domains</h3>
              {s.health.domains.length ? (
                <ul className="space-y-1">
                  {s.health.domains.map((d) => (
                    <li key={d} className="text-sm text-text-main break-all">{d}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">None reported.</p>
              )}
            </Panel>

            <Panel title="Delivery webhook" description="Paste this URL into the provider so delivery, bounce and complaint reports reach us.">
              <div className="flex flex-wrap items-center gap-2">
                <code className="flex-1 min-w-0 break-all rounded-md border border-border bg-dark px-3 py-2 text-xs text-slate-200">{s.webhookUrl}</code>
                <button type="button" onClick={() => void copy(s.webhookUrl)} className={smallBtnCls} aria-label="Copy webhook URL">
                  <Copy size={13} /> Copy
                </button>
              </div>
              <p className="mt-3 text-xs text-slate-400">
                Last report received:{' '}
                {s.lastWebhookAt ? (
                  <>
                    <When iso={s.lastWebhookAt} className="text-slate-200" /> ({timeAgo(s.lastWebhookAt)})
                  </>
                ) : (
                  <span className="text-slate-200">never</span>
                )}
              </p>
            </Panel>
          </div>

          <Panel title="Effective configuration" description="What the server is running with now.">
            <Effective s={s} />
          </Panel>
        </>
      )}

      <SuppressionList />
    </div>
  )
}
