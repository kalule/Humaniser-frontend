import { describe, expect, it } from 'vitest'
import { countLiterature, hasApprovedSections, tabCounts, webLines } from './literatureSummary'

describe('literatureSummary', () => {
  it('separates [Library] document lines from web lines', () => {
    expect(webLines('[Library] Paper A\n10.1000/x1\n\nhttps://example.org')).toEqual(['10.1000/x1', 'https://example.org'])
  })

  it('counts documents, web and included saved sources', () => {
    const c = countLiterature(2, '[Library] A\n[Library] B\n10.1000/x1', [
      { source: 'saved_source', includedByStudent: true },
      { source: 'saved_source', includedByStudent: false },
      { source: 'openalex', includedByStudent: true },
    ])
    expect(c).toEqual({ documents: 2, web: 1, saved: 1, total: 4 })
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
