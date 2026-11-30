import { describe, expect, it } from 'vitest'
import { formatPublicationDate } from './dates'

describe('formatPublicationDate', () => {
  it('formats a full date as day, short month, year', () => {
    expect(formatPublicationDate('2010-12-01')).toBe('1 Dec 2010')
    expect(formatPublicationDate('2010-12-01T23:30:00Z')).toBe('1 Dec 2010')
  })
  it('gives a month or just the year when the day is unknown', () => {
    expect(formatPublicationDate('2010-12')).toBe('Dec 2010')
    expect(formatPublicationDate('2010')).toBe('2010')
    expect(formatPublicationDate(undefined, 2010)).toBe('2010')
  })
  it('returns null when nothing is known and never invents a date from nonsense', () => {
    expect(formatPublicationDate(undefined, undefined)).toBeNull()
    expect(formatPublicationDate('garbage', null)).toBeNull()
    expect(formatPublicationDate('2010-13-40')).toBe('2010')
  })
})
