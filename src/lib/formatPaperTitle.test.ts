import { describe, expect, it } from 'vitest'
import { formatPaperTitle, isAllCapsTitle } from './formatPaperTitle'

describe('formatPaperTitle', () => {
  it('converts an all-caps title to sentence case, keeping acronyms and place names', () => {
    expect(formatPaperTitle('FORMAL-INFORMAL ECONOMY LINKAGES AND UNEMPLOYMENT IN SOUTH AFRICA'))
      .toBe('Formal-informal economy linkages and unemployment in South Africa')
    expect(formatPaperTitle('HIV AND AIDS STIGMA AMONG SHG MEMBERS IN THE UK AND USA'))
      .toBe('HIV and AIDS stigma among SHG members in the UK and USA')
    expect(formatPaperTitle('COVID-19 AND SCHOOLING: A SCOPING REVIEW')).toBe('COVID-19 and schooling: A scoping review')
    expect(formatPaperTitle('AI IN HEALTH CARE')).toBe('AI in health care')
  })

  it('leaves a title that is not entirely upper case exactly as it is', () => {
    for (const t of ['Love in the Time of AIDS', 'AIDS and the Politics of Knowledge', 'iPhone use in schools', 'The Effects of Exercise']) {
      expect(formatPaperTitle(t)).toBe(t)
    }
  })

  it('ignores digits and punctuation when judging, and does not touch tiny strings', () => {
    expect(isAllCapsTitle('2019 — 5G NETWORKS, 12 CASES!')).toBe(true)
    expect(isAllCapsTitle('ABC')).toBe(false)
    expect(isAllCapsTitle('2019')).toBe(false)
    expect(formatPaperTitle('5G NETWORKS IN RURAL AREAS')).toBe('5G networks in rural areas')
  })

  it('handles empty input and never changes the argument', () => {
    expect(formatPaperTitle('')).toBe('')
    expect(formatPaperTitle(undefined)).toBe('')
    const stored = 'ANXIETY AND EXERCISE'
    formatPaperTitle(stored)
    expect(stored).toBe('ANXIETY AND EXERCISE')
  })
})
