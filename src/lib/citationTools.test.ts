import { describe, expect, it, vi } from 'vitest'
import { FORMAT_STYLES, type CitationDto } from '../types/citation'
import { bibliographyEntries, toBibTex, toRis } from './citationExport'
import { parseBibTex, parseRis } from './citationImport'
import { fieldIssues, findDuplicate, mergeDraft, toTitleCase, type Draft } from './citationChecks'
import { citationRecordInText, citationRecordReference } from './csl/citationRecord'

const draft: Draft = { itemType: 'journal', title: 'Learning Analytics in Practice', authors: [{ firstName: 'Jane', middleInitial: 'A.', lastName: 'Smith' }, { firstName: 'Kim', middleInitial: '', lastName: 'Lee' }],
  publicationYear: 2023, journalName: 'Journal of Testing', volume: '12', issue: '3', pages: '45–67', doi: '10.1016/j.x.2023.001', url: null, publisher: null }
const saved = (over: Partial<CitationDto> = {}): CitationDto => ({ ...draft, id: 'a', cachedApa7: null, cachedHarvard: null, cachedIeee: null, cachedMla: null, cachedChicago: null, cachedVancouver: null, createdAt: '2026-01-01', ...over })

// The first CSL engine load is slow when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 })

describe('formatted output uses the shared formatter', () => {
  it.each(FORMAT_STYLES)('bibliography entry for %s equals citationRecordReference', style => {
    expect(bibliographyEntries([saved()], style)[0]).toBe(citationRecordReference(draft, style))
  })
  it('gives parenthetical and narrative in-text forms for author-date styles, numeric only for IEEE', () => {
    const apa = citationRecordInText(draft, 'apa7')
    expect(apa.parenthetical).toContain('Smith')
    expect(apa.parenthetical).toContain('2023')
    expect(apa.narrative).toContain('Smith')
    expect(citationRecordInText(draft, 'ieee')).toMatchObject({ narrative: null })
    expect(citationRecordInText(draft, 'ieee').parenthetical).toMatch(/\[1\]/)
  })
})

describe('RIS and BibTeX', () => {
  it('writes BibTeX and RIS that round-trip through the importers', () => {
    const bib = parseBibTex(toBibTex([draft]))[0]
    expect(bib).toMatchObject({ title: draft.title, publicationYear: 2023, journalName: 'Journal of Testing', doi: draft.doi, pages: '45–67' })
    expect(bib.authors.map(a => a.lastName)).toEqual(['Smith', 'Lee'])
    const ris = parseRis(toRis([draft]))[0]
    expect(ris).toMatchObject({ title: draft.title, publicationYear: 2023, volume: '12', issue: '3', pages: '45–67', doi: draft.doi })
    expect(ris.authors[0]).toMatchObject({ lastName: 'Smith', firstName: 'Jane' })
  })
  it('parses a .bib fixture, skipping @comment and leaving missing fields null', () => {
    const fixture = `@comment{ignore me}\n@article{k1,\n author = {Doe, John and Mary Major},\n title = {A {Study} of Things},\n year = 2020,\n journal = "Things Weekly"\n}\n@book{k2, title={No Author Book}}`
    const refs = parseBibTex(fixture)
    expect(refs).toHaveLength(2)
    expect(refs[0].authors).toEqual([{ firstName: 'John', middleInitial: '', lastName: 'Doe' }, { firstName: 'Mary', middleInitial: '', lastName: 'Major' }])
    expect(refs[0]).toMatchObject({ title: 'A Study of Things', publicationYear: 2020, journalName: 'Things Weekly', itemType: 'journal' })
    expect(refs[1]).toMatchObject({ itemType: 'book', authors: [], publicationYear: null, doi: null })
  })
  it('parses a .ris fixture with two records', () => {
    const fixture = 'TY  - JOUR\nAU  - Doe, John\nTI  - First\nPY  - 2019///\nSP  - 1\nEP  - 9\nER  - \n\nTY  - BOOK\nTI  - Second\nER  - \n'
    const refs = parseRis(fixture)
    expect(refs.map(r => r.title)).toEqual(['First', 'Second'])
    expect(refs[0]).toMatchObject({ publicationYear: 2019, pages: '1–9' })
    expect(refs[1].itemType).toBe('book')
  })
})

describe('trust checks', () => {
  it('flags missing fields and leaves them empty', () => {
    const issues = fieldIssues({ ...draft, authors: [], publicationYear: null, journalName: null })
    expect(issues.map(i => i.field)).toEqual(['authors', 'year', 'container'])
  })
  it('suggests, but never silently applies, title-case and surname fixes', () => {
    const d: Draft = { ...draft, title: 'LEARNING ANALYTICS IN PRACTICE', authors: [{ firstName: 'J', middleInitial: '', lastName: 'SMITH' }] }
    const issues = fieldIssues(d)
    expect(d.title).toBe('LEARNING ANALYTICS IN PRACTICE')
    const fixed = issues.reduce((acc, i) => i.fix ? i.fix.apply(acc) : acc, d)
    expect(fixed.title).toBe('Learning Analytics in Practice')
    expect(fixed.authors[0].lastName).toBe('Smith')
  })
  it('title-cases small words', () => { expect(toTitleCase('THE ART OF WAR')).toBe('The Art of War') })
  it('detects duplicates by DOI (any form) and by title, author and year', () => {
    expect(findDuplicate({ ...draft, doi: 'https://doi.org/10.1016/J.X.2023.001', title: 'different' }, [saved()])).toMatchObject({ by: 'doi' })
    expect(findDuplicate({ ...draft, doi: null, title: 'learning analytics in practice!' }, [saved({ doi: null })])).toMatchObject({ by: 'title-author-year' })
    expect(findDuplicate({ ...draft, doi: null, publicationYear: 2019 }, [saved({ doi: null })])).toBeNull()
  })
  it('merge fills only blanks of the existing record', () => {
    const merged = mergeDraft(saved({ pages: null, volume: '9' }), { ...draft, volume: '12', pages: '1–2' })
    expect(merged).toMatchObject({ volume: '9', pages: '1–2' })
  })
})
