import { describe, expect, it } from 'vitest'
import { listSearches, minutesSince, runPlan, summariseRun } from './fetchRun'
import { makeDetail } from '../components/systematicReview/testFixtures'
import type { SearchRunRow, SearchStringItem } from '../types/systematicReview'

const s = (id: string, queryText = '(a) AND (b)') => ({ id, queryText, terms: [], isUserEdited: false, isValid: true, sortOrder: 0, createdAt: '' }) as SearchStringItem
const row = (over: Partial<SearchRunRow>): SearchRunRow => ({
  searchStringId: 's1', queryText: 'q', source: 'OpenAlex', hitsReturned: 10, recordsAdded: 8, cap: 150, wasCapped: false, failed: false, error: null, ranAt: '2026-11-29T10:00:00Z', ...over,
})

describe('runPlan', () => {
  it('counts runnable searches; no record limit, and says which databases are paged to the end (reviewer finding A1)', () => {
    const plan = runPlan(makeDetail({
      searchStrings: [s('a'), s('b'), s('c', ' ')],
      protocol: { ...makeDetail().protocol, databasesSearched: ['OpenAlex', 'Semantic Scholar', 'arXiv'], dateRangeStart: '2005-01-01', dateRangeEnd: '2015-12-31' },
    }))
    expect(plan).toEqual({
      searches: 2, usingAllDatabases: false, yearsLabel: '2005 to 2015',
      databases: [{ name: 'OpenAlex', exhaustive: true }, { name: 'Semantic Scholar', exhaustive: true }, { name: 'arXiv', exhaustive: false }],
    })
  })
  it('says when no database is chosen, so all six are searched, and when there is no year limit', () => {
    const plan = runPlan(makeDetail({ searchStrings: [s('a')], protocol: { ...makeDetail().protocol, databasesSearched: [] } }))
    expect(plan.usingAllDatabases).toBe(true)
    expect(plan.databases.map(d => d.name)).toEqual(['OpenAlex', 'PubMed', 'Semantic Scholar', 'EconBiz', 'CORE', 'ClinicalTrials.gov'])
    expect(plan.yearsLabel).toBe('Any year')
  })
  it('labels open-ended year ranges', () => {
    expect(runPlan(makeDetail({ protocol: { ...makeDetail().protocol, dateRangeStart: '2010-01-01' } })).yearsLabel).toBe('2010 onward')
    expect(runPlan(makeDetail({ protocol: { ...makeDetail().protocol, dateRangeEnd: '2020-12-31' } })).yearsLabel).toBe('Up to 2020')
  })
})

describe('summariseRun', () => {
  it('totals found and new records and separates failed from capped searches', () => {
    const sum = summariseRun([
      row({}), row({ source: 'PubMed', hitsReturned: 150, recordsAdded: 140, wasCapped: true, ranAt: '2026-11-29T10:05:00Z' }),
      row({ source: 'Semantic Scholar', hitsReturned: 0, recordsAdded: 0, failed: true, error: 'HTTP 429', wasCapped: false }),
    ])
    expect(sum).toMatchObject({ found: 160, added: 148, ranAt: '2026-11-29T10:05:00Z' })
    expect(sum.failed.map(r => r.source)).toEqual(['Semantic Scholar'])
    expect(sum.capped.map(r => r.source)).toEqual(['PubMed'])
    expect(sum.zeroDatabases).toEqual([])
    expect(summariseRun(undefined)).toEqual({ found: 0, added: 0, failed: [], capped: [], zeroDatabases: [], ranAt: null })
  })
  it('names databases that searched and returned nothing for every search, not those that failed', () => {
    const sum = summariseRun([
      row({}), row({ source: 'PubMed', hitsReturned: 0, recordsAdded: 0 }), row({ source: 'PubMed', hitsReturned: 0, recordsAdded: 0, searchStringId: 'b' }),
      row({ source: 'Semantic Scholar', hitsReturned: 0, recordsAdded: 0, failed: true, error: 'HTTP 429' }),
      row({ source: 'EconBiz', hitsReturned: 0, recordsAdded: 0 }), row({ source: 'EconBiz', hitsReturned: 4, recordsAdded: 4, searchStringId: 'b' }),
    ])
    expect(sum.zeroDatabases).toEqual(['PubMed'])
  })
})

describe('labels', () => {
  it('names searches by position and skips deleted ones', () => {
    const d = makeDetail({ searchStrings: [s('a'), s('b'), s('c')] })
    expect(listSearches(d, ['a', 'c'])).toBe('Search 1 and Search 3')
    expect(listSearches(d, ['a', 'b', 'gone', 'c'])).toBe('Search 1, Search 2 and Search 3')
    expect(listSearches(d, [])).toBe('')
  })
  it('measures minutes since a time', () => {
    expect(minutesSince('2026-11-29T10:00:00Z', Date.parse('2026-11-29T10:03:30Z'))).toBe(3)
    expect(minutesSince(null)).toBeNull()
  })
})
