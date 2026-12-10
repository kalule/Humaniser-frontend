import { createCiteRenderer } from './citeTokens'
import { describe, expect, it } from 'vitest'
import type { OutlineSection, Section, Theme } from './literatureReview'
import {
  adoptBaselines, costLabel, plainText, serverTracked, creditSummary, displayTitle, footerSummary, plural, quotesFor, sectionSignature, sectionState, staleCodes, staleCost, wordState, wordTotals,
} from './literatureReviewDraft'

const sec = (code: string, over: Partial<Section> = {}): Section => ({
  code, title: `Section ${code}`, kind: 'Theme', sortOrder: 0, status: 'Drafted', failureReason: null, text: 'Some text', wordCount: 150, targetWords: 150,
  citedSourceIds: [], unknownCitations: [], draftedAt: null, editedAt: null, ...over,
})
const out = (code: string, over: Partial<OutlineSection> = {}): OutlineSection => ({ code, title: `Section ${code}`, kind: 'Theme', purpose: null, themeIds: [], targetWords: 150, ...over })

describe('creditSummary', () => {
  const fourteen = [
    ...Array.from({ length: 12 }, (_, i) => sec(`t${i}`)),
    sec('m', { kind: 'Methods', title: 'Search and selection' }),
    sec('e', { kind: 'Evidence', title: 'Characteristics and quality of the sources' }),
  ]
  it('charges only the model-written sections and names the generated ones', () => {
    const s = creditSummary(fourteen, 4, false)
    expect(s.credits).toBe(48)
    expect(s.text).toContain('12 sections written from your evidence (48 credits).')
    expect(s.text).toContain('2 sections were generated from your search and source records and were not charged: Search and selection; Characteristics and quality of the sources.')
  })
  it('says "Included in your plan" instead of credit figures on Unlimited', () => {
    const s = creditSummary(fourteen, 4, true)
    expect(s.text).toContain('included in your plan')
    expect(s.text).not.toMatch(/\d+ credits/)
    expect(costLabel(4, true)).toBe('Included in your plan')
    expect(costLabel(4, false)).toBe('4 credits')
  })
  it('names a section with no evidence as not written and not charged, and pluralises', () => {
    const s = creditSummary([sec('a'), sec('b', { status: 'Failed', text: '', wordCount: 0, failureReason: 'There is no verified evidence' })], 4, false)
    expect(s.text).toContain('1 section written from your evidence (4 credits).')
    expect(s.text).toContain('1 section could not be written and was not charged: Section b.')
    expect(plural(1, 'section')).toBe('section'); expect(plural(2, 'section')).toBe('sections')
  })
})

describe('word counts', () => {
  const w = (wordCount: number, over: Partial<Section> = {}) => wordState({ wordCount, targetWords: 100, kind: 'Theme', status: 'Drafted', ...over })
  it('flags more than 25% over or under, and nothing inside the range', () => {
    expect(w(125)).toBe('within'); expect(w(126)).toBe('over'); expect(w(75)).toBe('within'); expect(w(74)).toBe('under'); expect(w(469)).toBe('over')
  })
  it('never flags the generated sections, an accepted length or an unwritten section', () => {
    expect(w(469, { kind: 'Methods' })).toBe('within')
    expect(wordState({ wordCount: 469, targetWords: 100, kind: 'Theme', status: 'Drafted' }, true)).toBe('within')
    expect(w(0, { status: 'NotDrafted' })).toBe('none')
  })
  it('adds up the running total', () => {
    expect(wordTotals([sec('a', { wordCount: 173 }), sec('b', { wordCount: 469, targetWords: 100 })])).toEqual({ words: 642, target: 250 })
  })
})

describe('staleness', () => {
  it('flags a written section whose outline entry changed since it was written, and only that one', () => {
    const before = [out('a'), out('b')]
    const sections = [sec('a'), sec('b')]
    const base = adoptBaselines(before, sections, {})
    expect(staleCodes(before, sections, base).size).toBe(0)
    expect([...staleCodes([out('a', { title: 'Renamed' }), out('b')], sections, base)]).toEqual(['a'])
    expect([...staleCodes([out('a', { targetWords: 300 }), out('b')], sections, base)]).toEqual(['a'])
    expect(sectionSignature(out('a', { themeIds: ['x', 'y'] }))).toBe(sectionSignature(out('a', { themeIds: ['y', 'x'] })))
  })
  it('prices only charged sections, names edited stale ones, and never flags unwritten sections', () => {
    const sections = [sec('a'), sec('m', { kind: 'Methods' }), sec('e', { status: 'Edited' }), sec('n', { status: 'NotDrafted', text: '' })]
    const cost = staleCost(sections, new Set(['a', 'm', 'e']), 4)
    expect(cost.count).toBe(3); expect(cost.credits).toBe(8); expect(cost.edited.map(s => s.code)).toEqual(['e'])
    const base = adoptBaselines([out('n')], [sections[3]], {})
    expect(staleCodes([out('n', { title: 'x' })], [sections[3]], base).size).toBe(0)
  })
})

describe('navigator state and footer', () => {
  it('reports one state per section, with stale ahead of reviewed ahead of drafted', () => {
    expect(sectionState(sec('a'), {})).toBe('drafted')
    expect(sectionState(sec('a', { status: 'Edited' }), {})).toBe('edited')
    expect(sectionState(sec('a'), { reviewed: true })).toBe('reviewed')
    expect(sectionState(sec('a'), { reviewed: true, stale: true })).toBe('stale')
    expect(sectionState(sec('a', { status: 'Failed', failureReason: 'no evidence' }), {})).toBe('noEvidence')
    expect(sectionState(sec('a', { status: 'NotDrafted' }), {})).toBe('notDrafted')
  })
  it('summarises reviewed and stale counts', () => {
    const s = [sec('a'), sec('b'), sec('c')]
    expect(footerSummary(s, new Set(['a']), new Set(['b']))).toBe('1 of 3 sections reviewed · 1 stale')
    expect(footerSummary(s, new Set(), new Set())).toBe('0 of 3 sections reviewed')
  })
})

describe('display text and quotes', () => {
  it('fixes the casing of display titles only', () => {
    expect(displayTitle('leadership styles in south africa public sector')).toBe('Leadership styles in South Africa public sector')
    expect(displayTitle('Already Fine in South Africa')).toBe('Already Fine in South Africa')
  })
  it('takes checked quotes for a source from the section’s own themes', () => {
    const t = (id: string, source: string, verified: boolean) => ({ id, points: [{ verified, evidence: [{ source, field: 'findings', quote: `q-${id}` }] }] }) as unknown as Theme
    const themes = [t('t1', 's1', true), t('t2', 's1', true), t('t3', 's1', false)]
    expect(quotesFor(themes, ['t1', 't3'], 's1').map(e => e.quote)).toEqual(['q-t1'])
    expect(quotesFor(themes, ['t1'], 's2')).toEqual([])
  })
})

describe('server-kept section history helpers', () => {
  it('reads the server fields only when every section carries them', () => {
    expect(serverTracked([sec('a', { stale: false })])).toBe(true)
    expect(serverTracked([sec('a', { stale: false }), sec('b')])).toBe(false)
    expect(serverTracked([])).toBe(false)
  })
  it('writes citation tokens out in the review\'s style for reading a version: one bracket, narrative unbracketed', () => {
    const pool = [{ id: 'a', title: 'A', authors: 'Margot van der Doef', year: 2020 }, { id: 'b', title: 'B', authors: 'Haji Mohamud RY', year: 2021 }]
    const text = 'A {{cite:a}}{{cite:b}} and {{cite:n:b}} said so {{cite:unknown:S9}}.'
    expect(plainText(text, createCiteRenderer([text], pool, 'harvard')))
      .toBe('A (van der Doef, 2020; Haji Mohamud, 2021) and Haji Mohamud (2021) said so [source not in this review: S9].')
  }, 30000)
})
