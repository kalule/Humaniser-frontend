import { describe, expect, it } from 'vitest'
import { composePicoQuestion, listStatus, matchesStatusFilter, parseSort, parseStatusFilter, relativeTime } from './systematicReviewList'

describe('systematicReviewList', () => {
  it('shows Needs search for an empty review and Complete only when completed', () => {
    expect(listStatus({ status: 'Draft', paperCount: 0 })).toBe('NeedsSearch')
    expect(listStatus({ status: 'InProgress', paperCount: 4 })).toBe('InProgress')
    expect(listStatus({ status: 'Draft', paperCount: 4 })).toBe('InProgress')
    expect(listStatus({ status: 'Completed', paperCount: 0 })).toBe('Complete')
  })
  it('filters by status', () => {
    const empty = { status: 'Draft', paperCount: 0 } as const
    expect(matchesStatusFilter(empty, 'inProgress')).toBe(true)
    expect(matchesStatusFilter(empty, 'complete')).toBe(false)
    expect(matchesStatusFilter({ status: 'Completed', paperCount: 2 }, 'inProgress')).toBe(false)
  })
  it('parses URL params with safe defaults', () => {
    expect(parseStatusFilter('complete')).toBe('complete')
    expect(parseStatusFilter('x')).toBe('all')
    expect(parseSort('title')).toBe('title')
    expect(parseSort(null)).toBe('updated')
  })
  it('formats relative time', () => {
    const now = new Date('2026-11-29T12:00:00Z')
    expect(relativeTime('2026-09-29T12:00:00Z', now)).toBe('2 months ago')
    expect(relativeTime('2026-11-28T12:00:00Z', now)).toBe('1 day ago')
  })
  it('composes a PICO question and needs P, I and O', () => {
    expect(composePicoQuestion({ population: 'adults with asthma', intervention: 'biologics', comparison: 'standard care', outcome: 'symptom control' }))
      .toBe('In adults with asthma, do biologics compared with standard care affect symptom control?')
    expect(composePicoQuestion({ population: 'adults with asthma', intervention: 'biologic therapy', comparison: 'standard care', outcome: 'symptom control' }))
      .toBe('In adults with asthma, does biologic therapy compared with standard care affect symptom control?')
    expect(composePicoQuestion({ population: 'university students', intervention: 'AI writing assistants', comparison: '', outcome: 'writing quality' }))
      .toBe('In university students, do AI writing assistants affect writing quality?')
    expect(composePicoQuestion({ population: 'adults', intervention: '', comparison: '', outcome: 'x' })).toBe('')
  })
})

describe('stage from the backend', () => {
  it('prefers the backend stage and still falls back without it', () => {
    expect(listStatus({ status: 'InProgress', paperCount: 9, stage: 'Screening' })).toBe('Screening')
    expect(listStatus({ status: 'Completed', paperCount: 9, stage: 'Screening' })).toBe('Complete')
    expect(listStatus({ status: 'InProgress', paperCount: 9 })).toBe('InProgress')
  })
})
