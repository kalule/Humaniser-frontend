import { describe, expect, it } from 'vitest'
import { assertStatsShape } from './AdminOverviewPage'

const ok = <T,>(data: T) => ({ status: 'ok', error: null, data })

const current = {
  asOf: '2026-12-02T08:00:00Z',
  users: ok({ total: 62, free: 52, paid: 10, starter: 7, professional: 3, active: 62, newToday: 0, newLast7Days: 10 }),
  subscriptions: ok({ active: 8, cancelled: 1 }),
  payments: ok({ succeeded: 10, failed: 0, pending: 4, cancelled: 0 }),
  usage: ok({ wordsToday: 0, wordsLast7Days: 0, wordsLast30Days: 0, lastUsageAt: null }),
  points: { status: 'error', error: 'Could not load points.', data: null },
  signupsByDay: ok([]),
  wordsByTone: ok([]),
  recentUsers: ok([]),
}

describe('assertStatsShape', () => {
  it('accepts the current sectioned response, including a section that failed on its own', () => {
    expect(assertStatsShape(current)).toBe(current)
  })

  it('rejects the old flat response instead of letting the page crash', () => {
    const old = {
      asOf: '2026-12-02T08:00:00Z',
      totalUsers: 62,
      usersByPlan: { free: 52, pro: 7, unlimited: 3 },
      payments: { succeeded: 10, failed: 0, pending: 4, cancelled: 0 },
      signupsByDay: [],
      wordsByTone: [],
      recentUsers: [],
    }
    expect(() => assertStatsShape(old)).toThrow(/older format/)
  })

  it('rejects an empty body', () => {
    expect(() => assertStatsShape(null)).toThrow(/older format/)
  })
})
