import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearEnrichmentCache, normalisePaper, type Paper } from './canonicalPaper'
import { enrichPapers, formatReferenceList, papersToBibTex, papersToRis } from './bulk'

const paper = (family: string, title: string, doi?: string): Paper => normalisePaper({
  title, authors: [{ family, given: 'Jo' }], year: 2020, type: 'journal-article', containerTitle: 'Journal of Tests', volume: '3', issue: '1', doi,
})
const papers = [paper('Zulu', 'Last in the alphabet'), paper('Adams', 'First in the alphabet'), paper('Moyo', 'Middle of the list')]

describe('formatReferenceList', { timeout: 60000 }, () => {
  it('lists author-date styles alphabetically, in both text and HTML', () => {
    const list = formatReferenceList(papers, 'harvard')
    expect(list.entries.map(e => e.text.split(',')[0])).toEqual(['Adams', 'Moyo', 'Zulu'])
    expect(list.text.split('\n\n')).toHaveLength(3)
    expect(list.html).toContain('<p>')
    expect(list.html).toContain('<i>Journal of Tests</i>')
  })
  it('numbers a numeric style 1..n in the order given', () => {
    const list = formatReferenceList(papers, 'vancouver')
    expect(list.entries.map(e => e.text.slice(0, 2))).toEqual(['1.', '2.', '3.'])
    expect(list.entries[0].text).toContain('Zulu')
  })
  it('is empty for no papers', () => {
    expect(formatReferenceList([], 'apa7')).toEqual({ entries: [], text: '', html: '' })
  })
})

describe('exports', () => {
  it('writes BibTeX and RIS from the canonical paper, with volume and issue', () => {
    expect(papersToBibTex([papers[1]])).toMatch(/volume\s*=\s*\{3\}/)
    expect(papersToRis([papers[1]])).toContain('VL  - 3')
  })
})

describe('enrichPapers', () => {
  beforeEach(clearEnrichmentCache)
  it('keeps order, reports progress and never runs more than the limit at once', async () => {
    let running = 0; let peak = 0
    const resolveDoi = vi.fn(async (doi: string) => { running++; peak = Math.max(peak, running); await new Promise(r => setTimeout(r, 5)); running--; return { title: 'T', pages: `${doi.slice(-2)}-99`, containerTitle: 'J' } })
    const input = ['10.1234/aa', '10.1234/bb', '10.1234/cc', '10.1234/dd', '10.1234/ee'].map(doi => ({ paper: paper('X', 'T', doi) }))
    const progress: number[] = []
    const out = await enrichPapers(input, { resolveDoi }, done => progress.push(done), 2)
    expect(out.map(p => p.pages)).toEqual(['aa-99', 'bb-99', 'cc-99', 'dd-99', 'ee-99'])
    expect(peak).toBeLessThanOrEqual(2)
    expect(progress.at(-1)).toBe(5)
  })
})
