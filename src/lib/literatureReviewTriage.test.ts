import { describe, expect, it } from 'vitest'
import {
  afterDecision, decisionAnnouncement, displayTitle, highlightTerms, includeLabel, isTypingTarget, moveFocus, shortcutFor, SHORTCUTS,
  splitHighlights, studentDecision,
} from './literatureReviewTriage'

describe('studentDecision', () => {
  it('reads only the reviewer\'s own decision', () => {
    expect(studentDecision({ state: 'AwaitingFullText', explanation: 'Included by you; add the full text before relying on it.' })).toBe('fulltext')
    expect(studentDecision({ state: 'Excluded', explanation: 'Wrong population' })).toBe('exclude')
    expect(studentDecision({ state: 'Included', explanation: 'Included by you.' })).toBe('include')
  })
  it('is null when the state comes from the AI or the date range, so the control never claims a choice that was not made', () => {
    expect(studentDecision({ state: 'Included', explanation: 'On the question.' })).toBeNull()
    expect(studentDecision({ state: 'NotRelevant', explanation: 'Off topic.' })).toBeNull()
    expect(studentDecision({ state: 'Suggested', explanation: 'On topic.' })).toBeNull()
    expect(studentDecision({ state: 'PotentiallyRelevant', explanation: '' })).toBeNull()
  })
  it('calls Include "Restore" only on a paper that is set aside', () => {
    expect(includeLabel({ state: 'NotRelevant' })).toBe('Restore')
    expect(includeLabel({ state: 'Excluded' })).toBe('Restore')
    expect(includeLabel({ state: 'Suggested' })).toBe('Include')
  })
})

describe('shortcutFor', () => {
  const press = (key: string, extra: Record<string, unknown> = {}) => shortcutFor({ key, target: { tagName: 'BODY' }, ...extra })
  it('maps the documented keys, in either case', () => {
    expect(['i', 'f', 'e', 'u', 'j', 'k', 'a', ' '].map(k => press(k))).toEqual(['include', 'fulltext', 'exclude', 'undo', 'next', 'prev', 'abstract', 'abstract'])
    expect(press('I')).toBe('include')   // caps lock
    expect(press('x')).toBeNull()
    expect(press('Enter')).toBeNull()
  })
  it('lists a hint for every key it handles', () => {
    expect(SHORTCUTS.map(s => s.key)).toEqual(['I', 'F', 'E', 'U', 'J', 'K', 'Space'])
  })
  it('is ignored while typing in a field', () => {
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) expect(shortcutFor({ key: 'i', target: { tagName } })).toBeNull()
    expect(shortcutFor({ key: 'e', target: { tagName: 'DIV', isContentEditable: true } })).toBeNull()
    expect(isTypingTarget({ tagName: 'input' })).toBe(true)
    expect(isTypingTarget({ tagName: 'BUTTON' })).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
  })
  it('leaves the browser and screen reader shortcuts alone, and never repeats a held key', () => {
    expect(press('i', { ctrlKey: true })).toBeNull()
    expect(press('i', { metaKey: true })).toBeNull()
    expect(press('e', { altKey: true })).toBeNull()
    expect(press('j', { shiftKey: true })).toBeNull()
    expect(press('i', { repeat: true })).toBeNull()
  })
  it('uses Space as a shortcut only on the page, not on a button, link, summary or field', () => {
    expect(shortcutFor({ key: ' ', target: { tagName: 'LI' } })).toBe('abstract')
    for (const tagName of ['BUTTON', 'A', 'SUMMARY', 'INPUT']) expect(shortcutFor({ key: ' ', target: { tagName } })).toBeNull()
    expect(shortcutFor({ key: 'a', target: { tagName: 'BUTTON' } })).toBe('abstract')   // A still works on a button
  })
})

describe('focus movement', () => {
  const ids = ['a', 'b', 'c']
  it('moves one step and stops at the ends', () => {
    expect(moveFocus(ids, 'a', 1)).toBe('b')
    expect(moveFocus(ids, 'c', 1)).toBe('c')
    expect(moveFocus(ids, 'a', -1)).toBe('a')
    expect(moveFocus(ids, 'c', -1)).toBe('b')
  })
  it('starts at the first (or last) paper when none is focused or the focused one has left the list', () => {
    expect(moveFocus(ids, null, 1)).toBe('a')
    expect(moveFocus(ids, 'gone', 1)).toBe('a')
    expect(moveFocus(ids, null, -1)).toBe('c')
    expect(moveFocus([], 'a', 1)).toBeNull()
  })
  it('advances to the next paper after a decision, the previous after the last, nothing after the only one', () => {
    expect(afterDecision(ids, 'a')).toBe('b')
    expect(afterDecision(ids, 'b')).toBe('c')
    expect(afterDecision(ids, 'c')).toBe('b')
    expect(afterDecision(['only'], 'only')).toBeNull()
    expect(afterDecision(ids, 'gone')).toBe('a')
  })
})

describe('decisionAnnouncement', () => {
  it('names the paper and where focus went', () => {
    expect(decisionAnnouncement('include', 'Paper 1', 'Paper 2')).toBe('Included Paper 1. Next: Paper 2.')
    expect(decisionAnnouncement('exclude', 'Paper 1', null)).toBe('Excluded Paper 1.')
    expect(decisionAnnouncement('fulltext', 'Paper 1', 'Paper 2')).toBe('Marked as needing full text: Paper 1. Next: Paper 2.')
  })
})

describe('displayTitle', () => {
  it('turns an all-capitals title into title case, keeping small words down and the common acronyms up', () => {
    expect(displayTitle('THE ROLE OF TRANSFORMATIONAL LEADERSHIP IN THE SOUTH AFRICAN PUBLIC SECTOR'))
      .toBe('The Role of Transformational Leadership in the South African Public Sector')
    expect(displayTitle('AI ADOPTION AND ICT IN SA SMES')).toBe('AI Adoption and ICT in SA SMEs')
    expect(displayTitle('A CROSS-SECTIONAL STUDY OF STAFF PERFORMANCE')).toBe('A Cross-Sectional Study of Staff Performance')
  })
  it('leaves any title that has lower-case letters exactly as the author wrote it', () => {
    expect(displayTitle('Systematic Literature: The Role of Transformational Leadership')).toBe('Systematic Literature: The Role of Transformational Leadership')
    expect(displayTitle('iPhone use and sleep')).toBe('iPhone use and sleep')
    expect(displayTitle('mRNA vaccines')).toBe('mRNA vaccines')
  })
  it('leaves short or letterless titles alone', () => {
    expect(displayTitle('AI')).toBe('AI')
    expect(displayTitle('2020')).toBe('2020')
    expect(displayTitle('')).toBe('')
  })
})

describe('search highlighting', () => {
  it('takes the words worth marking, longest first', () => {
    expect(highlightTerms('Leadership, "styles" a  lead')).toEqual(['leadership', 'styles', 'lead'])
    expect(highlightTerms('  ')).toEqual([])
    expect(highlightTerms('x y')).toEqual([])
  })
  it('flags the parts that match, in any case, and keeps the text whole', () => {
    const parts = splitHighlights('Leadership styles and LEADERS', ['leader', 'styles'])
    expect(parts).toEqual([
      { text: 'Leader', hit: true }, { text: 'ship ', hit: false }, { text: 'styles', hit: true }, { text: ' and ', hit: false }, { text: 'LEADER', hit: true }, { text: 'S', hit: false },
    ])
    expect(parts.map(p => p.text).join('')).toBe('Leadership styles and LEADERS')
  })
  it('gives the whole text back when there is nothing to mark, and never treats a term as a pattern', () => {
    expect(splitHighlights('plain text', [])).toEqual([{ text: 'plain text', hit: false }])
    expect(splitHighlights('plain text', ['zzz'])).toEqual([{ text: 'plain text', hit: false }])
    expect(splitHighlights('cost (usd) +5', ['(usd)', '+5'])).toEqual([{ text: 'cost ', hit: false }, { text: '(usd)', hit: true }, { text: ' ', hit: false }, { text: '+5', hit: true }])
    expect(splitHighlights('', ['a'])).toEqual([{ text: '', hit: false }])
  })
})
