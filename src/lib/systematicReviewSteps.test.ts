import { describe, expect, it } from 'vitest'
import { nextBlockedReason, stepState } from './systematicReviewSteps'
import { makeCriterion, makeDetail } from '../components/systematicReview/testFixtures'
import type { SearchStringItem } from '../types/systematicReview'

const query = { id: 's1', queryText: '"mobile learning" AND engagement', terms: [], sortOrder: 0 } as unknown as SearchStringItem

describe('stepState', () => {
  it('locks Deduplication until papers exist instead of saying "Ready to run"', () => {
    const d = makeDetail({ criteria: [makeCriterion()] })
    expect(stepState('dedup', d)).toEqual({ state: 'locked', reason: 'Needs papers', count: 'Needs papers' })
    expect(stepState('dedup', makeDetail({ paperCount: 40 })).state).toBe('not-started')
  })

  it('derives Eligibility from criteria and sources, not from position', () => {
    expect(stepState('eligibility', makeDetail({ protocol: { ...makeDetail().protocol, databasesSearched: [] } })).state).toBe('not-started')
    expect(stepState('eligibility', makeDetail()).state).toBe('in-progress')
    expect(stepState('eligibility', makeDetail({ criteria: [makeCriterion()] }))).toEqual({ state: 'complete', count: '1 criterion' })
  })

  it('chains locks through the pipeline', () => {
    const d = makeDetail({ criteria: [makeCriterion()] })
    expect(stepState('search-strings', d).state).toBe('not-started')
    expect(stepState('fetch-papers', d)).toMatchObject({ state: 'locked', reason: 'Needs search strings' })
    expect(stepState('fetch-papers', makeDetail({ searchStrings: [query] })).state).toBe('not-started')
    expect(stepState('screening-ta', d)).toMatchObject({ state: 'locked', reason: 'Needs deduplication' })
    expect(stepState('screening-ft', d)).toMatchObject({ state: 'locked', reason: 'Needs title and abstract screening' })
    expect(stepState('write-slr', d)).toMatchObject({ state: 'locked', reason: 'Needs full text screening' })
  })

  it('marks screening in progress while verdicts are outstanding', () => {
    const d = makeDetail({
      paperCount: 10,
      latestDedupeRun: { id: 'd', fetchedRecordCount: 10, duplicatesRemovedByDoi: 0, duplicatesRemovedByTitle: 0, excludedWithoutAbstract: 0, excludedByPublicationDate: 0, excludedByCitationThreshold: 0, readyForScreeningCount: 10 } as never,
      screeningSummary: { total: 10, pending: 4, included: 3, excluded: 3, needsManualReview: 0, manual: 0 },
    })
    expect(stepState('screening-ta', d).state).toBe('in-progress')
    expect(stepState('screening-ta', d).count).toBe('4 undecided · 3 included · 3 excluded')
  })
})

describe('nextBlockedReason on Eligibility', () => {
  it('needs criteria, then a source, then a valid year range', () => {
    expect(nextBlockedReason('eligibility', makeDetail())).toBe('Add at least one criterion to continue.')
    const noSource = makeDetail({ criteria: [makeCriterion()], protocol: { ...makeDetail().protocol, databasesSearched: [] } })
    expect(nextBlockedReason('eligibility', noSource)).toBe('Choose at least one source to search.')
    const badYears = makeDetail({ criteria: [makeCriterion()], protocol: { ...makeDetail().protocol, dateRangeStart: '2020-01-01', dateRangeEnd: '2010-12-31' } })
    expect(nextBlockedReason('eligibility', badYears)).toBe('The From year must be the same as or before the To year.')
    expect(nextBlockedReason('eligibility', makeDetail({ criteria: [makeCriterion()] }))).toBeNull()
  })
})

describe('Form Search Strings', () => {
  const s = (queryText: string) => ({ ...query, id: queryText, queryText })
  it('shows how many records a fetch could bring in', () => {
    const d = makeDetail({ criteria: [makeCriterion()], searchStrings: [s('(a) AND (b)'), s('(c) AND (d)'), s('')],
      protocol: { ...makeDetail().protocol, databasesSearched: ['OpenAlex', 'PubMed', 'Scopus'] } })
    expect(stepState('search-strings', d)).toEqual({ state: 'complete', count: '2 searches · up to 900 records' })
  })
  it('blocks Next while a search has an error, naming the search', () => {
    const d = makeDetail({ criteria: [makeCriterion()], searchStrings: [s('(a) AND (b)'), s('(c OR d')] })
    expect(nextBlockedReason('search-strings', d)).toBe('Search 2: The brackets do not match.')
    expect(nextBlockedReason('search-strings', makeDetail({ searchStrings: [s('(a) AND (b)')] }))).toBeNull()
    expect(nextBlockedReason('search-strings', makeDetail())).toBe('Add a search to continue.')
  })
})

describe('Title and abstract screening: a recorded stop', () => {
  const dedup = { id: 'd', fetchedRecordCount: 10, duplicatesRemovedByDoi: 0, duplicatesRemovedByTitle: 0, excludedWithoutAbstract: 0, excludedByPublicationDate: 0, excludedByCitationThreshold: 0, readyForScreeningCount: 10 } as never
  const detail = (over: object) => makeDetail({ paperCount: 10, latestDedupeRun: dedup, screeningSummary: { total: 10, pending: 4, included: 3, excluded: 3, needsManualReview: 0, manual: 0, ...over } })

  it('blocks Next while records are undecided, and says how many', () => {
    expect(nextBlockedReason('screening-ta', detail({}))).toBe('4 records undecided.')
    expect(stepState('screening-ta', detail({})).state).toBe('in-progress')
    expect(stepState('screening-ft', detail({})).state).toBe('locked')
  })
  it('lets the review continue after a stop, and says so in the stepper', () => {
    const d = detail({ stopped: true })
    expect(nextBlockedReason('screening-ta', d)).toBeNull()
    expect(stepState('screening-ta', d)).toEqual({ state: 'complete', count: 'Stopped with 4 unscreened · 3 included · 3 excluded' })
    expect(stepState('screening-ft', d).state).not.toBe('locked')
  })
  it('still asks for the records that need a decision after a stop only if they are undecided, not merely unscreened', () => {
    expect(stepState('screening-ta', detail({ stopped: true, needsManualReview: 2 })).state).toBe('in-progress')
  })
})
