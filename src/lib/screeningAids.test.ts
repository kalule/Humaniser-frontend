import { describe, expect, it } from 'vitest'
import {
  aiScreeningEstimate, decisionAnnouncement, highlightSegments, progressText, termsFromItems,
} from './screeningAids'

const marks = (text: string, inc: string[], exc: string[]) =>
  highlightSegments(text, inc, exc).filter(s => s.kind !== 'plain').map(s => `${s.kind}:${s.text}`)

describe('termsFromItems', () => {
  it('takes the phrase, bracketed examples and significant words, and skips common words', () => {
    const t = termsFromItems(['Student engagement (e.g., participation, interaction)'])
    expect(t).toEqual(expect.arrayContaining(['student engagement', 'participation', 'interaction', 'engagement']))
    expect(t).not.toContain('e.g.')
    expect(termsFromItems(['studies using apps'])).not.toContain('studies')
  })
  it('ignores items too short to mark and tolerates empty lists', () => {
    expect(termsFromItems(['ab', ''])).toEqual([])
    expect(termsFromItems([])).toEqual([])
  })
})

describe('highlightSegments', () => {
  it('marks whole words only, case-insensitively', () => {
    expect(marks('Undergraduate students used tablets. Postgraduates did not.', ['undergraduate'], [])).toEqual(['include:Undergraduate'])
    expect(marks('A nonstudent sample', ['student'], [])).toEqual([])
  })
  it('matches truncation and multi-word phrases', () => {
    expect(marks('Learners used mobile learning apps and mobile applications.', ['mobile learning', 'app*'], []))
      // "mobile" is also a significant word of the phrase, so it is marked on its own in "mobile applications".
      .toEqual(['include:mobile learning', 'include:apps', 'include:mobile', 'include:applications'])
  })
  it('marks exclusions, and lets the longer match or the exclusion win an overlap', () => {
    expect(marks('Secondary school pupils were surveyed', [], ['secondary school pupils'])).toEqual(['exclude:Secondary school pupils'])
    expect(marks('school pupils', ['pupils'], ['pupils'])).toEqual(['exclude:pupils'])
  })
  it('treats regex characters in a term literally and reassembles the text exactly', () => {
    const text = 'Cost (USD) rose; C++ and a.b were used.'
    const segs = highlightSegments(text, ['(USD)', 'c++', 'a.b'], [])
    expect(segs.map(s => s.text).join('')).toBe(text)
    expect(highlightSegments('', ['x'], [])).toEqual([])
    expect(highlightSegments('nothing here', [], [])).toEqual([{ text: 'nothing here', kind: 'plain' }])
  })
})

describe('aiScreeningEstimate', () => {
  it('charges one credit per 10 records with an 8-credit minimum, as the server does', () => {
    expect(aiScreeningEstimate('AiAssisted', 0, null).credits).toBe(8)
    expect(aiScreeningEstimate('AiAssisted', 80, null).credits).toBe(8)
    expect(aiScreeningEstimate('AiAssisted', 81, null).credits).toBe(9)
    expect(aiScreeningEstimate('AiAssisted', 2000, null)).toEqual({ records: 2000, credits: 200, shortfall: null })
  })
  it('limits reviewer-led runs to the next 100 records and reports a shortfall', () => {
    expect(aiScreeningEstimate('ReviewerLedger', 2000, 5)).toEqual({ records: 100, credits: 10, shortfall: 5 })
    expect(aiScreeningEstimate('ReviewerLedger', 30, 50)).toEqual({ records: 30, credits: 8, shortfall: 0 })
  })
})

describe('progress wording', () => {
  const p = { screened: 38, unresolved: 2, conflicts: 1, uniqueRecords: 120 }
  it('counts every decided record', () => {
    expect(progressText(p)).toBe('41 of 120 decided')
    expect(decisionAnnouncement('Exclude', p)).toBe('Excluded. 41 of 120 decided.')
    expect(decisionAnnouncement('Uncertain', p)).toBe('Marked uncertain. 41 of 120 decided.')
  })
})
