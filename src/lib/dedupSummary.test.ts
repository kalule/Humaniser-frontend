import { describe, expect, it } from 'vitest'
import { dedupSummary, duplicateReasonLabel, exclusionReasonLabel, filtersChanged, isTitleMatch, removedTotal } from './dedupSummary'
import { makeDetail } from '../components/systematicReview/testFixtures'
import type { DedupeRun } from '../types/systematicReview'

const run = (over: Partial<DedupeRun> = {}): DedupeRun => ({
  id: 'd1', fetchedRecordCount: 500, duplicatesRemovedByDoi: 80, duplicatesRemovedByTitle: 12, excludedWithoutAbstract: 30,
  excludedByPublicationDate: 8, excludedByCitationThreshold: 0, readyForScreeningCount: 370,
  filterDateRangeStart: '2005-01-01', filterDateRangeEnd: '2015-12-31', filterMinCitations: 0, filterAbstractRequired: true,
  runAt: '2026-11-29T12:00:00Z', abstractFetchFailed: 6, ...over,
})

describe('dedupSummary', () => {
  it('splits the abstract exclusions and keeps the PRISMA arithmetic', () => {
    const s = dedupSummary(run())
    expect(s.automation.map(l => [l.key, l.count])).toEqual([['no-abstract', 24], ['abstract-failed', 6], ['date', 8]])
    expect(s.abstractFetchFailed).toBe(6)
    expect(s.fetched - removedTotal(s)).toBe(s.ready)
  })
  it('works with older runs that do not report download failures', () => {
    const s = dedupSummary(run({ abstractFetchFailed: undefined }))
    expect(s.automation.find(l => l.key === 'no-abstract')!.count).toBe(30)
    expect(s.abstractFetchFailed).toBe(0)
  })
})

describe('filtersChanged', () => {
  const protocol = { ...makeDetail().protocol, dateRangeStart: '2005-01-01', dateRangeEnd: '2015-12-31', minCitations: 0, abstractRequired: true }
  it('compares years as years', () => {
    expect(filtersChanged(run(), { ...protocol, dateRangeStart: '2005-06-30' })).toBe(false)
    expect(filtersChanged(run(), { ...protocol, dateRangeStart: '2006-01-01' })).toBe(true)
  })
  it('notices abstract and citation changes', () => {
    expect(filtersChanged(run(), { ...protocol, abstractRequired: false })).toBe(true)
    expect(filtersChanged(run(), { ...protocol, minCitations: 5 })).toBe(true)
    expect(filtersChanged(run(), protocol)).toBe(false)
  })
})

describe('labels', () => {
  it('describes reasons in plain words', () => {
    expect(duplicateReasonLabel('DOI match')).toBe('Same DOI')
    expect(exclusionReasonLabel('Abstract fetch failed')).toBe("Abstract couldn't be downloaded")
    expect(isTitleMatch('Title match')).toBe(true)
    expect(isTitleMatch('DOI match')).toBe(false)
  })
})
