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

  it('counts searches only: there is no record limit to state (reviewer finding A1)', () => {
    const d = makeDetail({ searchStrings: [query, { ...query, id: 'q2' }], protocol: { ...makeDetail().protocol, databasesSearched: ['OpenAlex', 'Semantic Scholar'] } })
    expect(stepState('search-strings', d).count).toBe('2 searches')
    expect(stepState('search-strings', makeDetail({ searchStrings: [query], protocol: { ...makeDetail().protocol, databasesSearched: [] } })).count)
      .toBe('1 search')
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
  it('counts the runnable searches, with no record cap', () => {
    const d = makeDetail({ criteria: [makeCriterion()], searchStrings: [s('(a) AND (b)'), s('(c) AND (d)'), s('')],
      protocol: { ...makeDetail().protocol, databasesSearched: ['OpenAlex', 'PubMed', 'Scopus'] } })
    expect(stepState('search-strings', d)).toEqual({ state: 'complete', count: '2 searches' })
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

describe('Citation chaining (optional)', () => {
  const ft = { total: 5, included: 3, excluded: 2, needsManualReview: 0, pending: 0 } as never
  const chain = (over: object = {}) => makeDetail({ fullTextScreeningSummary: ft, ...over })

  it('is locked until full text screening has a result', () => {
    expect(stepState('snowball', makeDetail({})).state).toBe('locked')
  })
  it('is optional and never blocks Next', () => {
    expect(stepState('snowball', chain())).toEqual({ state: 'not-started', count: 'Optional · 3 papers to seed' })
    expect(nextBlockedReason('snowball', chain())).toBeNull()
  })
  it('counts only the studies that can be searched, once some have been', () => {
    expect(stepState('snowball', chain({ snowball: { seeds: 3, chained: 0, recordsAdded: 0 } })).count).toBe('Optional · 3 papers to seed')
  })
  it('is in progress until every searchable study has been searched, then complete', () => {
    expect(stepState('snowball', chain({ snowball: { seeds: 4, chained: 2, recordsAdded: 7 } })))
      .toEqual({ state: 'in-progress', count: '2 of 4 studies searched · 7 added' })
    expect(stepState('snowball', chain({ snowball: { seeds: 4, chained: 4, recordsAdded: 9 } })).state).toBe('complete')
  })
  it('says how many added records are waiting at screening', () => {
    const waiting = {
      snowball: { seeds: 2, chained: 2, recordsAdded: 6 },
      latestDedupeRun: { readyForScreeningCount: 8, fetchedRecordCount: 8 } as never,
      screeningSummary: { total: 2, included: 1, excluded: 1, needsManualReview: 0, pending: 0 } as never,
    }
    expect(stepState('snowball', chain(waiting)).count).toBe('2 of 2 studies searched · 6 added · 6 new to screen')
  })
  it('is complete when the student skipped it, and can be undone', () => {
    expect(stepState('snowball', chain({ snowballSkipped: true }))).toEqual({ state: 'complete', count: 'Skipped' })
    expect(stepState('snowball', chain({ snowballSkipped: false })).state).toBe('not-started')
  })
})

describe('Data extraction', () => {
  const base = (over: Record<string, unknown> = {}) => makeDetail({
    criteria: [makeCriterion()], fullTextScreeningSummary: { total: 3, included: 3, excluded: 0, needsManualReview: 0, pending: 0 } as never, ...over,
  })
  const summary = (over: Record<string, unknown> = {}) => ({ total: 3, extracted: 3, needsPdf: 0, abstractOnly: 0, noUsableText: 0, ...over }) as never

  it('is locked until full text screening has produced included studies', () => {
    expect(stepState('extraction', makeDetail({})).state).toBe('locked')
  })

  it('says how many studies are extracted and how many values still need a look', () => {
    expect(stepState('extraction', base({ extractionSummary: summary({ extracted: 2 }) }))).toEqual({ state: 'in-progress', count: '2 extracted' })
    expect(stepState('extraction', base({ extractionSummary: summary({ toCheck: 4 }) }))).toEqual({ state: 'complete', count: '3 extracted · 4 to check' })
  })

  it('does not hold the step open for values to check, or for studies with no text', () => {
    const d = base({ extractionVariables: [{ id: 'v' }], extractionSummary: summary({ extracted: 2, noUsableText: 1, toCheck: 3 }) })
    expect(nextBlockedReason('extraction', d)).toBeNull()
  })

  it('is complete and unblocked once skipped', () => {
    expect(stepState('extraction', base({ extractionSkipped: true }))).toEqual({ state: 'complete', count: 'Skipped' })
    expect(nextBlockedReason('extraction', base({ extractionSkipped: true, extractionVariables: [{ id: 'v' }] }))).toBeNull()
  })
})

describe('Risk of bias (both tools)', () => {
  const base = (over: Record<string, unknown> = {}) => makeDetail({
    criteria: [makeCriterion()], fullTextScreeningSummary: { total: 3, included: 3, excluded: 0, needsManualReview: 0, pending: 0 } as never, ...over,
  })
  const rob2 = (over: Record<string, unknown> = {}) => ({ total: 3, pending: 3, low: 0, someConcerns: 0, high: 0, needsPdf: 0, abstractOnly: 0, noUsableText: 0, ...over }) as never
  const appraisal = (over: Record<string, unknown> = {}) => ({
    tool: 'RobinsI', total: 3, pending: 0, assessed: 3, levels: {}, needsPdf: 0, abstractOnly: 0, noUsableText: 0, readyToRun: 0, toCheck: 0, checked: 0,
    edited: 0, ratingsTotal: 21, fromFullText: 0, fromAbstract: 3, aiModel: null, ...over,
  }) as never

  it('lets a ROBINS-I review finish: the tool in use is what counts, not the untouched RoB 2 table', () => {
    const d = base({ riskOfBiasTool: 'RobinsI', riskOfBiasSummary: rob2(), appraisalSummary: appraisal() })
    expect(stepState('risk-of-bias', d)).toEqual({ state: 'complete', count: '3 assessed' })
    expect(nextBlockedReason('risk-of-bias', d)).toBeNull()
  })

  it('still blocks a review with studies left to assess, and says how many ratings need a look', () => {
    const d = base({ appraisalSummary: appraisal({ pending: 1, assessed: 2, toCheck: 4 }) })
    expect(stepState('risk-of-bias', d)).toEqual({ state: 'in-progress', count: '2 assessed · 4 to check' })
    expect(nextBlockedReason('risk-of-bias', d)).toBe('Finish assessing the included studies to continue.')
  })

  it('does not hold the step open for studies with no text, and is unblocked once skipped', () => {
    expect(nextBlockedReason('risk-of-bias', base({ appraisalSummary: appraisal({ pending: 1, assessed: 2, noUsableText: 1 }) }))).toBeNull()
    expect(stepState('risk-of-bias', base({ riskOfBiasSkipped: true }))).toEqual({ state: 'complete', count: 'Skipped' })
    expect(nextBlockedReason('risk-of-bias', base({ riskOfBiasSkipped: true, appraisalSummary: appraisal({ pending: 3, assessed: 0 }) }))).toBeNull()
  })

  it('falls back to the RoB 2 counts when the server has not sent the tool-aware ones', () => {
    expect(stepState('risk-of-bias', base({ riskOfBiasSummary: rob2({ pending: 1, low: 2 }) }))).toEqual({ state: 'in-progress', count: '2 assessed' })
  })
})

describe('Evidence grading', () => {
  const base = (over: Record<string, unknown> = {}) => makeDetail({
    criteria: [makeCriterion()], fullTextScreeningSummary: { total: 3, included: 3, excluded: 0, needsManualReview: 0, pending: 0 } as never, ...over,
  })
  const grading = (over: Record<string, unknown> = {}) => ({
    tool: 'RobTwo', observational: false, totalOutcomes: 3, pending: 0, veryLow: 0, low: 1, moderate: 2, high: 0, noEvidence: 0, stale: 0, readyToRun: 0,
    calculated: 0, byModel: 0, setByYou: 0, checked: 0, ratingsTotal: 0, aiModel: null, ...over,
  }) as never

  it('does not hold the step open for an outcome nobody reported on', () => {
    const d = base({ gradingSummary: grading({ pending: 1, noEvidence: 1 }) })
    expect(stepState('evidence-grading', d).state).toBe('complete')
    expect(nextBlockedReason('evidence-grading', d)).toBeNull()
  })

  it('is not complete when no outcome has study evidence because no study is included yet', () => {
    const open = base({ fullTextScreeningSummary: { total: 57, included: 0, excluded: 0, needsManualReview: 0, pending: 20 } as never,
      gradingSummary: grading({ totalOutcomes: 4, pending: 4, noEvidence: 4, low: 0, moderate: 0 }) })
    expect(stepState('evidence-grading', open)).toEqual({ state: 'not-started', count: '4 outcomes · no study evidence yet' })
    const empty = base({ fullTextScreeningSummary: { total: 5, included: 0, excluded: 5, needsManualReview: 0, pending: 0 } as never,
      gradingSummary: grading({ totalOutcomes: 4, pending: 4, noEvidence: 4, low: 0, moderate: 0 }) })
    expect(stepState('evidence-grading', empty)).toEqual({ state: 'complete', count: 'Nothing to grade' })
  })

  it('still blocks while an outcome with evidence is ungraded, and counts the outcomes to update', () => {
    const d = base({ gradingSummary: grading({ pending: 2, noEvidence: 1, stale: 1 }) })
    expect(stepState('evidence-grading', d)).toEqual({ state: 'in-progress', count: '3 outcomes · 1 to update' })
    expect(nextBlockedReason('evidence-grading', d)).toBe('Finish grading the outcomes to continue.')
  })

  it('is unblocked once skipped, and falls back to the old counts when the server has not sent the new ones', () => {
    expect(nextBlockedReason('evidence-grading', base({ evidenceGradingSkipped: true, gradingSummary: grading({ pending: 3 }) }))).toBeNull()
    expect(nextBlockedReason('evidence-grading', base({ evidenceGradingSummary: { totalOutcomes: 2, pending: 1, veryLow: 0, low: 0, moderate: 1, high: 0 } as never })))
      .toBe('Finish grading the outcomes to continue.')
  })
})

describe('Write SLR', () => {
  const base = (over: Record<string, unknown> = {}) => makeDetail({
    criteria: [makeCriterion()], fullTextScreeningSummary: { total: 3, included: 3, excluded: 0, needsManualReview: 0, pending: 0 } as never, ...over,
  })
  const status = (over: Record<string, unknown> = {}) => ({ sections: 9, expectedSections: 9, generating: false, done: 0, total: 0, error: null, staleCount: 0, editedSections: 0, ...over }) as never

  it('is locked until full text screening has produced included studies', () => {
    expect(stepState('write-slr', makeDetail({})).state).toBe('locked')
  })

  it('is complete only when every section exists and the review has not changed since', () => {
    expect(stepState('write-slr', base({ manuscriptStatus: status() }))).toEqual({ state: 'complete', count: 'Draft ready' })
    expect(stepState('write-slr', base({ manuscriptStatus: status({ staleCount: 2 }) }))).toEqual({ state: 'in-progress', count: 'Draft ready · 2 changes to review' })
    expect(stepState('write-slr', base({ manuscriptStatus: status({ sections: 7 }) }))).toEqual({ state: 'in-progress', count: '7 of 9 sections' })
  })

  it('says it is writing, and that there is no draft yet', () => {
    expect(stepState('write-slr', base({ manuscriptStatus: status({ sections: 0, generating: true }) }))).toEqual({ state: 'in-progress', count: 'Writing…' })
    expect(stepState('write-slr', base({ manuscriptStatus: status({ sections: 0 }) }))).toEqual({ state: 'not-started', count: 'Draft pending' })
  })

  it('falls back to the old text when the server has not sent a status', () => {
    expect(stepState('write-slr', base())).toEqual({ state: 'not-started', count: 'Draft pending' })
  })
})
