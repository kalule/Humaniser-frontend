import { describe, expect, it } from 'vitest'
import {
  csvCell, dayBoundIso, isGuid, pendingAge, readFilters, readPage, resultRangeText, subscriptionPeriodFlag, summariseDetails, toCsv,
  withFilters, withPage,
} from './adminTable'

const qs = (s: string) => new URLSearchParams(s)
const NOW = Date.parse('2026-12-02T12:00:00Z')
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString()
const daysFromNow = (d: number) => new Date(NOW + d * 86_400_000).toISOString()

describe('URL state', () => {
  it('reads the page, treating junk as page 1', () => {
    expect(readPage(qs('page=3'))).toBe(3)
    expect(readPage(qs(''))).toBe(1)
    expect(readPage(qs('page=0'))).toBe(1)
    expect(readPage(qs('page=-2'))).toBe(1)
    expect(readPage(qs('page=abc'))).toBe(1)
    expect(readPage(qs('page=2.5'))).toBe(1)
  })

  it('reads filters, missing ones as empty', () => {
    expect(readFilters(qs('status=Failed&x=1'), ['status', 'from'] as const)).toEqual({ status: 'Failed', from: '' })
  })

  it('resets to page 1 when a filter changes, and keeps unrelated params', () => {
    const next = withFilters(qs('page=4&status=Failed&tab=x'), { status: 'Pending' })
    expect(next.get('status')).toBe('Pending')
    expect(next.get('page')).toBeNull()
    expect(next.get('tab')).toBe('x')
  })

  it('keeps the page when the filter value did not change', () => {
    expect(withFilters(qs('page=4&status=Failed'), { status: 'Failed' }).get('page')).toBe('4')
  })

  it('drops empty filters from the URL', () => {
    const next = withFilters(qs('status=Failed&from=2026-01-01'), { status: '', from: null })
    expect(next.toString()).toBe('')
  })

  it('omits page 1 from the URL', () => {
    expect(withPage(qs('page=3&status=Failed'), 1).toString()).toBe('status=Failed')
    expect(withPage(qs('status=Failed'), 2).toString()).toBe('status=Failed&page=2')
  })
})

describe('result count', () => {
  it('counts from the server total, not the page length', () => {
    expect(resultRangeText(1, 20, 20, 132, 'payments')).toBe('Showing 1–20 of 132 payments')
    expect(resultRangeText(7, 20, 12, 132, 'payments')).toBe('Showing 121–132 of 132 payments')
    expect(resultRangeText(1, 20, 0, 0, 'payments')).toBe('No payments match')
  })
})

describe('CSV', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"')
    expect(csvCell(null)).toBe('')
    expect(csvCell(12.5)).toBe('12.5')
  })

  it('stops user text from running as a spreadsheet formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(csvCell('-5')).toBe("'-5")
    expect(csvCell(-5)).toBe('-5')
  })

  it('joins rows with CRLF', () => {
    expect(toCsv(['A', 'B'], [[1, 'x'], [2, 'y']])).toBe('A,B\r\n1,x\r\n2,y')
  })
})

describe('date range bounds', () => {
  it('sends the whole last day, because the API filter is CreatedAt <= to', () => {
    const start = new Date(dayBoundIso('2026-12-02', 'start')!)
    const end = new Date(dayBoundIso('2026-12-02', 'end')!)
    expect(end.getTime() - start.getTime()).toBe(86_400_000 - 1)
    expect(start.getHours()).toBe(0)
    expect(end.getHours()).toBe(23)
    expect(dayBoundIso('2026-12-02', 'end')).toMatch(/Z$/)
  })

  it('ignores anything that is not a yyyy-mm-dd day', () => {
    expect(dayBoundIso('', 'start')).toBeUndefined()
    expect(dayBoundIso('yesterday', 'end')).toBeUndefined()
  })
})

describe('pending age', () => {
  it('flags a payment pending for more than 24 hours', () => {
    expect(pendingAge({ status: 'Pending', createdAt: hoursAgo(30) }, NOW)).toEqual({ label: '30 h', stale: true })
    expect(pendingAge({ status: 'Pending', createdAt: hoursAgo(72) }, NOW)).toEqual({ label: '3 days', stale: true })
  })

  it('does not flag a recent pending payment', () => {
    expect(pendingAge({ status: 'Pending', createdAt: hoursAgo(2) }, NOW)).toEqual({ label: '2 h', stale: false })
    expect(pendingAge({ status: 'Pending', createdAt: hoursAgo(24) }, NOW)?.stale).toBe(false)
  })

  it('says nothing for a payment that is not pending', () => {
    expect(pendingAge({ status: 'Succeeded', createdAt: hoursAgo(100) }, NOW)).toBeNull()
  })
})

describe('subscription period flag', () => {
  const sub = (o: Partial<{ status: string; currentPeriodEnd: string; cancelAtPeriodEnd: boolean }>) => ({
    status: 'Active', currentPeriodEnd: daysFromNow(30), cancelAtPeriodEnd: false, ...o,
  })

  it('flags a live subscription whose period has passed as expired', () => {
    expect(subscriptionPeriodFlag(sub({ currentPeriodEnd: daysFromNow(-3) }), NOW)?.kind).toBe('expired')
    expect(subscriptionPeriodFlag(sub({ status: 'PastDue', currentPeriodEnd: daysFromNow(-1) }), NOW)?.kind).toBe('expired')
  })

  it('treats a cancelled subscription past its end as simply ended', () => {
    expect(subscriptionPeriodFlag(sub({ status: 'Cancelled', currentPeriodEnd: daysFromNow(-3) }), NOW)).toEqual({ kind: 'ended', label: 'Ended' })
  })

  it('flags one ending within 7 days that will not renew', () => {
    expect(subscriptionPeriodFlag(sub({ currentPeriodEnd: daysFromNow(3), cancelAtPeriodEnd: true }), NOW)).toEqual({ kind: 'ending', label: 'Ends in 3 days' })
  })

  it('notes one renewing within 7 days', () => {
    expect(subscriptionPeriodFlag(sub({ currentPeriodEnd: daysFromNow(2) }), NOW)?.kind).toBe('renewing')
  })

  it('says nothing for a period ending later', () => {
    expect(subscriptionPeriodFlag(sub({ currentPeriodEnd: daysFromNow(20) }), NOW)).toBeNull()
  })
})

describe('audit details', () => {
  it('summarises from/to changes and other objects on one line', () => {
    expect(summariseDetails('{"from":"Free","to":"Pro"}')).toBe('Free → Pro')
    expect(summariseDetails('{"status":"Suspended"}')).toBe('status: Suspended')
    expect(summariseDetails('not json')).toBe('not json')
    expect(summariseDetails(null)).toBe('')
  })
})

describe('isGuid', () => {
  it('accepts a Guid and rejects anything else', () => {
    expect(isGuid('3f2504e0-4f89-11d3-9a0c-0305e82c3301')).toBe(true)
    expect(isGuid('3f2504e0')).toBe(false)
    expect(isGuid('')).toBe(false)
  })
})
