import { describe, expect, it } from 'vitest'
import { autoTitle, isAutoTitle, sameReviewType, validateTargetWords, validateYears } from './literatureReviewScope'

describe('autoTitle / isAutoTitle', () => {
  it('uses the question, trimmed, and cuts long ones at a word', () => {
    expect(autoTitle('  How does  sleep affect memory? ')).toBe('How does sleep affect memory?')
    const long = 'word '.repeat(80)
    const t = autoTitle(long)
    expect(t.length).toBeLessThanOrEqual(200)
    expect(t.endsWith('word')).toBe(true)
  })
  it('recognises a generated title but not an edited one', () => {
    expect(isAutoTitle('', 'Q?')).toBe(true)
    expect(isAutoTitle('Q?', 'Q?')).toBe(true)
    expect(isAutoTitle(autoTitle('word '.repeat(80)), 'word '.repeat(80))).toBe(true)
    expect(isAutoTitle('My own title', 'Q?')).toBe(false)
  })
})

describe('validateYears', () => {
  it('accepts empty and valid years', () => {
    expect(validateYears('', '', 2026)).toEqual({})
    expect(validateYears('2015', '', 2026)).toEqual({})
    expect(validateYears('2015', '2015', 2026)).toEqual({})
  })
  it('rejects bad format, out of range, and from after to', () => {
    expect(validateYears('15', '', 2026).from).toMatch(/four-digit/)
    expect(validateYears('1800', '', 2026).from).toMatch(/between 1900 and 2027/)
    expect(validateYears('', '2030', 2026).to).toMatch(/between 1900 and 2027/)
    expect(validateYears('2020', '2015', 2026).to).toMatch(/same as or after/)
  })
})

describe('validateTargetWords', () => {
  it('checks the server range', () => {
    expect(validateTargetWords('3000', 500, 12000)).toBeNull()
    expect(validateTargetWords('100', 500, 12000)).toMatch(/between 500 and 12,000/)
    expect(validateTargetWords('', 500, 12000)).not.toBeNull()
    expect(validateTargetWords('2500.5', 500, 12000)).not.toBeNull()
  })
})

describe('sameReviewType', () => {
  it('treats Narrative and Thematic as one', () => {
    expect(sameReviewType('Narrative', 'Thematic')).toBe(true)
    expect(sameReviewType('Scoping', 'Thematic')).toBe(false)
    expect(sameReviewType('Scoping', null)).toBe(false)
  })
})
