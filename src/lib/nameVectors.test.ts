import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { referenceAuthorNames } from './citationFormat'
import { authorFamilies, shortCite } from './literatureReview'

// The same file is HumaniseAI.IntegrationTests/Fixtures/name-vectors.json in the backend, whose test asserts this same hash.
const NAME_VECTORS_SHA256 = '6db47c750b127c3b22345c476191ec2a8546ca817b5d6b92fbe33275ff55dcfa'
const raw = readFileSync(new URL('./fixtures/name-vectors.json', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const vectors = (JSON.parse(raw) as { vectors: { input?: string; structured?: { family: string; given: string }; family: string; given: string }[] }).vectors

describe('shared name vectors (review 398a5e8f, A3)', () => {
  it('is the same file as the backend copy', () => {
    expect(createHash('sha256').update(raw, 'utf8').digest('hex')).toBe(NAME_VECTORS_SHA256)
  })

  it.each(vectors.map(v => [v.input ?? JSON.stringify(v.structured), v] as const))('%s', (_label, v) => {
    const names = v.structured
      ? referenceAuthorNames({ title: 't', authors: null, authorDetails: [v.structured] })
      : referenceAuthorNames({ title: 't', authors: v.input! })
    expect(names).toEqual([{ family: v.family, given: v.given }])
    expect(authorFamilies(v.structured ? null : v.input, v.structured ? [v.structured] : null)).toEqual([v.family])
  })
})

describe('author families in bylines', () => {
  it('reads a whole PubMed byline and keeps particles', () => {
    expect(authorFamilies('Haji Mohamud RY, Mohamed NA, Osman AA')).toEqual(['Haji Mohamud', 'Mohamed', 'Osman'])
    expect(authorFamilies('Margot van der Doef, Femke Bannink Mbazzi, Chris Verhoeven')).toEqual(['van der Doef', 'Mbazzi', 'Verhoeven'])
    expect(authorFamilies("Njung'e WW, Cheruiyot F")).toEqual(["Njung'e", 'Cheruiyot'])
    expect(shortCite({ authors: 'Maria van Zyl-Cillié, Jacoba H. Bührmann', year: 2024 })).toBe('van Zyl-Cillié and Bührmann, 2024')
  })

  it('prefers structured author details', () => {
    expect(authorFamilies('An Nguyen Van', [{ family: 'Nguyễn', given: 'Văn An' }])).toEqual(['Nguyễn'])
    expect(shortCite({ authors: 'garbled', year: 2020, authorDetails: [{ family: 'van der Doef', given: 'M' }, { literal: 'World Health Organization' }] }))
      .toBe('van der Doef and World Health Organization, 2020')
  })
})
