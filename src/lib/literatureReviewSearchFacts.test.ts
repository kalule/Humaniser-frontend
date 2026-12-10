// F1/F2/F4 (review 398a5e8f): the Search tab's cap line, time estimate and per-database limit wording.
import { describe, expect, it } from 'vitest'
import { capLine, capNote, searchEstimate } from './literatureReviewSearch'

describe('searchEstimate', () => {
  it('falls back to 1–2 minutes when the server has too few recent runs', () => {
    expect(searchEstimate(null)).toBe('Usually 1–2 minutes')
    expect(searchEstimate(0)).toBe('Usually 1–2 minutes')
  })
  it('states the typical time from recent runs', () => {
    expect(searchEstimate(40)).toBe('Usually under a minute')
    expect(searchEstimate(75)).toBe('Usually about a minute')
    expect(searchEstimate(190)).toBe('Usually about 3 minutes')
  })
})

describe('capLine', () => {
  it('shares the cap evenly per database per search, never below the per-call minimum', () => {
    expect(capLine({ cap: 1000, databases: 4, queries: 5 })).toBe('Up to 50 records per database per search (1,000 unique records in total).')
    expect(capLine({ cap: 500, databases: 5, queries: 10, minPerCall: 25 })).toBe('Up to 25 records per database per search (500 unique records in total).')
  })
  it('states only the total before the searches are known', () => {
    expect(capLine({ cap: 2000, databases: 3, queries: 0 })).toBe('Up to 2,000 unique records in total, shared over the databases and search strings.')
  })
})

describe('capNote', () => {
  it('gives a range when the limit varied across searches', () => {
    const n = capNote({ limit: 60, calls: 4, callsAtLimit: 2, minLimit: 25 })!
    expect(n.short).toBe('Yes: 25–60 per query, reached on 2 of 4')
    expect(n.long).toContain('Capped at between 25 and 60 records per query')
  })
  it('keeps "up to" when every search had the same limit', () => {
    expect(capNote({ limit: 60, calls: 4, callsAtLimit: 2, minLimit: 60 })!.short).toBe('Yes: up to 60 per query, reached on 2 of 4')
    expect(capNote({ limit: 60, calls: 4, callsAtLimit: 0 })).toBeNull()
  })
})
