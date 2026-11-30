import { describe, expect, it } from 'vitest'
import type { Draft } from './citationChecks'
import { doiFromUrl, fillEmptyFields, missingFields, referenceStatus } from './citationMissing'

const d = (over: Partial<Draft> = {}): Draft => ({ itemType: 'journal', title: 'T', authors: [{ firstName: 'A', middleInitial: '', lastName: 'B' }],
  publicationYear: 2023, journalName: 'J', volume: null, issue: null, pages: null, doi: '10.1/x', url: null, publisher: null, ...over })

describe('missingFields', () => {
  it('lists volume, issue and pages for a journal article', () => expect(missingFields(d())).toEqual(['volume', 'issue', 'pages']))
  it('treats whitespace as empty and clears once filled', () => {
    expect(missingFields(d({ volume: '  ' }))).toContain('volume')
    expect(missingFields(d({ volume: '1', issue: '2', pages: '3' }))).toEqual([])
  })
  it('depends on the type', () => {
    expect(missingFields(d({ itemType: 'book', publisher: null }))).toEqual(['publisher'])
    expect(missingFields(d({ itemType: 'website' }))).toEqual(['url'])
  })
})

describe('fillEmptyFields', () => {
  it('fills blanks only and never overwrites user edits', () => {
    const { draft, filled } = fillEmptyFields(d({ volume: '9', pages: null }), d({ volume: '1', issue: '2', pages: '3–4', journalName: 'Other' }))
    expect(draft).toMatchObject({ volume: '9', issue: '2', pages: '3–4', journalName: 'J' })
    expect(filled).toEqual(['issue', 'pages'])
  })
})

describe('referenceStatus', () => {
  it('maps source and completeness', () => {
    expect(referenceStatus(d({ volume: '1', issue: '1', pages: '1' }), 'crossref')).toBe('verified')
    expect(referenceStatus(d(), 'crossref')).toBe('incomplete')
    expect(referenceStatus(d({ volume: '1', issue: '1', pages: '1' }), 'parsed-text')).toBe('review')
    expect(referenceStatus(d({ volume: '1', issue: '1', pages: '1' }))).toBeNull()
    expect(referenceStatus(d())).toBe('incomplete')
  })
})

describe('doiFromUrl', () => {
  it('extracts a DOI from a doi.org link only', () => {
    expect(doiFromUrl('https://doi.org/10.25159/1998-8125/13795')).toBe('10.25159/1998-8125/13795')
    expect(doiFromUrl('https://example.com/10.1/x')).toBeNull()
  })
})
