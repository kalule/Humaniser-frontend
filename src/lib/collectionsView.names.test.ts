import { describe, expect, it } from 'vitest'
import { collectionCardLabel, collectionMeta, collectionYearSpan, findDuplicateCollection, findSimilarCollection, levenshtein } from './collectionsView'
import type { Collection } from '../types/webLibrary'

const existing = [{ id: 'a', name: 'unemployemnt' }, { id: 'b', name: 'Aids in South Africa' }, { id: 'c', name: 'AI' }]
const col = (over: Partial<Collection>): Collection => ({ id: 'x', name: 'X', paperCount: 2, createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-22T09:00:00Z', ...over })

describe('collection name checks', () => {
  it('finds an exact duplicate ignoring case, edges and repeated spaces', () => {
    expect(findDuplicateCollection('  AIDS   in south africa ', existing)?.id).toBe('b')
    expect(findDuplicateCollection('Anxiety', existing)).toBeNull()
    expect(findDuplicateCollection('aids in south africa', existing, 'b')).toBeNull() // renaming itself
  })

  it('flags a near miss only for names of 5+ characters within 2 edits', () => {
    expect(levenshtein('unemployment', 'unemployemnt')).toBe(2)
    expect(findSimilarCollection('Unemployment', existing)?.id).toBe('a')
    expect(findSimilarCollection('Employment', existing)).toBeNull()
    expect(findSimilarCollection('unemployemnt', existing)).toBeNull() // exact is a duplicate, not "similar"
    expect(findSimilarCollection('Al', existing)).toBeNull()
  })
})

describe('collection meta line', () => {
  const now = new Date('2026-11-30T12:00:00Z')
  it('uses a relative date with the exact date alongside', () => {
    const m = collectionMeta(col({}), now)
    expect(m).toMatchObject({ count: '2 papers', updated: 'Updated 8 days ago', updatedExact: 'Updated 22 Nov 2026', years: null })
  })
  it('shows a year range only when the papers span more than one year', () => {
    expect(collectionYearSpan(2010, 2010)).toBeNull()
    expect(collectionYearSpan(null, 2010)).toBeNull()
    expect(collectionYearSpan(2010, 2016)).toBe('2010–2016')
    expect(collectionMeta(col({ yearFrom: 2010, yearTo: 2016 }), now).years).toBe('2010–2016')
    expect(collectionMeta(col({ yearFrom: 2010, yearTo: 2010, paperCount: 1 }), now)).toMatchObject({ years: null, count: '1 paper' })
  })
  it('builds the accessible name of a card', () => {
    expect(collectionCardLabel(col({ name: 'Aids in South Africa', paperCount: 7, updatedAt: '2026-11-16T09:00:00Z' })))
      .toBe('Aids in South Africa, 7 papers, updated 16 Nov 2026')
  })
})
