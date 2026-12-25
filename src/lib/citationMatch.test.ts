import { describe, expect, it } from 'vitest'
import type { FetchedLiterature } from '../types/research'
import { resolveHitAgainstLiterature, scanTextForCitations, type CitationHit } from './citationMatch'

function lit(overrides: Partial<FetchedLiterature> & { title: string; authors: string; year: number }): FetchedLiterature {
  return {
    doi:               undefined,
    abstract:          undefined,
    url:               undefined,
    harvardCitation:   '',
    apaCitation:       '',
    source:            'openalex',
    includedByStudent: true,
    citationCount:     0,
    citedInSections:   [],
    ...overrides,
    id:                overrides.id ?? 'test-literature-id',
  }
}

// Regression coverage for a live bug reported against the editor: clicking a grouped
// Harvard citation "(Alabi, 2020; Moodley, 2024)" showed "Unmatched" even though both
// sources exist in the project's literature. resolveHitAgainstLiterature used to treat
// the whole parenthetical as one clause, pairing the FIRST surname with the LAST year
// (Alabi + 2024), which matches neither real source. Each `;`-separated clause must
// resolve independently.
describe('resolveHitAgainstLiterature — grouped Harvard/APA citations', () => {
  const literature = [
    lit({ title: 'Additive manufacturing in engineering education', authors: 'Alabi, M. O.', year: 2020, doi: '10.1108/rpj-02-2019-0041' }),
    lit({ title: 'Institutional constraints on AI adoption', authors: 'Moodley, D.', year: 2024, doi: '10.38140/pie.v42i2.7830' }),
  ]

  it('resolves each clause of a grouped citation to its own source', () => {
    const hit: CitationHit = { from: 0, to: 0, inner: 'Alabi, 2020; Moodley, 2024' }
    const resolved = resolveHitAgainstLiterature(hit, 'harvard', literature)

    expect(resolved).not.toBeNull()
    expect(resolved).toHaveLength(2)
    expect(resolved![0]).toMatchObject({ matchedSource: true, doi: '10.1108/rpj-02-2019-0041' })
    expect(resolved![1]).toMatchObject({ matchedSource: true, doi: '10.38140/pie.v42i2.7830' })
  })

  it('marks only the failing clause as unmatched when one of several sources is missing', () => {
    const hit: CitationHit = { from: 0, to: 0, inner: 'Alabi, 2020; Nkosi, 2019' }
    const resolved = resolveHitAgainstLiterature(hit, 'harvard', literature)

    expect(resolved).toHaveLength(2)
    expect(resolved![0].matchedSource).toBe(true)
    expect(resolved![1]).toMatchObject({ matchedSource: false, displayTitle: '(Nkosi, 2019)' })
  })

  it('still resolves a single, non-grouped citation', () => {
    const hit: CitationHit = { from: 0, to: 0, inner: 'Moodley, 2024' }
    const resolved = resolveHitAgainstLiterature(hit, 'apa7', literature)

    expect(resolved).toHaveLength(1)
    expect(resolved![0]).toMatchObject({ matchedSource: true, doi: '10.38140/pie.v42i2.7830' })
  })

  it('scans the whole grouped parenthetical as a single clickable span', () => {
    const text = 'This is shaped by context (Alabi, 2020; Moodley, 2024).'
    const hits = scanTextForCitations(text, 'harvard', new Set())

    expect(hits).toHaveLength(1)
    expect(hits[0].inner).toBe('Alabi, 2020; Moodley, 2024')
  })
})

// Regression coverage for a live UNMATCHED-citation incident, end-to-end through the actual
// popover resolution path (not just the surname-extraction unit in citationFormat.test.ts) —
// both real sources genuinely exist in the project's literature (confirmed via direct DB query)
// but showed as UNMATCHED before this fix: "Sadeghi D." (surname-first, no comma) had its
// trailing initial misread as the surname; "Shira Zelber‐Sagi" (Unicode hyphen) never matched
// the plain-ASCII-hyphen "(Zelber-Sagi, ...)" a drafting model writes.
describe('resolveHitAgainstLiterature — genuinely-existing sources previously shown as UNMATCHED', () => {
  it('resolves a citation against a "Surname Initial." (no comma) literature record', () => {
    const literature = [
      lit({ title: 'Clarification of poor adherence to treatment among patients with type 2 diabetes in Iran',
        authors: 'Sadeghi D.', year: 2026, doi: '10.1007/s40200-026-01983-8' }),
    ]
    const hit: CitationHit = { from: 0, to: 0, inner: 'Sadeghi, 2026' }
    const resolved = resolveHitAgainstLiterature(hit, 'harvard', literature)

    expect(resolved).toHaveLength(1)
    expect(resolved![0]).toMatchObject({ matchedSource: true, doi: '10.1007/s40200-026-01983-8' })
  })

  it('resolves a plain-ASCII-hyphen citation against a Unicode-hyphen literature record', () => {
    const literature = [
      lit({ title: 'Nutrition and physical activity in NAFLD',
        authors: 'Shira Zelber‐Sagi', year: 2011, doi: '10.3748/wjg.v17.i29.3377' }),
    ]
    const hit: CitationHit = { from: 0, to: 0, inner: 'Zelber-Sagi, 2011' }
    const resolved = resolveHitAgainstLiterature(hit, 'harvard', literature)

    expect(resolved).toHaveLength(1)
    expect(resolved![0]).toMatchObject({ matchedSource: true, doi: '10.3748/wjg.v17.i29.3377' })
  })
})

describe('narrative Harvard/APA citations', () => {
  const literature = [
    lit({ title: 'eLearning usage in South African universities', authors: 'Bagarukayo, E.', year: 2015, doi: '10.1234/bagarukayo' }),
    lit({ title: 'Collaborative learning', authors: 'Smith, J., Jones, A.', year: 2023, doi: '10.1234/smith-jones' }),
    lit({ title: 'Digital inclusion', authors: 'Patel, R., Nkosi, T., Adams, P.', year: 2024, doi: '10.1234/patel' }),
  ]

  it('scans and resolves a single-author narrative citation as one unit', () => {
    const hits = scanTextForCitations('Bagarukayo (2015) examined eLearning usage.', 'harvard', new Set())

    expect(hits).toEqual([{ from: 0, to: 17, inner: 'Bagarukayo, 2015' }])
    expect(resolveHitAgainstLiterature(hits[0], 'harvard', literature)?.[0])
      .toMatchObject({ matchedSource: true, doi: '10.1234/bagarukayo' })
  })

  it('resolves two-author and et-al narrative citations', () => {
    const twoAuthor = scanTextForCitations('Smith and Jones (2023) found a pattern.', 'apa7', new Set())[0]
    const etAl = scanTextForCitations('Patel et al. (2024) reported a difference.', 'apa7', new Set())[0]

    expect(resolveHitAgainstLiterature(twoAuthor, 'apa7', literature)?.[0])
      .toMatchObject({ matchedSource: true, doi: '10.1234/smith-jones' })
    expect(resolveHitAgainstLiterature(etAl, 'apa7', literature)?.[0])
      .toMatchObject({ matchedSource: true, doi: '10.1234/patel' })
  })

  it('does not attach an ordinary bare year parenthetical to lowercase prose', () => {
    expect(scanTextForCitations('The study was completed in (2015).', 'harvard', new Set()))
      .toEqual([{ from: 27, to: 33, inner: '2015' }])
  })
})

// Live regression (2026-10-10, project 2ec585bc): "(Al-Qora'n, 2025)" showed "Unmatched" although the
// pool held "Lamis F. Al-Qora’n" with a typographic apostrophe (U+2019). The backend resolver was fixed
// first, but this popover resolver is an independent TypeScript copy and needed the same fold.
describe('resolveHitAgainstLiterature — apostrophe and hyphen variants', () => {
  const stored = lit({
    title: 'Modular Monolith Architecture in Cloud Environments',
    authors: 'Lamis F. Al-Qora’n, Amro Al-Said Ahmad', year: 2025, doi: '10.3390/fi17110496',
  })
  const hit = (inner: string): CitationHit => ({ from: 0, to: inner.length + 2, inner })

  it.each([
    ["Al-Qora'n, 2025"],       // straight apostrophe, as drafted
    ['Al-Qora’n, 2025'],       // curly apostrophe, as stored
    ['Al‑Qora’n, 2025'],       // non-breaking hyphen
    ['Al-Qora’n et al., 2025'],
  ])('resolves %s to the stored source', inner => {
    const resolved = resolveHitAgainstLiterature(hit(inner), 'harvard', [stored])
    expect(resolved![0]).toMatchObject({ matchedSource: true, doi: '10.3390/fi17110496' })
  })

  it('also resolves when the source is stored with a straight apostrophe and cited with a curly one', () => {
    const straight = lit({ title: 'T', authors: "Sean O'Neill", year: 2023, doi: '10.1/o' })
    expect(resolveHitAgainstLiterature(hit('O’Neill, 2023'), 'harvard', [straight])![0].matchedSource).toBe(true)
  })

  it('does not match a different year', () => {
    expect(resolveHitAgainstLiterature(hit("Al-Qora'n, 2024"), 'harvard', [stored])![0].matchedSource).toBe(false)
  })

  it('finds a curly-apostrophe MLA surname the editor would otherwise skip', () => {
    const known = new Set(['Al-Qora\'n'])
    expect(scanTextForCitations('as shown (Al-Qora’n) here', 'mla', known)).toHaveLength(1)
  })
})

// Read-time ambiguity: two sources share author and year, so the popover must not present the first
// as "the" source. The pick itself is unchanged (it mirrors the server's first-candidate fallback).
describe('resolveHitAgainstLiterature — same author and year', () => {
  const a = lit({ id: 'a', title: 'Paper A', authors: 'Smith, J.', year: 2024, doi: '10.1/a' })
  const b = lit({ id: 'b', title: 'Paper B', authors: 'Smith, K.', year: 2024, doi: '10.1/b' })
  const hit = (inner: string): CitationHit => ({ from: 0, to: inner.length + 2, inner })

  it('keeps the first source but lists every candidate', () => {
    const r = resolveHitAgainstLiterature(hit('Smith, 2024'), 'harvard', [a, b])![0]
    expect(r).toMatchObject({ matchedSource: true, displayTitle: 'Paper A', doi: '10.1/a' })
    expect(r.candidates?.map(c => c.id)).toEqual(['a', 'b'])
    expect(r.candidates?.[1].viewUrl).toBe('https://doi.org/10.1/b')
  })

  it('has no candidates when the match is unique', () => {
    expect(resolveHitAgainstLiterature(hit('Smith, 2024'), 'harvard', [a])![0].candidates).toBeUndefined()
  })

  it('does not count a different year as a candidate', () => {
    const other = lit({ id: 'c', title: 'Paper C', authors: 'Smith, L.', year: 2023 })
    expect(resolveHitAgainstLiterature(hit('Smith, 2024'), 'harvard', [a, other])![0].candidates).toBeUndefined()
  })

  it('resolves each clause of a grouped citation on its own', () => {
    const jones = lit({ id: 'j', title: 'Jones paper', authors: 'Jones, M.', year: 2022 })
    const [first, second] = resolveHitAgainstLiterature(hit('Smith, 2024; Jones, 2022'), 'harvard', [a, b, jones])!
    expect(first.candidates).toHaveLength(2)
    expect(second.candidates).toBeUndefined()
  })
})

// PS-02: the server keeps a citation the section's own reference list, or its co-authors, tie to one paper. The card must
// then show that paper, not the first row in the project. Same cases as the backend's AgentCitationBindingTests.
describe('resolveHitAgainstLiterature — the section settles a same-author, same-year clash', () => {
  const images = lit({ id: 'images', title: 'Image retrieval', authors: 'Min Yang, Kai Zhou, Fei Wu', year: 2025, doi: '10.1000/images' })
  const expansion = lit({ id: 'expansion', title: 'Query expansion', authors: 'Lei Yang, Bo Chen, Hua Li', year: 2025, doi: '10.1000/expansion' })
  const entry = (l: FetchedLiterature, name: string) => `${name} (${l.year}) '${l.title}', *Journal*.${l.doi ? ` Available at: https://doi.org/${l.doi}` : ''}`
  const list = (...entries: string[]) => `\n\n### References (${entries.length})\n\n` + entries.map((e, i) => `${i + 1}. ${e}`).join('\n')
  const resolve = (inner: string, literature: FetchedLiterature[], referenceList?: string) =>
    resolveHitAgainstLiterature({ from: 0, to: inner.length + 2, inner }, 'harvard', literature, referenceList)![0]

  it('shows the only one of the papers the section lists', () => {
    const r = resolve('Yang et al., 2025', [images, expansion], list(entry(expansion, 'Yang, L., Chen, B., Li, H.')))
    expect(r).toMatchObject({ doi: '10.1000/expansion', candidates: undefined })
  })

  it('stays ambiguous when the section lists both, or lists a second one with no DOI', () => {
    const both = list(entry(expansion, 'Yang, L., Chen, B., Li, H.'), entry(images, 'Yang, M., Zhou, K., Wu, F.'))
    expect(resolve('Yang et al., 2025', [images, expansion], both).candidates).toHaveLength(2)
    const noDoi = { ...images, doi: undefined }
    const mixed = list(entry(expansion, 'Yang, L., Chen, B., Li, H.'), entry(noDoi, 'Yang, M., Zhou, K., Wu, F.'))
    expect(resolve('Yang et al., 2025', [noDoi, expansion], mixed).candidates).toHaveLength(2)
  })

  // Paid runs, 25 December 2026. Same case as the backend's A_listed_paper_without_a_doi_is_known_by_its_title.
  it('knows a listed paper without a DOI by its title', () => {
    const trial = lit({ id: 'trial', title: 'Wage subsidies and youth employment: Evidence from a trial', authors: 'James Levinsohn, Neil Rankin, Gareth Roberts', year: 2014, doi: undefined })
    const chapter = lit({ id: 'chapter', title: 'Youth unemployment policy', authors: 'James Levinsohn', year: 2014, doi: '10.1000/chapter' })
    const r = resolve('Levinsohn et al., 2014', [chapter, trial], list(entry(trial, 'Levinsohn, J., Rankin, N., Roberts, G.')))
    expect(r).toMatchObject({ displayTitle: trial.title, candidates: undefined })
  })

  const goel = lit({ id: 'goel', title: 'Sparse', authors: 'Ravi Kumar, Sunil Goel', year: 2025, doi: '10.1000/goel' })
  const patel = lit({ id: 'patel', title: 'Dense', authors: 'Vijay Kumar, Dev Patel', year: 2025, doi: '10.1000/patel' })

  it('uses co-authors that name one paper, and trusts neither when they contradict the list', () => {
    expect(resolve('Kumar and Patel, 2025', [goel, patel])).toMatchObject({ doi: '10.1000/patel', candidates: undefined })
    expect(resolve('Kumar and Patel, 2025', [goel, patel], list(entry(goel, 'Kumar, R., Goel, S.'))).candidates).toHaveLength(2)
  })

  // Paid run 2026-12-24: same case as the backend's Leading_authors_who_share_one_surname_... test.
  it('tells two papers apart when the leading authors share one surname', () => {
    const aspects = lit({ id: 'aspects', title: 'Aspect queries', authors: 'Jianyou Wang, Kaicheng Wang, Xiaoyue Wang, Prudhviraj Naidu', year: 2023, doi: '10.1000/aspects' })
    const expansion = lit({ id: 'expansion', title: 'Query expansion', authors: 'Liang Wang, Nan Yang, Furu Wei', year: 2023, doi: '10.1000/expansion' })
    const both = list(entry(aspects, 'Wang, J., Wang, K.'), entry(expansion, 'Wang, L., Yang, N., Wei, F.'))
    for (const rows of [[aspects, expansion], [expansion, aspects]])
      expect(resolve('Wang, Wang, et al., 2023', rows, both)).toMatchObject({ doi: aspects.doi, candidates: undefined })
  })

  // Third retest 2026-12-24: same cases as the backend's Two_et_al_papers_cited_in_one_section_... test.
  it('reads the leading names of an et al. citation in order, among the papers the section lists', () => {
    const paper = (id: string, authors: string) => lit({ id, title: `Title ${id}`, authors, year: 2026, doi: `10.1000/${id}` })
    const adore = paper('adore', 'Amin Bigdeli, Negar Arabzadeh, Radin Hamidi Rad, Sajad Ebrahimi, Ebrahim Bagheri')
    const repro = paper('repro', 'Amin Bigdeli, Radin Hamidi Rad, Hai-Son Le, Mert Incesu, Negar Arabzadeh, Ebrahim Bagheri')
    const gym = paper('gym', 'Amin Bigdeli, Radin Hamidi Rad, Mert Incesu, Negar Arabzadeh, Ebrahim Bagheri')
    const both = list(entry(adore, 'Bigdeli, A., Arabzadeh, N.'), entry(repro, 'Bigdeli, A., Rad, R. H.'))
    for (const rows of [[gym, repro, adore], [adore, repro, gym]]) {
      expect(resolve('Bigdeli, Arabzadeh et al., 2026', rows, both)).toMatchObject({ doi: adore.doi, candidates: undefined })
      expect(resolve('Bigdeli, Rad, et al., 2026', rows, both)).toMatchObject({ doi: repro.doi, candidates: undefined })
    }
    const alike = list(entry(repro, 'Bigdeli, A., Rad, R. H.'), entry(gym, 'Bigdeli, A., Rad, R. H.'))
    expect(resolve('Bigdeli, Rad et al., 2026', [repro, gym, adore], alike).candidates).toHaveLength(3)
  })

  it('treats a preprint and its published version as one paper and shows the listed version', () => {
    const preprint = { ...expansion, id: 'pre', doi: '10.48550/arxiv.2501.1' }
    const r = resolve('Yang et al., 2025', [preprint, expansion], list(entry(expansion, 'Yang, L., Chen, B., Li, H.')))
    expect(r).toMatchObject({ doi: '10.1000/expansion', candidates: undefined })
  })
})
