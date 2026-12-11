import { describe, expect, it } from 'vitest'
import { citationStyleOf, createCiteRenderer, parseCiteClusters, type CiteSegment } from './citeTokens'
import { citationTokens } from './csl/tokens'

const A = '11111111-1111-1111-1111-111111111111'
const B = '22222222-2222-2222-2222-222222222222'
const C = '33333333-3333-3333-3333-333333333333'
const D = '44444444-4444-4444-4444-444444444444'
const sources = [
  { id: A, title: 'Burnout among nurses', authors: 'Margot van der Doef, Femke Bannink Mbazzi, Chris Verhoeven', year: 2021, journal: 'J Nurs' },
  { id: B, title: 'Stress in hospitals', authors: 'Haji Mohamud RY, Mohamed NA', year: 2019, journal: 'BMC' },
  { id: C, title: 'Workload', authors: 'Smith, J.', year: 2020 },
  { id: D, title: 'Workload again', authors: 'Smith, J.', year: 2022 },
]
const cites = (segments: CiteSegment[]) => segments.filter((s): s is Extract<CiteSegment, { kind: 'cite' }> => s.kind === 'cite')

describe('parseCiteClusters', () => {
  it.each([
    ['nothing', `{{cite:${A}}}{{cite:${B}}}`],
    ['white space', `{{cite:${A}}} {{cite:${B}}}`],
    ['a semicolon', `{{cite:${A}}}; {{cite:${B}}}`],
    ['a comma', `{{cite:${A}}}, {{cite:${B}}}`],
    ['"and"', `{{cite:${A}}} and {{cite:${B}}}`],
  ])('groups parenthetical tokens separated by %s', (_name, text) => {
    expect(parseCiteClusters(`Nurses report it ${text}.`).map(c => c.ids)).toEqual([[A, B]])
  })

  it('never groups a narrative token and keeps tokens apart when words sit between them', () => {
    expect(parseCiteClusters(`{{cite:n:${A}}} {{cite:${B}}}`).map(c => c.ids)).toEqual([[A], [B]])
    expect(parseCiteClusters(`{{cite:${A}}}{{cite:n:${B}}}`).map(c => c.ids)).toEqual([[A], [B]])
    expect(parseCiteClusters(`{{cite:n:${A}}} and {{cite:n:${B}}}`).map(c => c.ids)).toEqual([[A], [B]])
    expect(parseCiteClusters(`stress {{cite:${A}}} and burnout {{cite:${B}}}`).map(c => c.ids)).toEqual([[A], [B]])
    expect(parseCiteClusters(`end {{cite:${A}}}\n\n{{cite:${B}}} start`).map(c => c.ids)).toEqual([[A], [B]])
  })
})

describe('citationStyleOf', () => {
  it('maps stored style names to the bundled CSL styles', () => {
    expect(['harvard', 'APA', 'apa7', 'IEEE', 'Vancouver', 'chicago', 'mla', 'unknown'].map(citationStyleOf))
      .toEqual(['harvard', 'apa7', 'apa7', 'ieee', 'vancouver', 'chicago', 'mla', 'harvard'])
  })
})

describe('createCiteRenderer', () => {
  const text = `Burnout is common {{cite:${A}}}{{cite:${B}}}. {{cite:n:${B}}} found the same.`

  it('Harvard: one bracket, ordered by the style (year first in Cite Them Right), particles kept, narrative unbracketed', () => {
    const r = createCiteRenderer([text], sources, 'harvard')
    expect(r.plain(text)).toBe('Burnout is common (Haji Mohamud and Mohamed, 2019; van der Doef, Mbazzi and Verhoeven, 2021). Haji Mohamud and Mohamed (2019) found the same.')
  }, 30000)

  it('APA 7: ampersand, et al. for three authors, alphabetical inside the bracket', () => {
    const r = createCiteRenderer([text], sources, 'apa7')
    expect(r.plain(text)).toBe('Burnout is common (Haji Mohamud & Mohamed, 2019; van der Doef et al., 2021). Haji Mohamud & Mohamed (2019) found the same.')
  }, 30000)

  it('Chicago author-date: no comma before the year', () => {
    const r = createCiteRenderer([text], sources, 'chicago')
    expect(r.plain(`x {{cite:${B}}}.`)).toBe('x (Haji Mohamud and Mohamed 2019).')
  }, 30000)

  it('gives each source in a bracket its own chip', () => {
    const r = createCiteRenderer([text], sources, 'harvard')
    const [bracket] = cites(r.segments(text))
    expect(bracket.pieces).toEqual([
      { kind: 'text', text: '(' },
      { kind: 'source', sourceId: B, text: 'Haji Mohamud and Mohamed, 2019' },
      { kind: 'text', text: '; ' },
      { kind: 'source', sourceId: A, text: 'van der Doef, Mbazzi and Verhoeven, 2021' },
      { kind: 'text', text: ')' },
    ])
  }, 30000)

  it('keeps a chip for a work whose label the style merges with its author\'s other work', () => {
    const t = `x {{cite:${C}}}; {{cite:${D}}}.`
    const r = createCiteRenderer([t], sources, 'harvard')
    expect(r.plain(t)).toBe('x (Smith, 2020, 2022).')
    expect(cites(r.segments(t))[0].pieces).toEqual([
      { kind: 'text', text: '(' }, { kind: 'source', sourceId: C, text: 'Smith, 2020' }, { kind: 'text', text: ', ' },
      { kind: 'group', sourceIds: [D], text: '2022' }, { kind: 'text', text: ')' },
    ])
  }, 30000)

  it('IEEE numbers by first appearance across the whole document and collapses ranges', () => {
    const sec1 = `First {{cite:${C}}}. Then {{cite:${A}}}.`
    const sec2 = `Later {{cite:${D}}}, {{cite:${B}}}, {{cite:${A}}} and {{cite:${C}}}.`
    const r = createCiteRenderer([sec1, sec2], sources, 'ieee')
    expect(r.plain(sec1)).toBe('First [1]. Then [2].')
    expect(r.plain(sec2)).toBe('Later [1]–[4].')
    const [bracket] = cites(r.segments(sec2))
    expect(bracket.pieces).toEqual([{ kind: 'group', sourceIds: [D, B, A, C], text: '[1]–[4]' }])
  }, 30000)

  it('Vancouver numbers with ranges and keeps a gap as a list', () => {
    const sec1 = `a {{cite:${A}}} b {{cite:${B}}} c {{cite:${C}}} d {{cite:${D}}}.`
    const r = createCiteRenderer([sec1, `e {{cite:${C}}}{{cite:${A}}}{{cite:${B}}}. f {{cite:${A}}}{{cite:${D}}}.`], sources, 'vancouver')
    expect(r.plain(`e {{cite:${C}}}{{cite:${A}}}{{cite:${B}}}. f {{cite:${A}}}{{cite:${D}}}.`)).toBe('e (1–3). f (1,4).')
  }, 30000)

  it('shows a source outside the document beside the bracket instead of dropping the bracket', () => {
    const t = `x {{cite:${A}}}{{cite:not-a-source}}{{cite:unknown:S9}}.`
    const r = createCiteRenderer([t], sources, 'harvard')
    const [bracket] = cites(r.segments(t))
    expect(bracket.sourceIds).toEqual([A])
    expect(bracket.unknownIds).toEqual(['not-a-source', 'S9'])
    expect(r.plain(t)).toBe('x (van der Doef, Mbazzi and Verhoeven, 2021) [source not in this review: not-a-source] [source not in this review: S9].')
  }, 30000)

  it.each(['ieee', 'vancouver'])('%s names the authors before the number in a narrative citation, never "[1] report"', style => {
    const t = `{{cite:n:${A}}} report it, as do {{cite:n:${B}}} and {{cite:n:${C}}}; others agree {{cite:${D}}}.`
    const out = createCiteRenderer([t], sources, style).plain(t)
    const [one, two, three, four] = style === 'ieee' ? ['[1]', '[2]', '[3]', '[4]'] : ['(1)', '(2)', '(3)', '(4)']
    expect(out).toBe(`van der Doef et al. ${one} report it, as do Haji Mohamud and Mohamed ${two} and Smith ${three}; others agree ${four}.`)
  }, 30000)

  it('renders text that was not part of the document (an earlier version) with the same numbering', () => {
    const r = createCiteRenderer([`{{cite:${B}}}`], sources, 'ieee')
    expect(r.plain(`old {{cite:${A}}}{{cite:${B}}}`)).toBe('old [1], [2]')
  }, 30000)
})

describe('editor import tokens (csl/tokens.ts) use the same grouping rule', () => {
  it('groups [S#] tokens separated by nothing, white space, ";", "," or "and"; never a narrative one', () => {
    expect(citationTokens('a [S1][S2]; [S3] and [S4], [S5] b [N:S6] [S7] c [S8] d').map(t => t.sourceIds))
      .toEqual([['S1', 'S2', 'S3', 'S4', 'S5'], ['S6'], ['S7'], ['S8']])
  })
})
