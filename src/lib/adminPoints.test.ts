import { describe, expect, it } from 'vitest'
import { approvalNeeded, expiryInstant, notesError, parsePoints, pointsErrorMessage, signedPoints } from './adminPoints'

describe('parsePoints', () => {
  it('accepts whole positive numbers, with thousands separators', () => {
    expect(parsePoints('5000', 1_000_000)).toEqual({ points: 5000, error: null })
    expect(parsePoints(' 5,000 ', 1_000_000)).toEqual({ points: 5000, error: null })
  })

  it.each([
    ['', /Enter a number/],
    ['0', /above zero/],
    ['-5', /whole number/],
    ['12.5', /whole number/],
    ['1e3', /whole number/],
    ['abc', /whole number/],
    ['1000001', /more than 1,000,000/],
  ])('rejects %p', (raw, message) => {
    const r = parsePoints(raw, 1_000_000)
    expect(r.points).toBeNull()
    expect(r.error).toMatch(message)
  })
})

describe('expiryInstant', () => {
  const now = new Date('2026-12-02T10:00:00Z')

  it('is the end of the chosen UTC day', () => {
    expect(expiryInstant('2026-12-31', now)).toEqual({ iso: '2026-12-31T23:59:59Z', error: null })
  })

  it('allows today (it ends later), refuses past days and dates over 5 years away', () => {
    expect(expiryInstant('2026-12-02', now).error).toBeNull()
    expect(expiryInstant('2026-12-01', now).error).toMatch(/future/)
    expect(expiryInstant('2032-01-01', now).error).toMatch(/5 years/)
  })

  it('treats an empty field as "never expires"', () => {
    expect(expiryInstant('', now)).toEqual({ iso: null, error: null })
  })
})

describe('notesError', () => {
  it('requires notes only for Other', () => {
    expect(notesError('', 'Other')).toMatch(/Add a note/)
    expect(notesError('  ', 'Other')).toMatch(/Add a note/)
    expect(notesError('', 'PromotionalBonus')).toBeNull()
    expect(notesError('x'.repeat(2001), 'PromotionalBonus')).toMatch(/2000/)
  })
})

describe('approvalNeeded', () => {
  const limits = { maxSingleCredit: 10_000, dailyCreditLimit: 25_000, creditedTodayByYou: 20_000 }

  it('flags the single limit first, then the daily limit', () => {
    expect(approvalNeeded(10_001, limits)).toMatch(/single-credit limit/)
    expect(approvalNeeded(6_000, limits)).toMatch(/daily credit limit/)
    expect(approvalNeeded(5_000, limits)).toBeNull()
  })

  it('says nothing before the limits have loaded', () => {
    expect(approvalNeeded(50_000, undefined)).toBeNull()
  })
})

describe('signedPoints', () => {
  it('uses a plus or a real minus sign', () => {
    expect(signedPoints(5000)).toBe('+5,000')
    expect(signedPoints(-1500)).toBe('−1,500')
    expect(signedPoints(0)).toBe('0')
  })
})

describe('pointsErrorMessage', () => {
  it('prefers the server reason and ignores axios boilerplate', () => {
    expect(pointsErrorMessage({ message: 'Cannot deduct 6,000 points: only 5,000 are available.' })).toMatch(/only 5,000/)
    expect(
      pointsErrorMessage({ message: 'Request failed with status code 409', response: { data: { error: { message: 'Already reviewed' } } } }),
    ).toBe('Already reviewed')
    expect(pointsErrorMessage({}, 'fallback')).toBe('fallback')
  })
})
