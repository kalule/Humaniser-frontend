import client from './client'

/** GET /api/v1/admin/points/users/:id/summary */
export interface AdminPointsSummary {
  userId: string
  availablePoints: number
  balance: number
  reservedPoints: number
  totalCredited: number
  totalSubscriptionAllocations: number
  totalFreeAllocations: number
  totalTopUps: number
  totalAdminCredits: number
  totalBugGoodwillCredits: number
  totalAdminDeductions: number
  totalConsumed: number
  totalRefunded: number
  totalReversed: number
  totalExpired: number
  expiringPoints: { lotId: string; source: string; remainingPoints: number; expiresAt: string }[]
  reconciled: boolean
  /** Shadow = features record would-be points but charge nothing yet. */
  enforcementMode: string
  pendingApprovals: number
}

export interface AdminLedgerEntry {
  id: string
  sequence: number
  kind: string
  kindLabel: string
  points: number
  balanceBefore: number
  balanceAfter: number
  reservedAfter: number
  unappliedPoints: number
  reason: string
  reasonCode: string | null
  adminNotes: string | null
  externalReference: string | null
  actorUserId: string | null
  actorName: string | null
  approvedByUserId: string | null
  approvedByName: string | null
  relatedEntryId: string | null
  reversedByEntryId: string | null
  canReverse: boolean
  expiresAt: string | null
  aiOperationId: string | null
  createdAt: string
}

export interface PagedPoints<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export type HistoryFilter = 'all' | 'allocations' | 'admin' | 'usage' | 'reversals' | 'expiry' | 'holds'

export interface AdminPointsLimits {
  maxSingleCredit: number
  dailyCreditLimit: number
  hardMaxPerTransaction: number
  creditedTodayByYou: number
  remainingToday: number
}

export type AdminPointsOutcome = 'Applied' | 'AlreadyApplied' | 'NeedsApproval'

export interface AdminPointsResult {
  outcome: AdminPointsOutcome
  userId: string
  ledgerEntryId: string | null
  points: number
  balanceBefore: number
  balanceAfter: number
  availableAfter: number
  shortfallPoints: number
  approvalRequestId: string | null
  limitExceeded: string | null
}

export interface PointAdjustmentRequest {
  id: string
  userId: string
  userEmail: string
  requestedByUserId: string
  requestedByName: string
  points: number
  reasonCode: string
  adminNotes: string | null
  externalReference: string | null
  expiresAt: string | null
  limitExceeded: string
  status: 'Pending' | 'Approved' | 'Rejected'
  reviewedByUserId: string | null
  reviewedByName: string | null
  reviewedAt: string | null
  reviewNote: string | null
  ledgerEntryId: string | null
  createdAt: string
}

export interface ReconciliationReport {
  asOf: string
  walletsChecked: number
  mismatches: number
  rows: { userId: string; email: string; walletBalance: number; ledgerBalance: number; lotBalance: number; walletReserved: number; ledgerReserved: number }[]
}

export interface CreditPointsBody {
  points: number
  reason: string
  notes?: string
  externalReference?: string
  expiresAt?: string
  idempotencyKey: string
  /** Personal note shown to the user in the "points added" email (unlike notes, which stay internal). */
  userNote?: string
}

export interface DeductPointsBody {
  points: number
  reason: string
  notes?: string
  idempotencyKey: string
}

function qs(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') search.set(k, String(v))
  const s = search.toString()
  return s ? `?${s}` : ''
}

const base = '/api/v1/admin/points'

export const adminPointsApi = {
  summary: (userId: string) => client.get<AdminPointsSummary>(`${base}/users/${userId}/summary`).then((r) => r.data),

  history: (userId: string, p: { page?: number; pageSize?: number; filter?: HistoryFilter; from?: string; to?: string } = {}) =>
    client
      .get<PagedPoints<AdminLedgerEntry>>(
        `${base}/users/${userId}/history${qs({ page: p.page, pageSize: p.pageSize, filter: p.filter === 'all' ? undefined : p.filter, from: p.from, to: p.to })}`,
      )
      .then((r) => r.data),

  credit: (userId: string, body: CreditPointsBody) =>
    client.post<AdminPointsResult>(`${base}/users/${userId}/credit`, body).then((r) => r.data),

  deduct: (userId: string, body: DeductPointsBody) =>
    client.post<AdminPointsResult>(`${base}/users/${userId}/deduct`, body).then((r) => r.data),

  reverse: (entryId: string, body: { reason: string; notes?: string }) =>
    client.post<AdminPointsResult>(`${base}/entries/${entryId}/reverse`, body).then((r) => r.data),

  limits: () => client.get<AdminPointsLimits>(`${base}/limits`).then((r) => r.data),

  approvals: (status?: 'Pending' | 'Approved' | 'Rejected', userId?: string) =>
    client.get<PointAdjustmentRequest[]>(`${base}/approvals${qs({ status, userId })}`).then((r) => r.data),

  approve: (requestId: string, note?: string) =>
    client
      .post<{ request: PointAdjustmentRequest; result: AdminPointsResult }>(`${base}/approvals/${requestId}/approve`, { note })
      .then((r) => r.data),

  reject: (requestId: string, note?: string) =>
    client.post<PointAdjustmentRequest>(`${base}/approvals/${requestId}/reject`, { note }).then((r) => r.data),

  reconciliation: () => client.get<ReconciliationReport>(`${base}/reconciliation`).then((r) => r.data),
}
