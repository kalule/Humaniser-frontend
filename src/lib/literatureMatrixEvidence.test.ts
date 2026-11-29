import { describe, expect, it } from 'vitest'
import { cellFlags, columnModeLabels, columnsForMode, ESSENTIAL_KEYS, isUnextracted, scrollCue, unextractedText } from './literatureMatrixEvidence'
import type { MatrixCell, MatrixColumn, MatrixStudy } from './literatureMatrix'

const KEYS = ['aim', 'research_questions', 'context', 'theory', 'design', 'sample', 'data_collection', 'analysis', 'findings', 'outcome_timing', 'limitations', 'recommendations', 'future_research', 'relevance']
const columns: MatrixColumn[] = KEYS.map((key, i) => ({ id: `c${i}`, key, label: key, instruction: '', isCustom: false, isInterpretation: key === 'relevance', ordinal: i, isVisible: true }))

describe('columns', () => {
  it('shows the six essentials by default, in the matrix\'s own order, out of the review\'s fourteen', () => {
    expect(columns).toHaveLength(14)
    expect(columnsForMode(columns, 'essential').map(c => c.key)).toEqual(['aim', 'context', 'design', 'sample', 'findings', 'limitations'])
    expect([...ESSENTIAL_KEYS]).toHaveLength(6)
  })
  it('shows all of them on request', () => {
    expect(columnsForMode(columns, 'all')).toHaveLength(14)
  })
  it('falls back to everything for a matrix that has none of the essentials', () => {
    const custom = [{ ...columns[1], key: 'my_a' }, { ...columns[3], key: 'my_b' }]
    expect(columnsForMode(custom, 'essential')).toHaveLength(2)
  })
  it('labels the two modes with their counts, and says when there is nothing to choose', () => {
    expect(columnModeLabels(columns)).toEqual({ essential: 'Essential (6)', all: 'All 14 columns', canToggle: true })
    expect(columnModeLabels(columns.filter(c => (ESSENTIAL_KEYS as readonly string[]).includes(c.key))).canToggle).toBe(false)
  })
})

const cell = (extra: Partial<MatrixCell>): MatrixCell => ({
  columnId: 'c0', key: 'aim', value: 'A value', status: 'FullTextVerified', verified: false, edited: false, aiValue: 'A value', aiStatus: 'FullTextVerified',
  confidence: 'high', flag: null, passages: 1, ...extra,
})

describe('cellFlags', () => {
  it('is quiet for a confident, supported value', () => {
    expect(cellFlags(cell({}))).toEqual({ lowConfidence: false, unsupported: false, flagText: null, edited: false, needsCheck: false })
  })
  it('flags low confidence, in any case', () => {
    expect(cellFlags(cell({ confidence: 'low' })).lowConfidence).toBe(true)
    expect(cellFlags(cell({ confidence: 'Low' })).needsCheck).toBe(true)
  })
  it('flags a value whose passage could not be confirmed, with the reason in words', () => {
    const f = cellFlags(cell({ status: 'Uncertain', flag: 'passage_not_found' }))
    expect(f).toMatchObject({ unsupported: true, needsCheck: true })
    expect(f.flagText).toBe('The passage given for this value is not in the text, so it was not kept.')
    expect(cellFlags(cell({ flag: 'number_not_in_passage' })).flagText).toContain('A number in this value does not appear in its passage')
  })
  it('marks a value the researcher wrote or corrected, and does not hold the model\'s doubts against it', () => {
    const f = cellFlags(cell({ edited: true, status: 'UserSupplied', confidence: 'low', flag: 'passage_not_found' }))
    expect(f).toEqual({ lowConfidence: false, unsupported: false, flagText: null, edited: true, needsCheck: false })
    expect(cellFlags(cell({ status: 'UserSupplied' })).edited).toBe(true)
  })
  it('has nothing to say about a cell that does not exist', () => {
    expect(cellFlags(undefined).needsCheck).toBe(false)
  })
})

const row = (extractionState: MatrixStudy['extractionState'], cells: MatrixCell[] = []) => ({ extractionState, cells }) as Pick<MatrixStudy, 'extractionState' | 'cells'>
describe('unextracted rows', () => {
  it('are rows with nothing extracted and nothing entered, and say which kind of waiting it is', () => {
    expect(isUnextracted(row('NotExtracted'))).toBe(true)
    expect(isUnextracted(row('Queued'))).toBe(true)
    expect(isUnextracted(row('Failed'))).toBe(true)
    expect(unextractedText(row('NotExtracted'))).toBe('not extracted yet')
    expect(unextractedText(row('Queued'))).toBe('waiting to be analysed')
    expect(unextractedText(row('Failed'))).toBe('could not be analysed')
  })
  it('are not rows that were extracted, or that hold a value the researcher typed', () => {
    expect(isUnextracted(row('Extracted'))).toBe(false)
    expect(isUnextracted(row('NotExtracted', [cell({ edited: true, status: 'UserSupplied' })]))).toBe(false)
  })
})

describe('scrollCue', () => {
  it('says there is more while table is off the right edge', () => {
    expect(scrollCue({ scrollLeft: 0, clientWidth: 800, scrollWidth: 2400 })).toBe('more')
    expect(scrollCue({ scrollLeft: 900, clientWidth: 800, scrollWidth: 2400 })).toBe('more')
  })
  it('says nothing when it all fits, or at the far end', () => {
    expect(scrollCue({ scrollLeft: 0, clientWidth: 800, scrollWidth: 800 })).toBe('none')
    expect(scrollCue({ scrollLeft: 1600, clientWidth: 800, scrollWidth: 2400 })).toBe('none')
    expect(scrollCue({ scrollLeft: 1595, clientWidth: 800, scrollWidth: 2400 })).toBe('none')   // within a few pixels counts as the end
    expect(scrollCue({ scrollLeft: 0, clientWidth: 0, scrollWidth: 0 })).toBe('none')           // not laid out yet
  })
})
