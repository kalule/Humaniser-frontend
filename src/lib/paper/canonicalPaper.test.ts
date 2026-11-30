import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearEnrichmentCache, enrichPaperMetadata, mapPaperType, mergePaper, normalisePaper, paperFromCitation, paperFromDetails, paperFromSearchResult, type Paper } from './canonicalPaper'
import type { PaperSearchResult } from '../../types/webLibrary'
import type { PaperDetails } from '../../types/researchLibrary'

const result: PaperSearchResult = { canonicalId: 'w1', title: 'FORMAL–INFORMAL ECONOMY', authors: ['Rob Davies', 'James Thurlow'], year: 2010, journal: 'South African Journal of Economics',
  doi: 'https://doi.org/10.1111/J.1813-6982.2010.01250.X', isRetracted: false, isSaved: false, collectionIds: [], workType: 'article' }

describe('type mapping', () => {
  it('maps provider types explicitly', () => {
    expect(mapPaperType('article')).toBe('journal-article')
    expect(mapPaperType('journal-article')).toBe('journal-article')
    expect(mapPaperType('posted-content')).toBe('preprint')
    expect(mapPaperType('preprint')).toBe('preprint')
    expect(mapPaperType('book-chapter')).toBe('chapter')
    expect(mapPaperType('journal')).toBe('journal-article')
    expect(mapPaperType('something-new')).toBe('other')
  })
})

describe('normalisePaper', () => {
  it('merges a search result with library details, filling volume, issue and pages', () => {
    const details = { id: 'w1', title: 'Formal–informal economy linkages and unemployment in South Africa', authors: [{ name: 'Rob Davies', affiliations: [] }], type: 'article',
      source: { name: 'South African Journal of Economics', volume: '78', issue: '4', pages: '551-569', issn: [] }, topics: [], keywords: [], identifiers: {},
      fullText: { status: 'unavailable', canOpenInViewer: false, isOpenAccess: false }, library: { isSaved: false, collections: [] }, provenance: [] } as unknown as PaperDetails
    const paper = normalisePaper(paperFromSearchResult(result), paperFromDetails(details))
    expect(paper).toMatchObject({ volume: '78', issue: '4', pages: '551-569', type: 'journal-article', doi: '10.1111/j.1813-6982.2010.01250.x' })
    expect(paper.authors).toHaveLength(2)
    // The mixed-case title replaces the ALL-CAPS one.
    expect(paper.title).toBe('Formal–informal economy linkages and unemployment in South Africa')
  })
  it('reads a Crossref lookup', () => {
    const p = paperFromCitation({ itemType: 'journal', authors: [{ firstName: 'Ada', middleInitial: 'B', lastName: 'Lovelace' }], title: 'T', publicationYear: 1843, journalName: 'J', volume: '1', issue: null, pages: null, doi: null, url: null, publisher: null })
    expect(p.authors).toEqual([{ family: 'Lovelace', given: 'Ada B' }])
    expect(p.issue).toBeUndefined()
  })
})

describe('mergePaper', () => {
  const base: Paper = { title: 'My title', authors: [{ family: 'Smith', given: 'Jo' }], type: 'journal-article', volume: '1', userEdited: ['volume', 'title'] }
  it('never overwrites a field the user edited', () => {
    const merged = mergePaper(base, { volume: '99', title: 'Other', issue: '3' })
    expect(merged.volume).toBe('1')
    expect(merged.title).toBe('My title')
    expect(merged.issue).toBe('3')
  })
  it('replaces a filled field only with a more complete value', () => {
    const merged = mergePaper({ title: 'T', authors: [{ family: 'Smith', given: 'J' }], type: 'other', pages: '12' },
      { pages: '12-20', type: 'book', authors: [{ family: 'Smith', given: 'Jane' }, { family: 'Lee', given: 'Kim' }] })
    expect(merged).toMatchObject({ pages: '12-20', type: 'book' })
    expect(merged.authors).toHaveLength(2)
  })
})

describe('enrichPaperMetadata', () => {
  beforeEach(clearEnrichmentCache)
  const paper: Paper = { title: 'T', authors: [], type: 'journal-article', doi: '10.1234/x' }
  it('caches by DOI so a paper is looked up once', async () => {
    const resolveDoi = vi.fn().mockResolvedValue({ title: 'T', volume: '7', containerTitle: 'J' })
    const a = await enrichPaperMetadata(paper, { resolveDoi })
    const b = await enrichPaperMetadata({ ...paper }, { resolveDoi })
    expect(resolveDoi).toHaveBeenCalledTimes(1)
    expect(a.volume).toBe('7'); expect(b.volume).toBe('7')
  })
  it("keeps the user's edits and survives a failed lookup", async () => {
    const edited = await enrichPaperMetadata({ ...paper, volume: '3', userEdited: ['volume'] }, { resolveDoi: async () => ({ title: 'T', volume: '7', issue: '2' }) })
    expect(edited).toMatchObject({ volume: '3', issue: '2' })
    clearEnrichmentCache()
    const failed = await enrichPaperMetadata(paper, { resolveDoi: async () => { throw new Error('offline') } })
    expect(failed).toEqual(paper)
  })
})
