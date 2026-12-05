import client from './client'
import type { StatSection } from './admin'
import type { PagedResult } from '../types/admin'

// Admin "Communications": email dashboard, logs, one-off sends, announcements, settings and the suppression list.
// Every route is under /api/v1/admin/email and needs the Admin role. The client interceptor unwraps the
// { success, data } envelope, so `r.data` is the payload.

export type EmailStatus =
  | 'Queued'
  | 'Sent'
  | 'Delivered'
  | 'Bounced'
  | 'Complained'
  | 'Failed'
  | 'DeadLettered'
  | 'Suppressed'
  | 'Blocked'

export const EMAIL_STATUSES: EmailStatus[] = [
  'Queued',
  'Sent',
  'Delivered',
  'Bounced',
  'Complained',
  'Failed',
  'DeadLettered',
  'Suppressed',
  'Blocked',
]

/** A log status filter: one status, or "problems" (failed + dead-lettered + bounced + complained). */
export type EmailStatusFilter = EmailStatus | 'problems'

export interface EmailCounts {
  /** Human label for the time window, e.g. "Last 24 hours". */
  window: string
  sent: number
  delivered: number
  bounced: number
  complained: number
  failed: number
  deadLettered: number
  suppressed: number
  blocked: number
}

export interface EmailDashboard {
  asOf: string
  provider: StatSection<{ provider: string; enabled: boolean; sandboxMode: boolean; lastWebhookAt: string | null; webhooks24h: number }>
  last24Hours: StatSection<EmailCounts>
  last7Days: StatSection<EmailCounts>
  queue: StatSection<{ queued: number; retrying: number; deadLettered: number; oldestQueuedAt: string | null }>
  events: StatSection<{ pending: number; retrying: number; deadLettered: number; oldestPendingAt: string | null }>
  audience: StatSection<{ marketingOptedIn: number; suppressed: number }>
}

export interface EmailLog {
  id: string
  template: string
  templateVersion: number | string | null
  category: 'Transactional' | 'Marketing'
  toAddress: string
  toName: string | null
  subject: string
  status: EmailStatus
  attempts: number
  provider: string | null
  providerMessageId: string | null
  lastError: string | null
  userId: string | null
  eventId: string | null
  actorUserId: string | null
  createdAt: string
  sentAt: string | null
  deliveredAt: string | null
  bouncedAt: string | null
  complainedAt: string | null
  failedAt: string | null
  nextAttemptAt: string | null
  canRetry: boolean
}

export interface EmailLogParams {
  page?: number
  pageSize?: number
  status?: EmailStatusFilter | ''
  template?: string
  search?: string
  from?: string
  to?: string
  userId?: string
}

export interface ProblemEvent {
  id: string
  type: string
  userId: string | null
  status: string
  attempts: number
  lastError: string | null
  occurredAt: string
  nextAttemptAt: string | null
}

export interface EmailTemplates {
  all: string[]
  sendable: string[]
}

export type SendableTemplate = 'admin.message' | 'auth.welcome'

export interface AdminSendBody {
  userId: string
  template: SendableTemplate | string
  subject: string
  body: string
  idempotencyKey: string
}

export interface EmailPreview {
  to: string
  subject: string
  html: string
  text: string
  category: string
}

export interface Announcement {
  id: string
  subject: string
  plan: string | null
  recipientCount: number
  createdAt: string
  actorUserId: string | null
}

/** '' = all plans. */
export type AnnouncementPlan = '' | 'Free' | 'Starter' | 'Professional'

export interface AnnouncementAudience {
  plan: string | null
  recipients: number
  asOf: string
}

export interface AnnouncementBody {
  subject: string
  body: string
  plan: string | null
  confirmRecipientCount: number
  idempotencyKey: string
}

export type ConfiguredFlag = 'configured' | 'not configured'

export interface EmailSettings {
  enabled: boolean
  provider: string
  appBaseUrl: string
  transactionalFrom: string
  marketingFrom: string
  supportReplyTo: string
  apiKey: ConfiguredFlag
  webhookSecret: ConfiguredFlag
  smtpHost: string | null
  smtpPassword: ConfiguredFlag | string | null
  outbox: {
    pollIntervalSeconds: number
    batchSize: number
    maxAttempts: number
    backoffBaseSeconds: number
    lockTimeoutSeconds: number
    runWorkers: boolean
  }
  notifications: { lowPointsThreshold: number; pointsExpiryReminderDays: number[]; researchCompleteMinMinutes: number }
  sharing: { linkExpiryDays: number; maxPerUserPerHour: number; maxPerUserPerDay: number }
  sandboxMode: boolean
  sandboxAllowedRecipients: string[]
  marketingRequiresOptIn: boolean
  announcementsPerDay: number
  health: { provider: string; status: 'ok' | 'warning' | 'error'; detail: string; domains: string[] }
  lastWebhookAt: string | null
  webhookUrl: string
}

export type SuppressionScope = 'All' | 'Marketing'

export interface Suppression {
  address: string
  scope: SuppressionScope
  reason: string
  source: string
  detail: string | null
  createdAt: string
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') search.set(k, String(v))
  const s = search.toString()
  return s ? `?${s}` : ''
}

const base = '/api/v1/admin/email'

export const adminEmailApi = {
  dashboard: () => client.get<EmailDashboard>(`${base}/dashboard`).then((r) => r.data),

  logs: (p: EmailLogParams = {}) =>
    client
      .get<PagedResult<EmailLog>>(
        `${base}/logs${qs({ page: p.page, pageSize: p.pageSize, status: p.status, template: p.template, search: p.search, from: p.from, to: p.to, userId: p.userId })}`,
      )
      .then((r) => r.data),

  retryLog: (id: string) => client.post<EmailLog>(`${base}/logs/${id}/retry`).then((r) => r.data),

  events: (p: { page?: number; pageSize?: number } = {}) =>
    client.get<PagedResult<ProblemEvent>>(`${base}/events${qs({ page: p.page, pageSize: p.pageSize })}`).then((r) => r.data),

  retryEvent: (id: string) => client.post<unknown>(`${base}/events/${id}/retry`).then((r) => r.data),

  templates: () => client.get<EmailTemplates>(`${base}/templates`).then((r) => r.data),

  preview: (body: AdminSendBody) => client.post<EmailPreview>(`${base}/send/preview`, body).then((r) => r.data),

  send: (body: AdminSendBody) => client.post<EmailLog>(`${base}/send`, body).then((r) => r.data),

  announcements: () => client.get<Announcement[]>(`${base}/announcements`).then((r) => r.data),

  // The plan key is always sent, empty meaning "all plans", so the request is the same shape for every choice.
  audience: (plan: AnnouncementPlan) =>
    client.get<AnnouncementAudience>(`${base}/announcements/audience?plan=${encodeURIComponent(plan)}`).then((r) => r.data),

  announce: (body: AnnouncementBody) => client.post<Announcement>(`${base}/announcements`, body).then((r) => r.data),

  settings: () => client.get<EmailSettings>(`${base}/settings`).then((r) => r.data),

  suppressions: (p: { page?: number; pageSize?: number; search?: string } = {}) =>
    client
      .get<PagedResult<Suppression>>(`${base}/suppressions${qs({ page: p.page, pageSize: p.pageSize, search: p.search })}`)
      .then((r) => r.data),

  addSuppression: (address: string, note?: string) =>
    client.post<unknown>(`${base}/suppressions`, { address, note: note ?? null }).then((r) => r.data),

  removeSuppression: (address: string, scope: SuppressionScope) =>
    client.delete<unknown>(`${base}/suppressions${qs({ address, scope })}`).then((r) => r.data),
}

// ── Helpers shared by the Communications page ───────────────────────────────

type ErrorLike = {
  isAxiosError?: boolean
  code?: unknown
  message?: unknown
  response?: { status?: number; data?: { error?: { code?: unknown; message?: unknown } | string } }
} | null

/**
 * The backend error code ("count_changed", "no_recipients", "rate_limited", …), or null. The client interceptor
 * turns most errors into a plain { code, message }; a 429 still arrives as the axios error.
 */
export function emailErrorCode(err: unknown): string | null {
  const e = err as ErrorLike
  const inner = e?.response?.data?.error
  if (inner && typeof inner === 'object' && typeof inner.code === 'string') return inner.code.toLowerCase()
  if (e && !e.isAxiosError && !e.response && typeof e.code === 'string') return e.code.toLowerCase()
  return null
}

export function emailErrorMessage(err: unknown, fallback = 'The request failed. Try again.'): string {
  const e = err as ErrorLike
  const inner = e?.response?.data?.error
  const candidates = [
    typeof inner === 'string' ? inner : typeof inner?.message === 'string' ? inner.message : undefined,
    typeof e?.message === 'string' && !/^Request failed with status code/.test(e.message) && !/^Network Error$/.test(e.message)
      ? e.message
      : undefined,
  ]
  return candidates.find((c): c is string => !!c && c.trim().length > 0) ?? fallback
}

export type BadgeTone = 'success' | 'warning' | 'error' | 'default'

/** Sent/Delivered green, Failed amber, DeadLettered/Bounced/Complained red, the rest neutral. */
export function emailStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'Sent':
    case 'Delivered':
      return 'success'
    case 'Failed':
      return 'warning'
    case 'DeadLettered':
    case 'Bounced':
    case 'Complained':
      return 'error'
    default:
      return 'default'
  }
}

/** "DeadLettered" → "Dead-lettered". */
export function emailStatusLabel(status: string): string {
  return status === 'DeadLettered' ? 'Dead-lettered' : status
}

/** One key per composed message; kept across retries of the same click so the server sends it once. */
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
}

export const ADMIN_MESSAGE_SUBJECT_MAX = 150
export const ADMIN_MESSAGE_BODY_MAX = 10_000
