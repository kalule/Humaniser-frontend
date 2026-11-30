import { describe, expect, it } from 'vitest'
import type { SnowballResult, SnowballRun, SnowballSeed } from '../types/systematicReview'
import {
  addedSentence, capNote, defaultSeedSelection, directionLabel, foundSentence, methodsSentence, progressLabel, readyToScreen,
  removalBreakdown, removalReasonLabel, seedProblemNote, seedStatusLabel, seedsSummary,
} from './chainingAids'

const result = (over: Partial<SnowballResult> = {}): SnowballResult => ({
  sourcePapersProcessed: 3, sourcePapersSkippedNoDoi: 0, backwardReferencesFound: 10, forwardCitationsFound: 4, newPapersAdded: 6,
  backwardTruncatedPapers: 0, forwardTruncatedPapers: 0, refsPerPaperCap: 60, abstractsRecovered: 0,
  excludedWithoutAbstract: 0, excludedByPublicationDate: 0, excludedByCitationThreshold: 0, ...over,
})

const seed = (over: Partial<SnowballSeed> = {}): SnowballSeed => ({
  paperId: 'p1', title: 'Study', doi: '10.1/x', publicationDate: '2020', searchable: true, chainedAt: null, ...over,
})

describe('foundSentence', () => {
  it('says how many were unique, already in the review and added', () => {
    expect(foundSentence(result({ uniqueFound: 14, alreadyInReview: 8, newPapersAdded: 6 })))
      .toBe('Found 14 unique papers: 8 were already in your review and 6 were added.')
  })
  it('says all new, or all already there', () => {
    expect(foundSentence(result({ uniqueFound: 6, alreadyInReview: 0, newPapersAdded: 6 }))).toBe('Found 6 unique papers, all new to your review.')
    expect(foundSentence(result({ uniqueFound: 5, alreadyInReview: 5, newPapersAdded: 0 }))).toBe('Found 5 unique papers, all already in your review.')
  })
  it('does not call a run that searched nothing a search with no results', () => {
    expect(foundSentence(result({ sourcePapersProcessed: 0, uniqueFound: 0, backwardReferencesFound: 0, forwardCitationsFound: 0, newPapersAdded: 0 }))).toBe('No papers were searched.')
    expect(foundSentence(result({ uniqueFound: 0, backwardReferencesFound: 0, forwardCitationsFound: 0, newPapersAdded: 0 }))).toBe('No papers were found.')
  })
  it('falls back to the two direction counts for a result stored before unique counts existed', () => {
    expect(foundSentence(result({ newPapersAdded: 14 }))).toBe('Found 14 unique papers, all new to your review.')
  })
})

describe('added records', () => {
  it('splits ready records from those the protocol filters removed', () => {
    const r = result({ newPapersAdded: 64, excludedWithoutAbstract: 8, excludedByPublicationDate: 5 })
    expect(readyToScreen(r)).toBe(51)
    expect(addedSentence(r)).toBe('51 are ready to screen and 13 were removed by your protocol filters.')
    expect(removalBreakdown(r)).toBe('8 with no abstract, 5 outside the date range')
  })
  it('says nothing when nothing was added', () => {
    expect(addedSentence(result({ newPapersAdded: 0 }))).toBeNull()
  })
  it('gives each removal rule a plain label', () => {
    expect(removalReasonLabel('Abstract fetch failed')).toBe('No abstract could be retrieved')
    expect(removalReasonLabel('Publication date')).toBe('Outside the date range')
    expect(removalReasonLabel(null)).toBe('Removed by a protocol filter')
  })
})

describe('notes the student must see', () => {
  it('says a capped list is a sample', () => {
    expect(capNote(result({ backwardTruncatedPapers: 2 }))).toContain('2 studies had more references than the 60 searched')
    expect(capNote(result())).toBeNull()
  })
  it('names studies that failed, were not found, or have no DOI', () => {
    const note = seedProblemNote(result({ failedSeeds: 2, notFoundSeeds: 1, sourcePapersSkippedNoDoi: 3 }))!
    expect(note).toContain('2 studies could not be searched because OpenAlex did not answer')
    expect(note).toContain('1 study is not in OpenAlex')
    expect(note).toContain('3 included studies have no DOI')
    expect(seedProblemNote(result())).toBeNull()
  })
})

describe('seeds', () => {
  it('selects the studies a plain run would search', () => {
    const seeds = [seed({ paperId: 'a' }), seed({ paperId: 'b', chainedAt: '2026-11-30T08:00:00Z' }), seed({ paperId: 'c', searchable: false, doi: null })]
    expect(defaultSeedSelection(seeds)).toEqual(['a'])
  })
  it('labels each study and summarises them', () => {
    expect(seedStatusLabel(seed())).toBe('Not searched yet')
    expect(seedStatusLabel(seed({ chainedAt: '2026-11-30T08:00:00Z' }))).toBe('Searched 30 Nov 2026')
    expect(seedStatusLabel(seed({ searchable: false }))).toBe('No DOI, cannot be searched')
    const seeds = [seed({ chainedAt: '2026-11-30T08:00:00Z' }), seed({ paperId: 'b' }), seed({ paperId: 'c', searchable: false })]
    expect(seedsSummary(seeds)).toBe('1 of 2 studies searched · 1 has no DOI')
  })
})

describe('progress and direction', () => {
  it('reports progress', () => {
    expect(progressLabel(12, 30)).toBe('Searched 12 of 30 studies')
    expect(progressLabel(0, 0)).toBe('Starting the search…')
  })
  it('names the direction', () => {
    expect(directionLabel(true, true)).toBe('Backward and forward')
    expect(directionLabel(false, true)).toBe('Forward only')
  })
})

describe('methodsSentence', () => {
  const run = (over: Partial<SnowballRun> = {}): SnowballRun => ({
    ranAt: '2026-11-30T08:00:00Z', query: 'Backward and forward citation searching of 30 included studies', hitsReturned: 212, recordsAdded: 64,
    cap: 60, wasCapped: false, failed: false, error: null, ...over,
  })
  it('is null before any run', () => {
    expect(methodsSentence([], 0)).toBeNull()
  })
  it('adds up the runs and dates the first', () => {
    const s = methodsSentence([run({ ranAt: '2026-12-02T08:00:00Z', hitsReturned: 10, recordsAdded: 2 }), run()], 32)!
    expect(s).toContain('first on 30 November 2026')
    expect(s).toContain('(2 runs)')
    expect(s).toContain('32 included studies were searched, identifying 222 records, of which 66 were new')
  })
  it('says when lists were capped, and ignores failed runs', () => {
    const s = methodsSentence([run({ wasCapped: true }), run({ failed: true, hitsReturned: 999 })], 1)!
    expect(s).toContain('only the first 60 references or citing papers were searched')
    expect(s).toContain('identifying 212 records')
  })
})
