import { describe, expect, it } from 'vitest'
import { rescreenInfo, SCREENING_COST_NOTE } from './literatureReviewRescreen'
import { fullTextSummary, lookupSummary } from './literatureReviewFullText'
import type { MatrixStudy } from './literatureMatrix'

describe('rescreenInfo', () => {
  const base = { screeningStatus: 'Completed', unjudgedByAi: 0, noAbstract: 0, total: 397 }
  it('says it the way the brief does for papers with no abstract, and not at all when there are none', () => {
    expect(rescreenInfo({ ...base, noAbstract: 4 }).noAbstractText).toBe('4 papers had no abstract and need your decision.')
    expect(rescreenInfo({ ...base, noAbstract: 1 }).noAbstractText).toBe('1 paper had no abstract and needs your decision.')
    expect(rescreenInfo(base).noAbstractText).toBeNull()
  })
  it('offers to re-screen the unjudged ones only when some exist, and says what stays true', () => {
    const info = rescreenInfo({ ...base, unjudgedByAi: 3 })
    expect(info.unjudgedButton).toBe('Re-screen 3 unjudged papers')
    expect(info.unjudgedText).toBe('3 papers were not judged: the screening service failed for them.')
    expect(info.unjudgedNote).toContain('Only the papers not yet judged are screened.')
    expect(info.unjudgedNote).toContain('Your own decisions are never changed.')
    expect(info.unjudgedNote).toContain(SCREENING_COST_NOTE)
    expect(rescreenInfo({ ...base, unjudgedByAi: 1 }).unjudgedButton).toBe('Re-screen the unjudged paper')
    expect(rescreenInfo(base).unjudgedButton).toBeNull()
  })
  it('offers nothing to re-screen while screening is still running or has not run', () => {
    expect(rescreenInfo({ ...base, screeningStatus: 'Running', unjudgedByAi: 50 })).toMatchObject({ unjudgedButton: null, unjudgedText: null, canRescreenAll: false })
    expect(rescreenInfo({ ...base, screeningStatus: 'NotStarted', unjudgedByAi: 397 }).unjudgedButton).toBeNull()
  })
  it('offers Re-screen all after a finished run, with a confirmation that says what it replaces', () => {
    const info = rescreenInfo(base)
    expect(info.canRescreenAll).toBe(true)
    expect(info.rescreenAllLabel).toBe('Re-screen all 397 papers…')
    expect(info.rescreenAllConfirm).toContain('Screen all 397 papers again?')
    expect(info.rescreenAllConfirm).toContain('replaces its earlier verdicts and reasons')
    expect(info.rescreenAllConfirm).toContain('Your own decisions are never changed.')
    expect(rescreenInfo({ ...base, total: 0 }).canRescreenAll).toBe(false)
  })
})

const study = (id: string, material: MatrixStudy['material'], doi: string | null = '10.1/x'): MatrixStudy => ({
  id, documentId: `d${id}`, title: `Study ${id}`, authors: [], year: 2020, journal: null, doi, docType: 'Journal Article', sourceDeleted: false, material,
  uploadedFileName: null, possibleDuplicateOfId: null, possibleDuplicateReason: null, design: null, notes: null, extractionState: 'NotExtracted',
  provenance: [], addedAt: '', extractionError: null, cells: [], themes: [],
})

describe('fullTextSummary', () => {
  it('leads with the limitation when most sources have no full text', () => {
    const rows = [study('1', 'Abstract'), study('2', 'Abstract'), study('3', 'Metadata', null), study('4', 'FullText')]
    const s = fullTextSummary(rows)
    expect(s.needText.map(r => r.id)).toEqual(['1', '2', '3'])
    expect(s.lookupable.map(r => r.id)).toEqual(['1', '2'])   // a lookup needs a DOI
    expect(s.mostly).toBe(true)
    expect(s.banner).toBe('Evidence will come from abstracts only for most sources (3 of 4). Add full text for stronger extraction.')
  })
  it('is plainer when only a few lack it, and silent when none do', () => {
    expect(fullTextSummary([study('1', 'Abstract'), study('2', 'FullText'), study('3', 'FullText')]).banner)
      .toBe('1 source of 3 has no full text, so its evidence will come from the abstract only.')
    expect(fullTextSummary([study('1', 'FullText')]).banner).toBeNull()
    expect(fullTextSummary([]).banner).toBeNull()
  })
  it('does not count sources taken out of the review', () => {
    const s = fullTextSummary([study('1', 'Abstract'), study('2', 'Abstract')], new Set(['2']))
    expect(s.total).toBe(1)
    expect(s.needText.map(r => r.id)).toEqual(['1'])
  })
})

describe('lookupSummary', () => {
  it('shows progress, then the outcome with what to do about the ones not found', () => {
    expect(lookupSummary({ found: 2, notFound: 1, failed: 0, done: 3, total: 10, stopped: false })).toBe('Looking for free copies: 3 of 10 checked, 2 found.')
    expect(lookupSummary({ found: 12, notFound: 28, failed: 0, done: 40, total: 40, stopped: false })).toBe('12 free copies found, 28 had none. Upload the PDF for any that matter.')
    expect(lookupSummary({ found: 1, notFound: 0, failed: 1, done: 2, total: 2, stopped: false })).toBe('1 free copy found, 1 could not be checked.')
  })
  it('says how many were left when stopped', () => {
    expect(lookupSummary({ found: 3, notFound: 2, failed: 0, done: 5, total: 20, stopped: true })).toBe('3 free copies found, 2 had none; stopped with 15 left. Upload the PDF for any that matter.')
  })
})
