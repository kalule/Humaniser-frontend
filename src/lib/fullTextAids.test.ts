import { describe, expect, it } from 'vitest'
import {
  basisLabel, basisNote, exclusionReasonRows, findInText, findSegments, groupReports, includeLabel, reportsAndStudies,
} from './fullTextAids'

describe('basis wording', () => {
  it('says what a decision rests on', () => {
    expect(basisLabel('FullText', 'Uploaded PDF')).toBe('Full text')
    expect(basisLabel('FullText', 'Unpaywall (europepmc.org)')).toBe('Full text (open-access copy)')
    expect(basisLabel('AbstractOnly')).toBe('Abstract only')
    expect(basisLabel('None')).toBe('No full text yet')
    expect(basisLabel(undefined)).toBe('No full text yet')
    expect(includeLabel('AbstractOnly')).toBe('Include (abstract only)')
    expect(includeLabel('FullText')).toBe('Include study')
    expect(basisNote('AbstractOnly')).toMatch(/reported as assessed on the abstract/)
    expect(basisNote('None')).toMatch(/Upload the PDF/)
  })
})

describe('findInText', () => {
  it('finds literal matches case-insensitively, in order', () => {
    const r = findInText('Tablets, tablets and TABLETS.', 'tablets')
    expect(r.matches.map(m => m.start)).toEqual([0, 9, 21])
    expect(r.capped).toBe(false)
  })
  it('treats regex characters literally and ignores one-letter queries', () => {
    expect(findInText('cost (USD) rose; a+b', '(usd)').matches).toHaveLength(1)
    expect(findInText('a+b and a+b', 'a+b').matches).toHaveLength(2)
    expect(findInText('anything', 'a').matches).toEqual([])
    expect(findInText('', 'abc').matches).toEqual([])
  })
  it('stops at the limit and says so', () => {
    const r = findInText('ab '.repeat(10), 'ab', 3)
    expect(r.matches).toHaveLength(3)
    expect(r.capped).toBe(true)
  })
  it('splits the text around the matches without losing a character', () => {
    const text = 'Use tablets or Tablets here'
    const { matches } = findInText(text, 'tablets')
    const segs = findSegments(text, matches)
    expect(segs.map(s => s.text).join('')).toBe(text)
    expect(segs.filter(s => s.match !== null).map(s => s.match)).toEqual([0, 1])
    expect(findSegments('plain', [])).toEqual([{ text: 'plain', match: null }])
  })
})

describe('groupReports', () => {
  const r = (paperId: string, studyGroupId: string | null = null, evidenceRole: 'Direct' | 'Contextual' = 'Direct') => ({ paperId, title: paperId, studyGroupId, evidenceRole })
  it('counts reports and studies, with linked reports as one study', () => {
    const g = groupReports([r('a', 'g1'), r('b', 'g1'), r('c'), r('d', 'g2'), r('e', 'g2'), r('f', 'g2')])
    expect(g.reportCount).toBe(6)
    expect(g.studyCount).toBe(3)
    expect(g.studies.map(s => s.reports.map(x => x.paperId))).toEqual([['a', 'b'], ['c'], ['d', 'e', 'f']])
    expect(reportsAndStudies(g)).toBe('6 reports, 3 studies')
  })
  it('keeps background sources out of the counts', () => {
    const g = groupReports([r('a'), r('b', null, 'Contextual')])
    expect(g).toMatchObject({ reportCount: 1, studyCount: 1 })
    expect(g.background.map(x => x.paperId)).toEqual(['b'])
    expect(reportsAndStudies(groupReports([r('a')]))).toBe('1 report, 1 study')
  })
})

describe('exclusionReasonRows', () => {
  it('lists reasons by count, then name, skipping zeros', () => {
    expect(exclusionReasonRows({ 'Wrong outcome': 3, 'Wrong population': 5, 'Duplicate': 3, 'None': 0 }))
      .toEqual([{ reason: 'Wrong population', count: 5 }, { reason: 'Duplicate', count: 3 }, { reason: 'Wrong outcome', count: 3 }])
    expect(exclusionReasonRows(null)).toEqual([])
  })
})
