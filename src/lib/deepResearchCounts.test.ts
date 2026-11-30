import { describe, expect, it } from 'vitest'
import { buildCitationIndex, dedupeByDoi, mergeSourceRows } from './deepResearchView'
import { deepResearchCounts, partitionOf, partitionSources, savePlan, savedToastMessage } from './deepResearchCounts'
import { referenceReport, referenceRows, referenceSession } from '../test/deepResearchReferenceFixture'

const groups = dedupeByDoi(mergeSourceRows(referenceRows))
const cited = buildCitationIndex(groups, referenceReport, []).cited
const counts = deepResearchCounts(referenceSession().result!.counts, groups, cited)

describe('the reference session (143 found, 42 accepted, 12 cited)', () => {
  it('has the server’s numbers, once', () => {
    expect(counts).toMatchObject({ found: 143, accepted: 42, cited: 12, contradicts: 2, noEffect: 4, offTopic: 19, leftOut: 82, total: 143, source: 'server' })
  })

  it('splits the drawer into chips that add up to the total, with an Other chip for the rest', () => {
    const byId = Object.fromEntries(counts.parts.map(p => [p.id, p.n]))
    expect(byId).toEqual({ cited: 6, contradicts: 2, noEffect: 4, offTopic: 19, left: 82, other: 30 })
    expect(counts.parts.reduce((n, p) => n + p.n, 0)).toBe(counts.total)
  })

  it('files a cited source that contradicts under Contradicts, never under Cited, and says how many that is', () => {
    const x1 = groups.find(g => g.id === 'x1')!
    expect(partitionOf(x1, cited)).toBe('contradicts')
    expect(counts.citedElsewhere).toBe(6)
  })

  it('puts every source in exactly one chip', () => {
    const part = partitionSources(groups, cited)
    const all = Object.values(part).flat().map(g => g.id)
    expect(new Set(all).size).toBe(all.length)
    expect(all).toHaveLength(groups.length)
  })
})

describe('an older response with no counts', () => {
  it('reads the numbers off the list instead, and the chips still add up', () => {
    const c = deepResearchCounts(undefined, groups, cited)
    expect(c.source).toBe('list')
    expect(c).toMatchObject({ found: 143, accepted: 42, cited: 12, offTopic: 19, leftOut: 82 })
    expect(c.parts.reduce((n, p) => n + p.n, 0)).toBe(143)
  })
})

describe('what the save actions would save', () => {
  it('counts the cited papers separately from every accepted one, and drops what is already saved', () => {
    const plan = savePlan(groups, cited, new Set())
    expect(plan.cited).toHaveLength(12)
    expect(plan.accepted).toHaveLength(42)
    const saved = new Set(plan.cited.flatMap(g => [g.id]))
    const after = savePlan(groups, cited, saved)
    expect(after.cited).toHaveLength(0)
    expect(after.accepted).toHaveLength(30)
  })
})

describe('the save toast', () => {
  it('says how many were saved and how many were already there', () => {
    expect(savedToastMessage({ added: 12, already: 3, failed: 0 })).toEqual({ ok: true, text: '12 saved, 3 already in your references.' })
    expect(savedToastMessage({ added: 12, already: 0, failed: 0 }).text).toBe('12 saved.')
    expect(savedToastMessage({ added: 0, already: 3, failed: 0 }).text).toBe('All 3 already in your references.')
  })
  it('reports a failure as an error that still says what was saved', () => {
    expect(savedToastMessage({ added: 10, already: 2, failed: 1 })).toEqual({ ok: false, text: '10 saved, 2 already in your references, but 1 could not be added.' })
  })
})
