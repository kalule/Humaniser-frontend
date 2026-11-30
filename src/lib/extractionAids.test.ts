import { describe, expect, it } from 'vitest'
import type { ExtractedValueItem, ExtractionRecord, ExtractionSummary } from '../types/systematicReview'
import {
  cellLabel, cellState, checkingProgress, costLine, keepEditsSentence, methodsSentence, needsText, progressLabel, removalWarning,
  resultSentence, stepCount, staleSource, textBasis, truncationNote,
} from './extractionAids'

const value = (over: Partial<ExtractedValueItem> = {}): ExtractedValueItem => ({
  id: 'v1', variableId: 'x', value: '120', sourceExcerpt: 'We randomised 120 adults.', sourceType: 'Abstract', isManualOverride: false,
  attempted: true, quoteVerified: true, notReported: false, checkedAt: null, aiValue: null, ...over,
})
const record = (over: Partial<ExtractionRecord> = {}): ExtractionRecord => ({
  paperId: 'p1', title: 'T', authors: 'A', publicationDate: '2020', journal: 'J', doi: '', source: 'PubMed', typeBadge: '', citations: 0,
  abstract: 'An abstract.', fullTextStatus: 'PdfUnavailable', useAbstractFallback: true, values: [], ...over,
})
const summary = (over: Partial<ExtractionSummary> = {}): ExtractionSummary => ({
  total: 10, extracted: 8, needsPdf: 0, abstractOnly: 3, noUsableText: 0, readyToRun: 2, toCheck: 0, checked: 0, valuesTotal: 0, edited: 0,
  fromFullText: 0, fromAbstract: 0, aiModel: null, ...over,
})

describe('cellState', () => {
  it('puts the reviewer\'s own entry above everything the model said', () => {
    expect(cellState(value({ isManualOverride: true, quoteVerified: false }))).toBe('edited')
  })
  it('tells a value never tried from one the model found nothing for', () => {
    expect(cellState(value({ attempted: false, value: null }))).toBe('pending')
    expect(cellState(value({ value: null, notReported: true }))).toBe('not-reported')
  })
  it('flags a quote that is not in the text until the reviewer has checked it', () => {
    expect(cellState(value({ quoteVerified: false }))).toBe('check')
    expect(cellState(value({ quoteVerified: false, checkedAt: '2026-11-30T08:00:00Z' }))).toBe('ok')
    expect(cellState(value())).toBe('ok')
    expect(cellState(undefined)).toBe('pending')
  })
  it('has words for each mark, and none for a plain value', () => {
    expect(cellLabel('check')).toMatch(/quote not found/i)
    expect(cellLabel('ok')).toBe('')
  })
})

describe('text and stale values', () => {
  it('names the text a study can be read from', () => {
    expect(textBasis(record({ fullTextStatus: 'PdfUploaded' }))).toBe('full-text')
    expect(textBasis(record())).toBe('abstract')
    expect(textBasis(record({ useAbstractFallback: false }))).toBe('none')
    expect(textBasis(record({ abstract: '  ' }))).toBe('none')
    expect(needsText([record(), record({ paperId: 'p2', useAbstractFallback: false })]).map(r => r.paperId)).toEqual(['p2'])
  })
  it('notices a value read from the abstract once the full text is there', () => {
    expect(staleSource(record({ fullTextStatus: 'PdfUploaded' }), value())).toBe(true)
    expect(staleSource(record({ fullTextStatus: 'PdfUploaded' }), value({ sourceType: 'FullText' }))).toBe(false)
    expect(staleSource(record({ fullTextStatus: 'PdfUploaded' }), value({ isManualOverride: true }))).toBe(false)
    expect(staleSource(record(), value())).toBe(false)
  })
})

describe('run wording', () => {
  it('says what a run will read and cost, or that there is nothing left', () => {
    expect(costLine(12)).toBe('12 studies to read. 8 credits per run.')
    expect(costLine(1)).toMatch(/^1 study to read/)
    expect(costLine(0)).toMatch(/Every study that can be read has been read/)
  })
  it('counts the study being read, never past the end', () => {
    expect(progressLabel(0, 5)).toBe('Reading study 1 of 5')
    expect(progressLabel(5, 5)).toBe('Reading study 5 of 5')
    expect(progressLabel(0, 0)).toBe('Starting')
  })
  it('reports a run honestly, failures and an early stop included', () => {
    const base = { attempted: 10, extracted: 10, failed: [], noText: 0, cancelled: false, ranAt: null, truncated: 0 }
    expect(resultSentence(base)).toBe('Read 10 studies of 10.')
    expect(resultSentence({ ...base, extracted: 7, failed: [{ paperId: 'a', title: 'A', reason: 'x' }], cancelled: true }))
      .toBe('Read 7 studies of 10. 1 could not be read. You stopped it early.')
    expect(resultSentence({ ...base, attempted: 0, extracted: 0 })).toMatch(/Nothing to read/)
  })
  it('warns when long texts were cut short', () => {
    expect(truncationNote(0)).toBeNull()
    expect(truncationNote(2)).toMatch(/2 studies are longer than the model reads/)
  })
})

describe('warnings before losing work', () => {
  it('lists what removing a variable deletes, including grading', () => {
    expect(removalWarning('Sample size', { values: 12, edited: 3, gradeAssessments: 5, effectData: 0 }))
      .toBe('This also deletes 12 extracted values (3 you edited), its 5 evidence grading ratings. It can\'t be undone.')
    expect(removalWarning('Dose', { values: 0, edited: 0, gradeAssessments: 0, effectData: 0 })).toMatch(/nothing else is lost/)
  })
  it('asks whether to keep the reviewer\'s edits when a study is read again', () => {
    expect(keepEditsSentence(1)).toMatch(/1 value for this study\. Keep it/)
    expect(keepEditsSentence(3)).toMatch(/3 values for this study\. Keep them/)
  })
})

describe('summary lines', () => {
  it('shows checking progress only once there are values', () => {
    expect(checkingProgress(summary())).toBeNull()
    expect(checkingProgress(summary({ valuesTotal: 40, checked: 12, toCheck: 3 }))).toBe('12 of 40 values checked by you · 3 with a quote not found in the text')
  })
  it('adds the values to check to the stepper text', () => {
    expect(stepCount(summary())).toBe('8 extracted')
    expect(stepCount(summary({ toCheck: 4 }))).toBe('8 extracted · 4 to check')
  })
  it('writes a methods sentence from what really happened', () => {
    expect(methodsSentence(summary(), [{ name: 'a' }])).toBeNull()
    const s = methodsSentence(summary({ valuesTotal: 40, checked: 30, edited: 4, fromFullText: 6, fromAbstract: 2, aiModel: 'gpt-x' }), [{ name: 'a' }, { name: 'b' }])
    expect(s).toBe('Data on 2 variables were extracted from 10 included studies by an AI model (gpt-x), reading the full text of 6 studies and the abstract of 2 studies. '
      + 'The reviewer confirmed or corrected 30 of 40 values; 4 (10%) were changed by hand.')
  })
})
