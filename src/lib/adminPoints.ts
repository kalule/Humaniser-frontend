/**
 * Admin points rules shared by the credit / deduct dialogs. They mirror the server's AdminPointsRules
 * (HumaniseAI.Application/Services/ResearchPoints/ResearchPointsContracts.cs); the server re-checks everything.
 */

export const CREDIT_REASONS = [
  { value: 'PromotionalBonus', label: 'Promotional bonus' },
  { value: 'SupportCompensation', label: 'Customer support compensation' },
  { value: 'BugReportReward', label: 'Bug report reward / goodwill' },
  { value: 'SubscriptionAdjustment', label: 'Subscription adjustment' },
  { value: 'ReferralReward', label: 'Referral reward' },
  { value: 'ManualTopUp', label: 'Manual account top-up' },
  { value: 'Other', label: 'Other (notes required)' },
] as const

export const DEDUCTION_REASONS = [
  { value: 'CorrectionOfEarlierCredit', label: 'Correction of an earlier credit' },
  { value: 'PolicyViolation', label: 'Abuse or policy violation' },
  { value: 'SubscriptionAdjustment', label: 'Subscription adjustment' },
  { value: 'RefundedOutsideTheApp', label: 'Refund issued outside the app' },
  { value: 'Other', label: 'Other (notes required)' },
] as const

export type CreditReason = (typeof CREDIT_REASONS)[number]['value']
export type DeductionReason = (typeof DEDUCTION_REASONS)[number]['value']

export const NOTES_MAX = 2000
export const REFERENCE_MAX = 200
export const MAX_EXPIRY_YEARS = 5

export function reasonLabel(code: string | null | undefined): string {
  if (!code) return ''
  if (code === 'Reversal') return 'Reversal'
  return (
    CREDIT_REASONS.find((r) => r.value === code)?.label.replace(' (notes required)', '') ??
    DEDUCTION_REASONS.find((r) => r.value === code)?.label.replace(' (notes required)', '') ??
    code
  )
}

/** Parses the amount field: a whole number above zero, or null with the reason it isn't one. */
export function parsePoints(raw: string, hardMax: number): { points: number | null; error: string | null } {
  const t = raw.trim().replace(/[,\s]/g, '')
  if (t === '') return { points: null, error: 'Enter a number of points.' }
  if (!/^\d+$/.test(t)) return { points: null, error: 'Use a whole number of points, without decimals or signs.' }
  const n = Number(t)
  if (!Number.isSafeInteger(n) || n <= 0) return { points: null, error: 'Points must be above zero.' }
  if (n > hardMax) return { points: null, error: `No single change may be more than ${hardMax.toLocaleString('en-US')} points.` }
  return { points: n, error: null }
}

/** Today's date (UTC) as yyyy-MM-dd, for the date input's min. */
export function todayUtc(now = new Date()): string {
  return now.toISOString().slice(0, 10)
}

/**
 * The expiry date field (yyyy-MM-dd) as the instant it ends: 23:59:59 UTC that day. Returns an error when the day is
 * already over or more than MAX_EXPIRY_YEARS away.
 */
export function expiryInstant(day: string, now = new Date()): { iso: string | null; error: string | null } {
  if (!day) return { iso: null, error: null }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { iso: null, error: 'Pick a valid date.' }
  const iso = `${day}T23:59:59Z`
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return { iso: null, error: 'Pick a valid date.' }
  if (at.getTime() <= now.getTime()) return { iso: null, error: 'The expiry date must be in the future.' }
  const max = new Date(now)
  max.setUTCFullYear(max.getUTCFullYear() + MAX_EXPIRY_YEARS)
  if (at.getTime() > max.getTime()) return { iso: null, error: `The expiry date can be at most ${MAX_EXPIRY_YEARS} years away.` }
  return { iso, error: null }
}

export function notesError(notes: string, reason: string): string | null {
  if (reason === 'Other' && notes.trim() === '') return 'Add a note explaining the reason "Other".'
  if (notes.length > NOTES_MAX) return `Notes can be at most ${NOTES_MAX} characters.`
  return null
}

/** Whether a credit of `points` will need a second admin, and why, given the admin's limits. */
export function approvalNeeded(
  points: number,
  limits: { maxSingleCredit: number; dailyCreditLimit: number; creditedTodayByYou: number } | undefined,
): string | null {
  if (!limits) return null
  if (points > limits.maxSingleCredit)
    return `Above your single-credit limit of ${limits.maxSingleCredit.toLocaleString('en-US')} points`
  if (limits.creditedTodayByYou + points > limits.dailyCreditLimit)
    return `Above your daily credit limit of ${limits.dailyCreditLimit.toLocaleString('en-US')} points (${limits.creditedTodayByYou.toLocaleString('en-US')} already credited today, UTC)`
  return null
}

/** A fresh key per dialog session: a double click or a retry after a network error writes one transaction. */
export function newRequestKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID().replace(/-/g, '')
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`
}

/** "+5,000" / "−1,500" with a real minus sign. */
export function signedPoints(n: number): string {
  if (n === 0) return '0'
  return `${n > 0 ? '+' : '−'}${Math.abs(n).toLocaleString('en-US')}`
}

/** The server's reason for a refused change (ApiError message, or the raw body's error.message). */
export function pointsErrorMessage(err: unknown, fallback = 'The change was not saved. Try again.'): string {
  const e = err as { message?: unknown; response?: { data?: { error?: { message?: unknown } | string } } } | null
  const data = e?.response?.data?.error
  const candidates = [
    typeof e?.message === 'string' && !/^Request failed with status code/.test(e.message) ? e.message : undefined,
    typeof data === 'string' ? data : typeof data?.message === 'string' ? data.message : undefined,
  ]
  return candidates.find((c): c is string => !!c && c.trim().length > 0) ?? fallback
}
