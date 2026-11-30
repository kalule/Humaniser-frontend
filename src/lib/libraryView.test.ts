import { describe, expect, it } from 'vitest'
import type { ResearchDocument } from '../types/webLibrary'
import { abstractSnippet, findDuplicates, libraryCounts, matchesLibraryFilters, originOf, originOptions, rowChips } from './libraryView'

const doc = (patch: Partial<ResearchDocument> & { id: string }): ResearchDocument => ({
  title: 'Untitled', authors: [], docType: 'Journal Article', tags: [], folderId: null, abstract: 'An abstract.',
  createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', ...patch,
})
const NOW = new Date('2026-12-01T00:00:00Z')

describe('originOf', () => {
  it('names a research session with its title and date', () => {
    const o = originOf(doc({ id: 'a', origin: { kind: 'deep-research', sessionId: 's1', sessionTitle: 'leadership styles', savedAt: '2026-11-30T10:00:00Z' } }), NOW)
    expect(o.label).toBe('Deep Research · leadership styles · 30 Nov')
    expect(o.key).toBe('deep-research:s1')
  })

  it('says Literature Search for a paper with a canonical work id and Imported for the rest, when the server sends no origin', () => {
    expect(originOf(doc({ id: 'a', canonicalWorkId: 'w1', createdAt: '2026-10-12T08:00:00Z' }), NOW).label).toBe('Literature Search · 12 Oct')
    expect(originOf(doc({ id: 'b' }), NOW).label).toBe('Imported')
  })

  it('adds the year when the date is not this year', () => {
    expect(originOf(doc({ id: 'a', canonicalWorkId: 'w1', createdAt: '2025-03-04T08:00:00Z' }), NOW).label).toBe('Literature Search · 4 Mar 2025')
  })

  it('lists each origin once, with research sessions separate', () => {
    const opts = originOptions([
      doc({ id: '1', canonicalWorkId: 'w' }), doc({ id: '2', canonicalWorkId: 'w' }), doc({ id: '3' }),
      doc({ id: '4', origin: { kind: 'deep-research', sessionId: 's1', sessionTitle: 'leadership' } }),
    ])
    expect(opts.map(o => [o.key, o.n])).toEqual([['literature-search', 2], ['import', 1], ['deep-research:s1', 1]])
  })

  it('a kind filter takes every session of that kind, a session filter only its own', () => {
    const d = doc({ id: '4', origin: { kind: 'deep-research', sessionId: 's1' } })
    const read = () => true
    expect(matchesLibraryFilters(d, { origin: 'deep-research' }, '', read)).toBe(true)
    expect(matchesLibraryFilters(d, { origin: 'deep-research:s1' }, '', read)).toBe(true)
    expect(matchesLibraryFilters(d, { origin: 'deep-research:s2' }, '', read)).toBe(false)
    expect(matchesLibraryFilters(d, { origin: 'import' }, '', read)).toBe(false)
  })
})

describe('rowChips', () => {
  const journal = doc({ id: '1' })
  const preprint = doc({ id: '2', docType: 'Preprint' })

  it('gives the default type no chip and a different type one', () => {
    const list = [journal, preprint]
    expect(rowChips(journal, list)).toEqual([])
    expect(rowChips(preprint, list)).toEqual(['Preprint'])
  })

  it('leaves out a value that is the same for every paper in the list', () => {
    const books = [doc({ id: '1', docType: 'Book' }), doc({ id: '2', docType: 'Book' })]
    expect(rowChips(books[0], books)).toEqual([])
    const bare = [doc({ id: '1', abstract: undefined }), doc({ id: '2', abstract: undefined })]
    expect(rowChips(bare[0], bare)).toEqual([])
  })

  it('marks the paper with no abstract when others have one', () => {
    const noAbstract = doc({ id: '3', abstract: undefined })
    expect(rowChips(noAbstract, [journal, noAbstract])).toEqual(['No abstract'])
  })

  it('still shows a chip on a list of one', () => {
    expect(rowChips(preprint, [preprint])).toEqual(['Preprint'])
  })
})

describe('findDuplicates', () => {
  it('flags the later of two papers that share a DOI, or a normalised title', () => {
    const dups = findDuplicates([
      doc({ id: 'old', title: 'Leadership styles in schools', doi: '10.1/abc', createdAt: '2026-10-01T00:00:00Z' }),
      doc({ id: 'same-doi', title: 'Something else entirely', doi: 'https://doi.org/10.1/ABC', createdAt: '2026-11-01T00:00:00Z' }),
      doc({ id: 'same-title', title: 'Leadership Styles in Schools.', createdAt: '2026-11-02T00:00:00Z' }),
      doc({ id: 'other', title: 'A different paper about teachers', createdAt: '2026-11-03T00:00:00Z' }),
    ])
    expect([...dups.entries()]).toEqual([['same-doi', 'old'], ['same-title', 'old']])
  })

  it('ignores papers in the trash', () => {
    const dups = findDuplicates([
      doc({ id: 'a', title: 'Leadership styles in schools' }),
      doc({ id: 'b', title: 'Leadership styles in schools', folderId: '__trash__', createdAt: '2026-11-02T00:00:00Z' }),
    ])
    expect(dups.size).toBe(0)
  })
})

describe('libraryCounts', () => {
  it('counts the library once, with the trash and each folder apart', () => {
    const c = libraryCounts([
      doc({ id: '1' }), doc({ id: '2', folderId: 'f1' }), doc({ id: '3', folderId: 'f1' }), doc({ id: '4', folderId: '__trash__' }),
    ], [{ id: 'f1' }, { id: 'f2' }])
    expect(c).toEqual({ total: 3, trash: 1, byFolder: { f1: 2, f2: 0 } })
  })
})

describe('abstractSnippet', () => {
  it('is one line, cut at a word', () => {
    const s = abstractSnippet({ abstract: `First sentence.\n\nSecond   sentence ${'word '.repeat(80)}` }, 60)
    expect(s.includes('\n')).toBe(false)
    expect(s.endsWith('…')).toBe(true)
    expect(s.length).toBeLessThanOrEqual(61)
  })
  it('is empty without an abstract', () => { expect(abstractSnippet({})).toBe('') })
})
