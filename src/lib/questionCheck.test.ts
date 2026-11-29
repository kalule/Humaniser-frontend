import { describe, expect, it } from 'vitest'
import { checkQuestion, sameList, sameText } from './questionCheck'

const ok = (q: string) => Object.fromEntries(checkQuestion(q).map(c => [c.key, c.ok]))

describe('checkQuestion', () => {
  it('ticks who, what and where for a complete question', () => {
    expect(ok('What is the effect of leadership styles on employee productivity in South African public sector institutions?')).toEqual({ who: true, what: true, where: true })
  })
  it('crosses who and where when only a topic is named', () => {
    const r = ok('What is the effect of sleep on grades?')
    expect(r.who).toBe(false); expect(r.where).toBe(false); expect(r.what).toBe(true)
  })
  it('does not read "in relation to" as a place', () => {
    expect(ok('How do students feel in relation to exams?').where).toBe(false)
  })
  it('crosses everything for an empty question', () => {
    expect(Object.values(ok('  '))).toEqual([false, false, false])
  })
  it('gives every item a hint', () => {
    expect(checkQuestion('x').every(c => c.hint.length > 10)).toBe(true)
  })
})

describe('sameText / sameList', () => {
  it('ignores case, spacing and end punctuation', () => {
    expect(sameText('Scope  here.', 'scope here')).toBe(true)
    expect(sameText('a', 'b')).toBe(false)
    expect(sameText(null, '')).toBe(true)
  })
  it('compares lists item by item, ignoring blanks', () => {
    expect(sameList(['A.', ''], ['a'])).toBe(true)
    expect(sameList(['a', 'b'], ['b', 'a'])).toBe(false)
  })
})
