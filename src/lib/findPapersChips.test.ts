import { describe, expect, it } from 'vitest'
import { activeFilterLabels, recentForDisplay, withoutFilter } from './findPapersChips'

describe('recentForDisplay', () => {
  it('never repeats a term (ignoring case) and keeps the six newest', () => {
    const r = recentForDisplay(['AI in healthcare', 'ai in healthcare ', 'a', 'b', 'c', 'd', 'e', 'f'])
    expect(r).toEqual(['AI in healthcare', 'a', 'b', 'c', 'd', 'e'])
  })
})

describe('active filter chips', () => {
  it('labels each active filter once and removes them one at a time', () => {
    const f = { yearFrom: 2015, yearTo: 2024, openAccess: true, type: 'review' as const, minCitations: 50, field: ' Public health ' }
    expect(activeFilterLabels(f).map(c => c.label)).toEqual(['Date: 2015–2024', 'Type: Review article', 'Access: Open access', 'Citations: 50+', 'Subject: Public health'])
    expect(withoutFilter(f, 'years')).toEqual({ openAccess: true, type: 'review', minCitations: 50, field: ' Public health ' })
    expect(activeFilterLabels({ minCitations: 0, field: '  ' })).toEqual([])
    expect(activeFilterLabels({ yearTo: 2000 })[0].label).toBe('Date: up to 2000')
  })
})
