import { describe, expect, it } from 'vitest'
import { detectInput, normaliseDoi, splitBulk } from './citationInput'

describe('smart citation input', () => {
  it.each([
    ['10.1016/j.example.2023.001', '10.1016/j.example.2023.001'],
    ['doi:10.1016/j.example.2023.001', '10.1016/j.example.2023.001'],
    ['DOI: 10.1016/j.example.2023.001', '10.1016/j.example.2023.001'],
    ['https://doi.org/10.1016/j.example.2023.001', '10.1016/j.example.2023.001'],
    ['https://dx.doi.org/10.1016/j.example.2023.001.', '10.1016/j.example.2023.001'],
  ])('detects %s as a DOI', (input, doi) => {
    expect(detectInput(input)).toEqual({ type: 'doi', value: doi, label: 'DOI detected' })
  })

  it('routes article URLs to the URL resolver', () => {
    expect(detectInput('https://www.nature.com/articles/s41586-020-2649-2')).toMatchObject({ type: 'url' })
  })

  it('treats reference strings, even ones containing a DOI, as text', () => {
    const ref = 'Smith, J. A. (2023). Title of article. Journal, 12(3), 45–67. https://doi.org/10.1016/j.x.2023.1'
    expect(detectInput(ref)).toMatchObject({ type: 'text', value: ref })
    expect(detectInput('Smith 2023 plain text')).toMatchObject({ type: 'text' })
  })

  it('returns null for empty input and normaliseDoi for non-DOIs', () => {
    expect(detectInput('   ')).toBeNull()
    expect(normaliseDoi('hello')).toBeNull()
  })

  it('splits bulk input by line or by paragraph', () => {
    expect(splitBulk('10.1/aaaa\n\n10.2/bbbb\n')).toEqual(['10.1/aaaa', '10.2/bbbb'])
    expect(splitBulk('A one\ncontinued\n\nB two\ncontinued')).toEqual(['A one continued', 'B two continued'])
    expect(splitBulk('')).toEqual([])
  })
})
