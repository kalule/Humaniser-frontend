import { beforeEach, describe, expect, it } from 'vitest'
import { displayRecent, extractDoi, UI_MODES } from './findPapersInput'
import { clearRecentSearches, loadRecentSearches, removeRecentSearch, saveRecentSearch, writeRecentSearches } from './recentSearches'

describe('extractDoi', () => {
  it('finds a DOI that is bare, prefixed or a doi.org link', () => {
    const doi = '10.1111/j.1813-6982.2010.01250.x'
    expect(extractDoi(doi)).toBe(doi)
    expect(extractDoi(`  doi: ${doi} `)).toBe(doi)
    expect(extractDoi(`https://doi.org/${doi}`)).toBe(doi)
    expect(extractDoi(`http://dx.doi.org/${doi}.`)).toBe(doi)
  })
  it('does not mistake a topic, or a sentence containing a DOI, for one', () => {
    expect(extractDoi('unemployment in south africa')).toBeNull()
    expect(extractDoi('see 10.1111/abc for details')).toBeNull()
    expect(extractDoi('10.12/short')).toBeNull()
    expect(extractDoi('')).toBeNull()
  })
})

describe('displayRecent', () => {
  it('capitalises a lower-case search and leaves one with its own capitals alone', () => {
    expect(displayRecent('unemployment in south africa')).toBe('Unemployment in south africa')
    expect(displayRecent('AI in healthcare')).toBe('AI in healthcare')
    expect(displayRecent('Albert Bandura')).toBe('Albert Bandura')
  })
})

describe('modes', () => {
  it('offers Topic, Title, Author and DOI, each with its own placeholder', () => {
    expect(UI_MODES.map(m => m.label)).toEqual(['Topic', 'Title', 'Author', 'DOI'])
    expect(new Set(UI_MODES.map(m => m.placeholder)).size).toBe(4)
  })
})

describe('recent searches', () => {
  beforeEach(() => localStorage.clear())
  it('keeps newest first without repeats, and at most six', () => {
    for (const q of ['a', 'b', 'c', 'd', 'e', 'f']) saveRecentSearch(q)
    saveRecentSearch('D')
    expect(loadRecentSearches()).toEqual(['D', 'f', 'e', 'c', 'b', 'a'])
  })
  it('removes one search, and clears them all and puts them back', () => {
    writeRecentSearches(['x', 'y', 'z'])
    expect(removeRecentSearch('y')).toEqual(['x', 'z'])
    clearRecentSearches()
    expect(loadRecentSearches()).toEqual([])
    writeRecentSearches(['x', 'z'])
    expect(loadRecentSearches()).toEqual(['x', 'z'])
  })
  it('ignores damaged storage', () => {
    localStorage.setItem('research_library_recent_searches', '{"not":"a list"}')
    expect(loadRecentSearches()).toEqual([])
  })
})
