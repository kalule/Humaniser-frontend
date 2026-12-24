import { describe, expect, it } from 'vitest'
import { countLiterature, hasApprovedSections, tabCounts, webLines } from './literatureSummary'

describe('literatureSummary', () => {
  it('separates [Library] document lines from web lines', () => {
    expect(webLines('[Library] Paper A\n10.1000/x1\n\nhttps://example.org')).toEqual(['10.1000/x1', 'https://example.org'])
  })

  it('counts documents, web and included saved sources', () => {
    const c = countLiterature(2, '[Library] A\n[Library] B\n10.1000/x1', [
      { title: 'Paper one', source: 'saved_source', includedByStudent: true },
      { title: 'Paper two', source: 'saved_source', includedByStudent: false },
    ])
    expect(c).toEqual({ documents: 2, web: 1, saved: 1, total: 4 })
  })

  // PS-16: Guided said 7 sources when the student had chosen 13, six of which the app had already found.
  it('counts every paper the student chose, wherever it came from', () => {
    const c = countLiterature(0, '', [
      { title: 'Paper one', source: 'saved_source', includedByStudent: true },
      { title: 'Paper two', source: 'openalex', includedByStudent: true },
      { title: 'Paper three', source: 'semantic_scholar', includedByStudent: false },
    ])
    expect(c).toEqual({ documents: 0, web: 0, saved: 2, total: 2 })
  })

  it('does not count a pasted reference or a chosen document twice once the app has fetched it', () => {
    const c = countLiterature(1, '[Library] A study of dense retrieval\nhttps://doi.org/10.1000/X1', [
      { title: 'A study of dense retrieval', source: 'library', includedByStudent: true },
      { title: 'Another paper', doi: '10.1000/x1', source: 'crossref', includedByStudent: true },
    ])
    expect(c.total).toBe(2)
  })

  it('tab counts: Both is documents + web, zero stays zero', () => {
    expect(tabCounts({ documents: 0, web: 5, saved: 3, total: 8 })).toEqual({ documents: 0, web: 5, both: 5 })
  })

  it('notice condition: only when a section is approved', () => {
    expect(hasApprovedSections([{ status: 'Draft' }, { status: 'NotStarted' }])).toBe(false)
    expect(hasApprovedSections([{ status: 'Draft' }, { status: 'Approved' }])).toBe(true)
    expect(hasApprovedSections([])).toBe(false)
  })
})
