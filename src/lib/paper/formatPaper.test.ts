import { describe, expect, it } from 'vitest'
import { FORMAT_STYLES } from '../../types/citation'
import { normalisePaper, type Paper } from './canonicalPaper'
import { formatInText, formatReference, getCompleteness, missingLabel } from './formatPaper'
import { displayTitle } from './titleCase'


const article: Paper = normalisePaper({
  title: 'FORMAL–INFORMAL ECONOMY LINKAGES AND UNEMPLOYMENT IN SOUTH AFRICA',
  authors: [{ family: 'Davies', given: 'Rob' }, { family: 'Thurlow', given: 'James' }],
  year: 2010, type: 'journal-article', containerTitle: 'South African Journal of Economics', volume: '78', issue: '4', pages: '551-569',
  doi: '10.1111/j.1813-6982.2010.01250.x',
})

describe('title normalisation', () => {
  it('puts an ALL-CAPS title into sentence case and keeps proper nouns and acronyms', () => {
    expect(displayTitle('FORMAL–INFORMAL ECONOMY LINKAGES AND UNEMPLOYMENT IN SOUTH AFRICA'))
      .toBe('Formal–informal economy linkages and unemployment in South Africa')
    expect(displayTitle('THE EFFECT OF HIV ON ARDL MODELS OF GDP: EVIDENCE FROM SA'))
      .toBe('The effect of HIV on ARDL models of GDP: Evidence from SA')
  })
  it('leaves a title that is not entirely upper-case exactly as written', () => {
    expect(displayTitle('The Effect of Unemployment on Growth in South Africa')).toBe('The Effect of Unemployment on Growth in South Africa')
    expect(displayTitle('mRNA vaccines')).toBe('mRNA vaccines')
  })
  it('never changes the stored title', () => {
    formatReference(article, 'apa7')
    expect(article.title).toBe('FORMAL–INFORMAL ECONOMY LINKAGES AND UNEMPLOYMENT IN SOUTH AFRICA')
  })
})

describe('formatReference', { timeout: 60000 }, () => {
  it.each(FORMAT_STYLES)('prints the volume, issue and a sentence-case title in %s', style => {
    const ref = formatReference(article, style)!
    expect(ref.text).not.toContain('FORMAL')
    expect(ref.text).toMatch(/Formal.informal economy linkages/i)
    expect(ref.text).toContain('78')
    expect(ref.text).toContain('10.1111/j.1813-6982.2010.01250.x')
  })
  it('italicises the journal in HTML and links the DOI', () => {
    const { html, text } = formatReference(article, 'apa7')!
    expect(html).toContain('<i>South African Journal of Economics</i>')
    expect(html).toContain('<a href="https://doi.org/10.1111/j.1813-6982.2010.01250.x">')
    expect(text).not.toContain('<')
  })
  it('does not use "Available at:" for a journal article with a DOI, but keeps it for a web page', () => {
    expect(formatReference(article, 'harvard')!.text).not.toContain('Available at')
    const web = normalisePaper({ title: 'A page', authors: [{ family: 'Smith', given: 'Jo' }], year: 2020, type: 'webpage', url: 'https://example.org/a' })
    expect(formatReference(web, 'harvard')!.text).toContain('Available at')
  })
  it('never renders a journal article as a preprint, and does render a preprint as one', () => {
    expect(formatReference(article, 'harvard')!.text).not.toMatch(/preprint/i)
    const preprint: Paper = { ...article, type: 'preprint', containerTitle: 'SSRN' }
    expect(formatReference(preprint, 'harvard')!.text).toMatch(/preprint/i)
  })
  it('gives parenthetical and narrative in-text forms, and no narrative form for numeric styles', () => {
    expect(formatInText(article, 'harvard', 'parenthetical')).toBe('(Davies and Thurlow, 2010)')
    expect(formatInText(article, 'harvard', 'narrative')).toBe('Davies and Thurlow (2010)')
    expect(formatInText(article, 'ieee', 'narrative')).toBeNull()
  })
})

describe('formatReference edge cases (carried over from the old Web Library preview)', { timeout: 60000 }, () => {
  it('keeps a corporate author and invents no missing author or year', () => {
    const corporate = normalisePaper({ title: 'Education policy', authors: [{ family: '', literal: 'United Nations' }], year: 2024, type: 'report' })
    expect(formatInText(corporate, 'apa7')).toBe('(United Nations, 2024)')
    const anonymous = normalisePaper({ title: 'Education policy', authors: [], type: 'report' })
    expect(formatInText(anonymous, 'apa7')).toContain('n.d.')
    expect(formatReference(anonymous, 'apa7')!.text).not.toContain('Unknown author')
  })
  it('returns nothing for a paper with no title', () => {
    expect(formatReference(normalisePaper({ title: ' ', authors: [] }), 'apa7')).toBeNull()
  })
  it('uses the surname-first form when names are given that way', () => {
    const p = normalisePaper({ title: 'T', authors: [{ family: 'Smith', given: 'Jane' }, { family: 'Jones', given: 'Kim' }], year: 2023, type: 'journal-article', containerTitle: 'J' })
    expect(formatInText(p, 'apa7')).toBe('(Smith & Jones, 2023)')
  })
})

describe('getCompleteness', () => {
  it('asks a journal article for volume, issue and pages and requires authors, year, title and journal', () => {
    const thin: Paper = { ...article, volume: undefined, issue: undefined, pages: undefined }
    const c = getCompleteness(thin)
    expect(c.missingRecommended).toEqual(['volume', 'issue', 'pages'])
    expect(c.missingRequired).toEqual([])
    expect(missingLabel(c)).toBe('volume, issue, pages')
    expect(getCompleteness(article).complete).toBe(true)
    expect(getCompleteness({ ...article, containerTitle: undefined, authors: [] }).missingRequired).toEqual(['authors', 'containerTitle'])
  })
  it('asks different things of other types', () => {
    expect(getCompleteness({ title: 'A book', authors: [{ family: 'Ng' }], year: 2020, type: 'book' }).missingRecommended).toEqual(['publisher'])
  })
})
