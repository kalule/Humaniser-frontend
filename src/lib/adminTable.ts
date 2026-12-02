/**
 * Pure helpers behind the admin list pages (AdminDataTable and friends). Kept free of React so they can be unit tested
 * in Node. Nothing here sorts or searches rows: every list is filtered by the server, which sees all rows, not one page.
 */

// ─── URL state ────────────────────────────────────────────────────────────────

/** Read `page` from the query string. Missing, non-numeric or < 1 all mean page 1. */
export function readPage(params: URLSearchParams): number {
  const n = Number(params.get('page'))
  return Number.isInteger(n) && n >= 1 ? n : 1
}

/** Read the named filters from the query string. A missing filter is ''. */
export function readFilters<K extends string>(params: URLSearchParams, keys: readonly K[]): Record<K, string> {
  const out = {} as Record<K, string>
  for (const k of keys) out[k] = params.get(k) ?? ''
  return out
}

/**
 * Apply filter changes to a query string. Empty values are removed so the URL stays short, and the page is reset to 1
 * (the param is dropped) whenever a filter actually changes: page 3 of the old result is meaningless for the new one.
 * Unrelated params are kept.
 */
export function withFilters(params: URLSearchParams, changes: Record<string, string | null | undefined>): URLSearchParams {
  const next = new URLSearchParams(params)
  let changed = false
  for (const [k, raw] of Object.entries(changes)) {
    const v = (raw ?? '').trim()
    if ((params.get(k) ?? '') === v) continue
    changed = true
    if (v) next.set(k, v)
    else next.delete(k)
  }
  if (changed) next.delete('page')
  return next
}

/** Set the page in a query string. Page 1 drops the param. */
export function withPage(params: URLSearchParams, page: number): URLSearchParams {
  const next = new URLSearchParams(params)
  if (page <= 1) next.delete('page')
  else next.set('page', String(Math.floor(page)))
  return next
}

/** The API binds userId/adminUserId as Guid and answers 400 to anything else, so a hand-edited URL is checked first. */
export function isGuid(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
}

// ─── Result count ─────────────────────────────────────────────────────────────

/** "Showing 21–40 of 132 payments". Uses the server total, never the length of the page. */
export function resultRangeText(page: number, pageSize: number, shown: number, total: number, noun: string): string {
  if (total === 0 || shown === 0) return `No ${noun} match`
  const start = (page - 1) * pageSize + 1
  const end = start + shown - 1
  return `Showing ${start.toLocaleString('en-US')}–${end.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} ${noun}`
}

// ─── CSV ──────────────────────────────────────────────────────────────────────

/**
 * One CSV cell. Quotes when needed, and prefixes a leading =, +, -, @ (or tab/CR) with an apostrophe so a spreadsheet
 * does not run it as a formula: emails, failure reasons and audit details come from users.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  let s = String(value)
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')
}

// ─── Dates ────────────────────────────────────────────────────────────────────

/** "Dec 2, 2026, 14:05" in the viewer's time zone. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
}

/**
 * Turn a date-input value ("2026-12-02", the viewer's local day) into the UTC instant the API filters on.
 * The API's `to` is inclusive (`CreatedAt <= to`), so the end of a range is the last millisecond of that local day;
 * sending the bare date would silently drop the whole last day. Invalid input gives undefined (no filter).
 */
export function dayBoundIso(day: string, edge: 'start' | 'end'): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined
  const d = new Date(`${day}T${edge === 'start' ? '00:00:00.000' : '23:59:59.999'}`)
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
}

/** "45 min", "5 h", "3 days". */
export function formatAge(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return `${h} h`
  return `${Math.floor(h / 24)} days`
}

// ─── Payments ─────────────────────────────────────────────────────────────────

export const PENDING_STALE_MS = 24 * 60 * 60 * 1000

/** How long a Pending payment has been waiting, and whether it is past 24 hours. Null for any other status. */
export function pendingAge(payment: { status: string; createdAt: string }, now: number = Date.now()): { label: string; stale: boolean } | null {
  if (payment.status !== 'Pending') return null
  const created = new Date(payment.createdAt).getTime()
  if (Number.isNaN(created)) return null
  const age = now - created
  return { label: formatAge(age), stale: age > PENDING_STALE_MS }
}

/** "GBP 1,234.50": two decimals, grouped. */
export function formatMoney(amount: number, currency: string): string {
  return `${currency} ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// ─── Subscriptions ────────────────────────────────────────────────────────────

export const EXPIRING_SOON_DAYS = 7

export type PeriodFlag =
  | { kind: 'expired'; label: string }
  | { kind: 'ended'; label: string }
  | { kind: 'ending'; label: string }
  | { kind: 'renewing'; label: string }
  | null

/**
 * What to flag about a subscription's period end:
 * - expired: the period has ended but the subscription still counts as live (Active, Trialing, PastDue), so renewal
 *   or cancellation never landed. This is the one that needs a look.
 * - ended: a Cancelled subscription past its end. Expected, shown quietly.
 * - ending: ends within 7 days and will not renew (cancelled, or auto-renew off).
 * - renewing: renews within 7 days.
 */
export function subscriptionPeriodFlag(
  sub: { status: string; currentPeriodEnd: string; cancelAtPeriodEnd: boolean },
  now: number = Date.now(),
): PeriodFlag {
  const end = new Date(sub.currentPeriodEnd).getTime()
  if (Number.isNaN(end)) return null
  const ms = end - now
  if (ms <= 0) {
    return sub.status === 'Cancelled'
      ? { kind: 'ended', label: 'Ended' }
      : { kind: 'expired', label: `Expired ${formatAge(-ms)} ago` }
  }
  const days = Math.ceil(ms / 86_400_000)
  if (days > EXPIRING_SOON_DAYS) return null
  const when = days <= 1 ? 'within a day' : `in ${days} days`
  return sub.cancelAtPeriodEnd || sub.status === 'Cancelled'
    ? { kind: 'ending', label: `Ends ${when}` }
    : { kind: 'renewing', label: `Renews ${when}` }
}

// ─── Audit log ────────────────────────────────────────────────────────────────

/** Pretty-print an audit entry's JSON details; non-JSON text is returned as is. */
export function prettyDetails(details?: string | null): string {
  if (!details) return ''
  try {
    return JSON.stringify(JSON.parse(details), null, 2)
  } catch {
    return details
  }
}

/** One-line summary of audit details: `from: Free → to: Pro`, `status: Suspended`. Falls back to the raw text. */
export function summariseDetails(details?: string | null): string {
  if (!details) return ''
  try {
    const v: unknown = JSON.parse(details)
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const o = v as Record<string, unknown>
      if ('from' in o && 'to' in o && Object.keys(o).length === 2) return `${fmt(o.from)} → ${fmt(o.to)}`
      return Object.entries(o).map(([k, x]) => `${k}: ${fmt(x)}`).join(', ')
    }
    return fmt(v)
  } catch {
    return details
  }
}

function fmt(v: unknown): string {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}
