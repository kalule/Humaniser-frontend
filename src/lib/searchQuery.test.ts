import { describe, expect, it } from 'vitest'
import { buildQuery, databaseNote, formatTerm, isScopedBoolean, parseQuery, validateQuery, volumeEstimate } from './searchQuery'

const generated = '(undergraduate* OR "university students") AND ("mobile learning" OR m-learning OR "mobile app*")'

describe('parseQuery / buildQuery', () => {
  it('round-trips the shape the AI drafts', () => {
    const parsed = parseQuery(generated)
    expect(parsed).toEqual({ ok: true, groups: [
      { terms: ['undergraduate*', 'university students'] },
      { terms: ['mobile learning', 'm-learning', 'mobile app*'] },
    ] })
    expect(parsed.ok && buildQuery(parsed.groups)).toBe(generated)
  })
  it('brackets every group once there are two, so OpenAlex and Scopus search it as written', () => {
    const q = buildQuery([{ terms: ['students'] }, { terms: ['mobile learning'] }])
    expect(q).toBe('(students) AND ("mobile learning")')
    expect(isScopedBoolean(q)).toBe(true)
  })
  it('drops empty groups and terms', () => {
    expect(buildQuery([{ terms: [' ', 'asthma'] }, { terms: [] }])).toBe('asthma')
    expect(buildQuery([])).toBe('')
  })
  it('refuses shapes the concept editor cannot represent, with a reason', () => {
    expect(parseQuery('(a OR b) AND NOT (c)')).toEqual({ ok: false, reason: 'It uses NOT, which the concept editor does not support.' })
    expect(parseQuery('((a OR b) AND c) OR d')).toMatchObject({ ok: false })
    expect(parseQuery('asthma[MeSH] AND children')).toEqual({ ok: false, reason: 'It uses database field tags.' })
    expect(parseQuery('(a OR b')).toEqual({ ok: false, reason: 'Fix the errors below first.' })
  })
  it('quotes multi-word terms and leaves single words and truncations alone', () => {
    expect(formatTerm('mobile learning')).toBe('"mobile learning"')
    expect(formatTerm('biologic*')).toBe('biologic*')
    expect(formatTerm('m-learning')).toBe('m-learning')
  })
})

describe('validateQuery', () => {
  it('reports errors that would break the search', () => {
    expect(validateQuery('').errors).toEqual(['The search is empty.'])
    expect(validateQuery('(a OR b').errors).toContain('The brackets do not match.')
    expect(validateQuery('"mobile learning AND b').errors).toContain('A quotation mark is not closed.')
    expect(validateQuery('a AND').errors).toContain('The search starts or ends with AND, OR or NOT.')
    expect(validateQuery('(a OR) AND b').errors).toContain('Two operators are next to each other, or one has nothing beside it.')
    expect(validateQuery('() AND b').errors).toContain('There is an empty pair of brackets.')
  })
  it('warns about searches that run but are likely wrong', () => {
    expect(validateQuery('(asthma OR wheeze)').warnings[0]).toMatch(/one concept only/)
    expect(validateQuery('(a OR b) and (c)').warnings.join(' ')).toMatch(/Lowercase/)
    expect(validateQuery('(university students OR undergraduates) AND (apps)').warnings.join(' ')).toContain('"university students"')
    expect(validateQuery(generated)).toEqual({ errors: [], warnings: [] })
  })
})

describe('database notes and volume', () => {
  it('says plainly how each database reads the search', () => {
    // A4/A5: what the fetch does since 2026-12-10, with the protocol's years rather than a 2010 floor.
    expect(databaseNote('Semantic Scholar', generated)).toMatch(/titles and abstracts with AND, OR and NOT/)
    expect(databaseNote('OpenAlex', generated)).toMatch(/titles and abstracts as written/)
    expect(databaseNote('OpenAlex', 'mobile learning students')).toMatch(/titles and abstracts as written/)
    expect(databaseNote('PubMed', generated)).toMatch(/protocol's years/)
    for (const db of ['PubMed', 'OpenAlex', 'Semantic Scholar']) expect(databaseNote(db, generated)).not.toMatch(/2010/)
  })
  it('estimates the most records a fetch can bring in', () => {
    expect(volumeEstimate(3, 3)).toEqual({ searches: 3, databases: 3, maxRecords: 1350 })
  })
})
