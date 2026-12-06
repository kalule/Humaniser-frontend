import client from './client'
import type {
  AdminPayment,
  AdminPlan,
  AdminSubscription,
  AdminUserDetail,
  AdminUserListItem,
  AuditLogEntry,
  EntitlementMatrixEntry,
  PagedResult,
  Role,
  UpdatePlanRequest,
} from '../types/admin'

/** R27 run measurements: per section and per run, in milliseconds. */
export interface ProposalRunSection {
  code: string; evidenceMs: number; draftMs: number; verifyMs: number; repairMs: number; waitMs: number
  modelCalls: number; tokensIn: number; tokensOut: number; model: string | null; costUsd: number | null; outcome: string; reason: string | null
}
export interface ProposalRunMetrics {
  runId: string; attempt: number; startedAt: string; endedAt: string; wallClockMs: number; waitingForReviewBeforeMs: number
  finalStatus: string; reason: string | null; approvalMode: string; sections: ProposalRunSection[]
  held: { code: string; state: string; reason: string }[]; spanRepairs: number; modelCalls: number
  costUsd: number | null; researchPoints: number | null; bucketsMs: Record<string, number>; largestBucket: string | null
}
export interface ProposalRunReport {
  summary: { runs: number; wallClockMs: number; waitingForReviewMs: number; bucketsMs: Record<string, number>; largestBucket: string | null
    sectionsHeld: number; spanRepairs: number; costUsd: number | null; researchPoints: number | null }
  runs: { projectId: string; recordedAt: string; metrics: ProposalRunMetrics }[]
}

/** One overview section: "ok" with data, or "error" with a message and no data. Never a silent zero. */
export interface StatSection<T> {
  status: 'ok' | 'error'
  error: string | null
  data: T | null
}

export interface PointsOverview {
  totalAllocated: number
  subscriptionAllocated: number
  freeAllocated: number
  topUps: number
  totalConsumed: number
  outstandingAvailable: number
  outstandingReserved: number
  adminCreditsIssued: number
  bugGoodwillCreditsIssued: number
  adminDeductions: number
  expired: number
  pendingApprovals: number
  walletMismatches: number
  enforcementMode: string
}

/**
 * GET /api/v1/admin/stats. Every window is UTC: "today" starts at 00:00 UTC, 7/30 days are rolling, payment,
 * cancelled-subscription and points totals are all-time. users.free + users.paid always equals users.total.
 */
export interface AdminStats {
  asOf: string
  users: StatSection<{
    total: number
    free: number
    paid: number
    starter: number
    professional: number
    active: number
    newToday: number
    newLast7Days: number
  }>
  subscriptions: StatSection<{ active: number; cancelled: number }>
  payments: StatSection<{ succeeded: number; failed: number; pending: number; cancelled: number }>
  usage: StatSection<{ wordsToday: number; wordsLast7Days: number; wordsLast30Days: number; lastUsageAt: string | null }>
  points: StatSection<PointsOverview>
  /** 30 entries, oldest first, zero-filled. */
  signupsByDay: StatSection<DayCount[]>
  wordsByTone: StatSection<ToneWords[]>
  recentUsers: StatSection<AdminUser[]>
}

export interface AdminUser {
  id: string
  email: string
  plan: string
  wordsUsed: number
  createdAt: string
  isEmailVerified: boolean
}

export interface DayCount {
  /** yyyy-MM-dd, UTC */
  date: string
  count: number
}

export interface ToneWords {
  tone: string
  words: number
  requests: number
}

export interface AdminUsersParams {
  page?: number
  pageSize?: number
  search?: string
  plan?: string
}

export interface AdminSubscriptionsParams {
  page?: number
  pageSize?: number
  status?: string
  plan?: string
}

export interface AdminPaymentsParams {
  page?: number
  pageSize?: number
  status?: string
  userId?: string
  from?: string
  to?: string
}

export interface AdminAuditLogParams {
  page?: number
  pageSize?: number
  adminUserId?: string
  action?: string
}

function toQueryString(params: object): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export const adminApi = {
  getStats: (refresh = false) =>
    client.get<AdminStats>(`/api/v1/admin/stats${refresh ? '?refresh=true' : ''}`),
  getUsage: () => client.get('/api/v1/admin/usage'),

  /** Addendum R3, R27: stored proposal-run measurements and their totals (read-only). */
  getProposalRuns: (days = 14, projectId?: string) =>
    client.get<ProposalRunReport>(`/api/v1/admin/proposal-runs?days=${days}${projectId ? `&projectId=${projectId}` : ''}`),

  getUsers: (params: AdminUsersParams = {}) =>
    client.get<PagedResult<AdminUserListItem>>(`/api/v1/admin/users${toQueryString(params)}`),

  getUserDetail: (id: string) => client.get<AdminUserDetail>(`/api/v1/admin/users/${id}`),

  updateUserRole: (id: string, role: Role) =>
    client.put(`/api/v1/admin/users/${id}/role`, { role }),

  updateUserStatus: (id: string, status: 'Active' | 'Suspended') =>
    client.put(`/api/v1/admin/users/${id}/status`, { status }),

  updateUserPlan: (id: string, body: { plan: string; customWordLimit?: number; customCreditLimit?: number }) =>
    client.put(`/api/v1/admin/users/${id}/plan`, body),

  resetUsage: (id: string) => client.post(`/api/v1/admin/users/${id}/reset-usage`),

  getSubscriptions: (params: AdminSubscriptionsParams = {}) =>
    client.get<PagedResult<AdminSubscription>>(`/api/v1/admin/subscriptions${toQueryString(params)}`),

  getPayments: (params: AdminPaymentsParams = {}) =>
    client.get<PagedResult<AdminPayment>>(`/api/v1/admin/payments${toQueryString(params)}`),

  getAdminPlans: () => client.get<AdminPlan[]>('/api/v1/admin/plans'),

  updatePlan: (id: string, body: UpdatePlanRequest) =>
    client.put<AdminPlan>(`/api/v1/admin/plans/${id}`, body),

  getEntitlementMatrix: () => client.get<EntitlementMatrixEntry[]>('/api/v1/admin/entitlements'),

  getAuditLog: (params: AdminAuditLogParams = {}) =>
    client.get<PagedResult<AuditLogEntry>>(`/api/v1/admin/audit-log${toQueryString(params)}`),
}
