import { describe, expect, it } from 'vitest'
import { parseReferenceLines, summariseParsed } from './parseReferenceLines'

describe('parseReferenceLines', () => {
  it('recognises DOIs, URLs and reference strings', () => {
    const r = parseReferenceLines([
      '10.1016/j.example.2023.001',
      'https://doi.org/10.1000/xyz123',
      'doi: 10.1000/abc',
      'https://pubmed.ncbi.nlm.nih.gov/12345/',
      'Smith, J. (2023). Title of the paper. Journal, 12(3), 45-67.',
    ].join('\n'))
    expect(r.recognised.map(x => x.kind)).toEqual(['doi', 'doi', 'doi', 'url', 'reference'])
    expect(r.unrecognised).toEqual([])
  })

  it('classifies a doi.org link as a DOI, not a URL', () => {
    expect(parseReferenceLines('https://doi.org/10.1000/xyz').recognised[0].kind).toBe('doi')
  })

  it('lists unrecognised lines with 1-based line numbers, counting blank lines', () => {
    const r = parseReferenceLines('10.1000/ok1\n\nsome random words\nhttps://example.org/a')
    expect(r.recognised.map(x => x.index)).toEqual([1, 4])
    expect(r.unrecognised).toEqual([{ line: 'some random words', index: 3 }])
  })

  it('handles CRLF and strips list markers', () => {
    const r = parseReferenceLines('1. 10.1000/ok1\r\n- https://example.org/a')
    expect(r.recognised.map(x => x.line)).toEqual(['10.1000/ok1', 'https://example.org/a'])
  })

  it('returns nothing for empty or whitespace-only input', () => {
    expect(parseReferenceLines('')).toEqual({ recognised: [], unrecognised: [] })
    expect(parseReferenceLines('  \n \n')).toEqual({ recognised: [], unrecognised: [] })
  })

  it('does not treat a short year-bearing fragment as a reference', () => {
    expect(parseReferenceLines('Smith 2023').unrecognised).toHaveLength(1)
  })
})

describe('summariseParsed', () => {
  it('summarises recognised and unrecognised counts', () => {
    const p = parseReferenceLines('10.1000/a1\n10.1000/b2\nhttps://example.org/x\nnonsense')
    expect(summariseParsed(p)).toBe('3 recognised (2 DOIs, 1 URL), 1 line not recognised')
  })
  it('is empty when nothing was pasted', () => {
    expect(summariseParsed(parseReferenceLines(''))).toBe('')
  })
  it('handles only-unrecognised input', () => {
    expect(summariseParsed(parseReferenceLines('abc\ndef'))).toBe('2 lines not recognised')
  })
})
