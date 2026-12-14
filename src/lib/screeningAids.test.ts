import { describe, expect, it } from 'vitest'
import {
  aiScreeningEstimate, decisionAnnouncement, excludeTermsFromItems, highlightSegments, progressText, screeningTerms, termsFromItems,
} from './screeningAids'
import { SPACED_REPETITION_CRITERIA, SPACED_REPETITION_QUESTION } from './screeningTerms.fixture'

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
      .toEqual(['include:mobile learning', 'include:apps', 'include:applications'])
  })
  it('marks exclusions, and lets the longer match or the Include term win an overlap (#118.5)', () => {
    expect(marks('Secondary school pupils were surveyed', [], ['secondary school pupils'])).toEqual(['exclude:Secondary school pupils'])
    expect(marks('school pupils', ['pupils'], ['pupils'])).toEqual(['include:pupils'])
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
  // The test review's own counts: 8 Include, 24 Exclude, 8 Uncertain of 174 (#118.6b).
  const p = { screened: 32, unresolved: 8, unscreened: 134, uniqueRecords: 174 }
  it('counts Include and Exclude as decided, and each record once', () => {
    expect(progressText(p)).toBe('32 of 174 decided · 8 uncertain · 134 not screened')
    expect(decisionAnnouncement('Exclude', p)).toBe('Excluded. 32 of 174 decided · 8 uncertain · 134 not screened.')
    expect(progressText({ ...p, unresolved: 0, unscreened: 142 })).toBe('32 of 174 decided · 142 not screened')
  })
})

describe('Exclude terms (#118.5)', () => {
  const { include, exclude } = screeningTerms(SPACED_REPETITION_CRITERIA, SPACED_REPETITION_QUESTION)

  it('never marks the review topic as a reason to exclude', () => {
    for (const word of ['students', 'spacing', 'spaced', 'massed', 'practice', 'memory', 'learning', 'retrieval', 'massed practice', 'test performance'])
      expect(exclude).not.toContain(word)
  })
  it('keeps the meaningful exclusion phrases and listed alternatives', () => {
    expect(exclude).toEqual(expect.arrayContaining([
      'narrative reviews', 'opinion pieces', 'commentaries', 'editorials', 'case reports', 'conference abstracts',
      'school-age pupils', 'adult learners', 'patients', 'employees', 'single-session', 're-reading', 'self-reported confidence',
    ]))
  })
  it('drops what a negation describes as absent, and asides in brackets', () => {
    expect(excludeTermsFromItems(['Repetition with no temporal spacing manipulation'])).toEqual([])
    expect(excludeTermsFromItems(['No comparison condition at all'])).toEqual([])
    expect(excludeTermsFromItems(['Conference abstracts without extractable outcome data (if the protocol excludes them)'])).toEqual(['conference abstracts'])
  })
  it('marks a real abstract of an eligible study with no Exclude terms', () => {
    const abstract = 'University students practised with spaced retrieval or massed study; spacing improved final exam scores and memory retention.'
    expect(marks(abstract, include, exclude).filter(m => m.startsWith('exclude:'))).toEqual([])
    expect(marks('A narrative review of case reports on spacing.', include, exclude))
      .toEqual(expect.arrayContaining(['exclude:narrative review', 'exclude:case reports']))
  })
})
