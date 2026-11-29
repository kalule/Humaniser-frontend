import { describe, expect, it } from 'vitest'
import { extractable } from './literatureReview'

describe('extractable', () => {
  it('counts matrix rows not yet extracted, not the pool size (62 sources, 61 rows -> 61, so 183 credits at 3 each)', () => {
    expect(extractable({ matrixId: 'm', poolSize: 62, inMatrix: 61, extracted: 0, notLinked: 1 })).toBe(61)
  })
  it('excludes sources already extracted', () => {
    expect(extractable({ matrixId: 'm', poolSize: 62, inMatrix: 61, extracted: 10, notLinked: 1 })).toBe(51)
  })
  it('before a matrix exists, takes out sources that cannot be linked', () => {
    expect(extractable({ matrixId: null, poolSize: 62, inMatrix: 0, extracted: 0, notLinked: 1 })).toBe(61)
  })
  it('never goes below zero', () => {
    expect(extractable({ matrixId: 'm', poolSize: 5, inMatrix: 3, extracted: 4, notLinked: 0 })).toBe(0)
  })
})

import { extractPlan } from './literatureReview'

describe('extractPlan (the one Extract button)', () => {
  const e = { matrixId: 'm', poolSize: 62, inMatrix: 61, extracted: 0, notLinked: 1, creditsPerStudy: 3 }
  const row = (id: string, extractionState = 'NotExtracted') => ({ id, extractionState })

  it('with nothing ticked names every source still to extract and prices exactly those', () => {
    const p = extractPlan(e, [])
    expect(p).toMatchObject({ scope: 'all', count: 61, credits: 183, ids: null, scopeLine: 'All 61 not yet extracted' })
    expect(p.label).toBe('Extract 61 sources · up to 183 credits')
  })
  it('with rows ticked names, prices and sends only those', () => {
    const p = extractPlan(e, [row('a'), row('b'), row('c')])
    expect(p).toMatchObject({ scope: 'selected', count: 3, credits: 9, ids: ['a', 'b', 'c'], scopeLine: '3 selected' })
    expect(p.label).toBe('Extract 3 selected · up to 9 credits')
  })
  it('never counts or charges a ticked source that is already extracted', () => {
    const p = extractPlan(e, [row('a'), row('b', 'Extracted')])
    expect(p).toMatchObject({ count: 1, credits: 3, ids: ['a'], alreadyExtracted: 1 })
    expect(p.scopeLine).toBe('2 selected, 1 already extracted and left out')
  })
  it('says there is nothing to extract when every ticked source is already extracted', () => {
    const p = extractPlan(e, [row('a', 'Extracted')])
    expect(p.count).toBe(0)
    expect(p.label).toBe('Nothing to extract in the selection')
  })
  it('uses the singular for one source', () => {
    expect(extractPlan({ ...e, inMatrix: 1, notLinked: 0, poolSize: 1 }, []).label).toBe('Extract 1 source · up to 3 credits')
  })
})
