import { describe, expect, it } from 'vitest'
import { activeRowIds, openViewId, railRowKind } from './railHighlight'

const ROWS = [
  { stepId: 'research-topic', group: 'setup' as const, confirmed: true },
  { stepId: 'literature', group: 'setup' as const, confirmed: false },
  { stepId: '0.0', group: 'chapters' as const, confirmed: false },
  { stepId: '1.0', group: 'chapters' as const, confirmed: false },
  { stepId: '1.2', group: 'chapters' as const, confirmed: false },
  { stepId: 'references', group: 'output' as const, confirmed: false },
]

describe('sidebar highlight', () => {
  it('highlights only the open section, even when the step pointer is on an unfinished setup step', () => {
    const open = { activeSectionCode: '0.0', currentStepId: 'literature' }
    expect(activeRowIds(ROWS, open)).toEqual(['0.0'])
    expect(railRowKind({ ...ROWS[1], ...open })).toBe('next-up')
  })

  it('highlights only the current step when no section is open', () => {
    expect(activeRowIds(ROWS, { activeSectionCode: null, currentStepId: '1.2' })).toEqual(['1.2'])
    expect(activeRowIds(ROWS, { currentStepId: 'literature' })).toEqual(['literature'])
  })

  it('never highlights two rows, whatever is open', () => {
    for (const row of ROWS) {
      for (const section of [null, '0.0', '1.0', '1.2']) {
        expect(activeRowIds(ROWS, { activeSectionCode: section, currentStepId: row.stepId }).length).toBe(1)
      }
    }
  })

  it('only tags an unfinished setup step as Next up', () => {
    const open = { activeSectionCode: '1.0', currentStepId: 'research-topic' }
    expect(railRowKind({ ...ROWS[0], ...open })).toBe('none')          // confirmed
    expect(railRowKind({ ...ROWS[4], ...{ activeSectionCode: '1.0', currentStepId: '1.2' } })).toBe('none') // a chapter
  })

  it('reads the open view from the section first', () => {
    expect(openViewId({ activeSectionCode: '2.0', currentStepId: '1.0' })).toBe('2.0')
    expect(openViewId({ activeSectionCode: null, currentStepId: '1.0' })).toBe('1.0')
  })
})
