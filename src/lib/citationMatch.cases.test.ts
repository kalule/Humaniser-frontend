import { describe, expect, it } from 'vitest'
import type { FetchedLiterature } from '../types/research'
import file from './__fixtures__/citation-clause-cases.json'
import { resolveHitAgainstLiterature, scanTextForCitations } from './citationMatch'

// PS-09: the same cases the backend resolver runs (CitationClauseCasesTests). Keep the two JSON copies identical.
const literature: FetchedLiterature[] = file.literature.map(p => ({
  ...p, doi: `10.1000/${p.id}`, harvardCitation: '', apaCitation: '', source: 'openalex', includedByStudent: true, citationCount: 0, citedInSections: [],
}))

describe('citation clauses shared with the backend (PS-09)', () => {
  it.each(file.cases.map(c => [c.text, c.expect] as const))('%s', (text, expected) => {
    const found = scanTextForCitations(text, 'harvard', new Set())
      .flatMap(hit => resolveHitAgainstLiterature(hit, 'harvard', literature) ?? [])
    expect(found.map(r => (r.matchedSource ? r.doi!.slice('10.1000/'.length) : null))).toEqual(expected)
  })
})
