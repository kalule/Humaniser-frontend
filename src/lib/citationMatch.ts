import type { CitationFlag, CitationStyle, FetchedLiterature } from '../types/research'
import type { ParsedReference } from './citationFormat'
import { extractSurnamesFromAuthors, foldNamePunctuation } from './citationFormat'

// ── In-editor citation detection ────────────────────────────────────────────
// Scans plain prose for citation-shaped substrings so DocumentSurface can decorate
// them as clickable and resolve a click back to a real source. Deliberately
// conservative per style — false positives (highlighting a parenthetical that
// isn't really a citation) are worse than the occasional missed real one:
//   - apa7/harvard: "(Surname[s], YYYY)" — the trailing year is what makes this safe.
//   - mla:          "(Surname)" with no year marker — only decorated when the surname
//                    also appears in the project's own literature, gated by the caller.
//   - ieee:         "[N]" — decorated unconditionally; distinctive enough in prose.
export interface CitationHit {
  from:   number
  to:     number
  inner:  string   // text inside the delimiters, e.g. "Smith, 2023" or "3"
}

const YEAR_STYLE_RE = /\(([^()]{3,250})\)/g

// ── Reading one author-year clause ───────────────────────────────────────────
// The same rule as the server's ParseCitationClause (ResearchService.CitationClause.cs), and both run the
// same cases (__fixtures__/citation-clause-cases.json): change them together.
const CLAUSE_ENDING_IN_YEAR_RE = /,?\s*(\d{4}[a-z]?)\s*$|,\s*(n\.\s?d\.?|0)\s*$/
// The first year in the clause, whatever follows it. "2020s" is a decade, not a year.
const CLAUSE_WITH_YEAR_RE = /^(.*?)(,\s*|\s+|^)((?:1[5-9]|20)\d{2}[a-rt-z]?|n\.\s?d\.?)(?![\p{L}\d])(.*)$/u
const CLAUSE_LEAD_IN_RE = /^(?:(?:see\s+also|see|cf\.|e\.g\.,?|i\.e\.,?)\s+)+/i
const PAGE_LOCATOR_RE = /^(?:pp?\b|paras?\b|ch(?:ap|apter)?\b|sec(?:tion)?\b|fig(?:ure)?\b|table\b|vol\b|§)/i
const YEAR_RANGE_RE = /^\s*[-\u2010-\u2015]\s*\d/
const NAME_WORD_RE = /^(?:[\p{Lu}\p{Lo}][\p{L}'\u2019\u2010-\u2015.-]*|&|and|et|al\.?|de|van|von|der|den|el|bin|ibn|da|dos|das|la|le|du|di|of|for|the|on)$/u
// "(March 2024, first wave)" is a date; "(March, 1991, p. 71)", with a comma before the year, is an author.
const CALENDAR_WORDS = new Set((
  'january february march april may june july august september october november december '
  + 'jan feb mar apr jun jul aug sep sept oct nov dec spring summer autumn winter'
).split(' '))
// Capitalised words that open a note, not an author: "(However, 2024 data ...)".
const NOT_AN_AUTHOR = new Set((
  'in by since from during until after before between around about circa early late mid '
  + 'however although while when as and but also for on the '
  + 'table figure chapter section appendix phase stage wave round version year quarter semester term'
).split(' '))

/**
 * Author part and year ("0" for an undated source) of one clause, or null when it is not a citation. Text after the
 * year ("Pang et al., 2026, abstract only"; "Smith, 2020, p. 45") counts when what precedes the year is shaped like a
 * name (PS-09). An empty author part is the "Smith (2020, p. 45)" form: the name is before the bracket.
 */
export function parseCitationClause(clause: string): { authorPart: string; year: string } | null {
  const ending = clause.match(CLAUSE_ENDING_IN_YEAR_RE)
  if (ending) return { authorPart: clause.slice(0, ending.index).trim(), year: ending[2] ? '0' : ending[1].slice(0, 4) }

  const m = clause.trim().replace(CLAUSE_LEAD_IN_RE, '').match(CLAUSE_WITH_YEAR_RE)
  if (!m) return null
  const [, before, separator, stated, tail] = m
  const authorPart = before.trim()
  const year = stated.startsWith('n') ? '0' : stated.slice(0, 4)

  if (YEAR_RANGE_RE.test(tail)) return null
  const rest = tail.trimStart()
  const punctuated = rest === '' || /^[,:]/.test(rest) || PAGE_LOCATOR_RE.test(rest)
  const comma = separator.startsWith(',')
  if (!punctuated && (authorPart === '' || !comma)) return null
  if (authorPart === '') return { authorPart, year }

  const words = authorPart.split(/[ ,]+/).filter(Boolean)
  if (words.length === 1 && !comma && CALENDAR_WORDS.has(words[0].toLowerCase())) return null
  return words.every(w => NAME_WORD_RE.test(w)) && !NOT_AN_AUTHOR.has(words[0].toLowerCase())
    && words.some(w => w.length > 1 && /^[\p{Lu}\p{Lo}]/u.test(w))
    ? { authorPart, year } : null
}
const NARRATIVE_AUTHOR_TAIL_RE = /((?:[A-Z][\p{L}'’\p{Pd}-]*)(?:(?:\s+(?:de|van|von|der|den|el|al|bin|ibn|da|dos|das|la|le|du|di)\s+[A-Z][\p{L}'’\p{Pd}-]*)|(?:\s+(?:and|&)\s+[A-Z][\p{L}'’\p{Pd}-]*)|(?:\s+et\s+al\.?))?)\s*$/u
const MLA_RE  = /\(([A-Z][\p{L}'’-]+)\)/gu
const IEEE_RE = /\[(\d{1,3})\]/g

// Runs the style-appropriate regex over a single text run (a ProseMirror text node's
// content, or any plain string) and returns character-offset hits relative to that string.
export function scanTextForCitations(
  text: string,
  style: CitationStyle,
  knownMlaSurnames: Set<string>,
): CitationHit[] {
  const hits: CitationHit[] = []

  if (style === 'ieee') {
    for (const m of text.matchAll(IEEE_RE)) {
      hits.push({ from: m.index!, to: m.index! + m[0].length, inner: m[1] })
    }
    return hits
  }

  if (style === 'mla') {
    for (const m of text.matchAll(MLA_RE)) {
      if (knownMlaSurnames.has(foldNamePunctuation(m[1]))) {
        hits.push({ from: m.index!, to: m.index! + m[0].length, inner: m[1] })
      }
    }
    return hits
  }

  // apa7 / harvard
  for (const m of text.matchAll(YEAR_STYLE_RE)) {
    const clauses = m[1].split(';').map(parseCitationClause)
    if (clauses.every(c => c === null)) continue
    if (clauses.length === 1 && clauses[0]!.authorPart === '') {
      const narrative = text.slice(0, m.index).match(NARRATIVE_AUTHOR_TAIL_RE)
      if (narrative?.index !== undefined) {
        hits.push({ from: narrative.index, to: m.index! + m[0].length, inner: `${narrative[1]}, ${m[1].trim()}` })
        continue
      }
      if (!/^\s*\d{4}[a-z]?\s*$/.test(m[1])) continue   // "(2020, after the review)": a dated note with no author
    }
    hits.push({ from: m.index!, to: m.index! + m[0].length, inner: m[1] })
  }
  return hits
}

// ── Resolving a hit to a real source ────────────────────────────────────────

/**
 * Every project paper that shares the first author and year of the paper an ambiguous-citation flag
 * recorded as its pick, with that pick first. Mirrors the server (ChooseCitationSourceAsync derives
 * the same set from the flag's recorded pick, not from the saved text, because the saved reference
 * list already names the pick). Empty when the pick is unknown or nothing else shares its key.
 */
export function candidatesForAmbiguousFlag(literatureId: string | undefined, literature: FetchedLiterature[]): CitationCandidate[] {
  const current = literature.find(l => l.id === literatureId)
  if (!current) return []
  const surname = firstSurname(current.authors)
  if (!surname) return []
  const sameKey = literature.filter(l => String(l.year) === String(current.year) && firstSurname(l.authors) === surname)
  if (sameKey.length < 2) return []
  const ordered = [current, ...sameKey.filter(l => l.id !== current.id)]
  return ordered.map(l => ({
    id: l.id, title: l.title, authors: l.authors, year: l.year, doi: l.doi,
    viewUrl: l.doi ? `https://doi.org/${l.doi}` : l.url,
  }))
}

/** A source that fits a citation's author and year, shown when more than one does. */
export interface CitationCandidate {
  id:      string
  title:   string
  authors: string
  year:    number | string
  doi?:    string
  viewUrl?: string
}

export interface ResolvedCitation {
  /** Set only when two or more papers share the cited author and year and the section does not settle
   *  which one is meant (see identifyCitedPaper). The first is still the one shown, so the popover must
   *  tell the reader the choice is not certain rather than present it as the source. */
  candidates?:    CitationCandidate[]
  displayTitle:   string           // bold heading — literature title, or the raw matched text as fallback
  authors?:       string
  year?:          number | string
  abstract?:      string
  viewUrl?:       string           // DOI link when available
  doi?:           string           // bare DOI, for matching against CitationFlag.doi
  matchedSource:  boolean          // false => nothing in project literature matched; showing raw text only
}

function firstSurname(authors: string): string | null {
  return extractSurnamesFromAuthors(authors)[0] ?? null
}

// apa7/harvard: "Smith, 2023" / "Smith & Jones, 2023" / "Smith et al., 2023" → first surname + year.
function parseYearStyleInner(inner: string): { surname: string; year: string; authorPart: string } | null {
  const clause = parseCitationClause(inner)
  if (!clause) return null
  const authorPart  = clause.authorPart.replace(/\s+et\s+al\.?\s*,?$/i, '')
  const surnameFirst = extractSurnamesFromAuthors(authorPart)[0]
  if (!surnameFirst) return null
  return { surname: surnameFirst, year: clause.year, authorPart }
}

interface LiteratureIndex {
  /** First surname -> sources, in literature order. */
  bySurname: Map<string, FetchedLiterature[]>
  /** "surname|year" -> sources, in literature order. */
  bySurnameYear: Map<string, FetchedLiterature[]>
}

// Parsing every source's author string is the expensive part, and the Document view resolves each
// citation on every redraw against projects with thousands of sources. Build the lookup once per
// literature array (a new array from a refetch gets a new index; the old one is collected).
const literatureIndexCache = new WeakMap<readonly FetchedLiterature[], LiteratureIndex>()

function indexLiterature(literature: readonly FetchedLiterature[]): LiteratureIndex {
  const cached = literatureIndexCache.get(literature)
  if (cached) return cached
  const index: LiteratureIndex = { bySurname: new Map(), bySurnameYear: new Map() }
  for (const l of literature) {
    const surname = firstSurname(l.authors)
    if (surname === null) continue
    const bySurname = index.bySurname.get(surname)
    if (bySurname) bySurname.push(l); else index.bySurname.set(surname, [l])
    const key = `${surname}|${l.year || 0}`   // an undated source is stored with year 0
    const byKey = index.bySurnameYear.get(key)
    if (byKey) byKey.push(l); else index.bySurnameYear.set(key, [l])
  }
  literatureIndexCache.set(literature, index)
  return index
}

const bareDoi = (doi: string | undefined) => (doi ?? '').trim().toLowerCase().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/, '')
const titleKey = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const nameKey = (name: string) => foldNamePunctuation(name).normalize('NFKC').toUpperCase()

/** Two rows for one real paper, e.g. a preprint and its published version. Mirrors the server's IsSamePaper. */
function isSamePaper(a: FetchedLiterature, b: FetchedLiterature): boolean {
  if (a.id === b.id || (bareDoi(a.doi) !== '' && bareDoi(a.doi) === bareDoi(b.doi))) return true
  return String(a.year) === String(b.year) && titleKey(a.title) !== '' && titleKey(a.title) === titleKey(b.title)
    && firstSurname(a.authors) === firstSurname(b.authors)
}

interface ReferenceEntry { doi: string; surname: string | null; year: string | null; text: string }

/** The numbered entries of a section's own reference list. Mirrors the server's ParseIeeeReferenceEntries. */
function parseReferenceList(referenceList: string): ReferenceEntry[] {
  return referenceList.split('\n').map(l => l.trim()).filter(l => /^\d+\.\s/.test(l)).map(line => {
    const text = line.replace(/^\d+\.\s*/, '')
    const doi = (text.match(/https?:\/\/doi\.org\/\S+/) ?? text.match(/doi:\S+/))?.[0].replace(/[.)\]]+$/, '')
    const year = text.match(/\((?:(\d{4})[a-z]?|n\.\s?d\.?)\)/)
    return { doi: bareDoi(doi), surname: year ? firstSurname(text.slice(0, year.index).trim()) : null, year: year ? (year[1] ?? '0') : null, text }
  })
}

/**
 * The one paper an author-year citation names, or undefined when the section does not settle it (PS-02). Mirrors the
 * server's IdentifyCitedPaper, so the card shows the paper the server checked: the section's reference list decides only
 * when it holds exactly one paper for that author and year, the cited co-authors only when they name exactly one, and a
 * disagreement settles nothing.
 */
function identifyCitedPaper(
  sameKey: FetchedLiterature[], referenceList: string, surname: string, year: string, authorPart: string, etAl: boolean,
): FetchedLiterature | undefined {
  if (sameKey.length < 2) return sameKey[0]
  const papers: FetchedLiterature[][] = []
  for (const l of sameKey) {
    const known = papers.find(p => p.some(row => isSamePaper(row, l)))
    if (known) known.push(l); else papers.push([l])
  }
  // An entry without a DOI names its paper by the title.
  const byTitle = (e: ReferenceEntry) => e.surname !== surname || e.year !== year ? undefined : sameKey
    .filter(l => titleKey(l.title).split(' ').length >= 3 && ` ${titleKey(e.text)} `.includes(` ${titleKey(l.title)} `))
    .sort((a, b) => titleKey(b.title).length - titleKey(a.title).length)[0]
  const entries = parseReferenceList(referenceList)
    .map(e => ({ row: e.doi ? sameKey.find(l => bareDoi(l.doi) === e.doi) : byTitle(e), sameName: e.surname === surname && e.year === year }))
    .filter(e => e.row || e.sameName)
  // The version the section lists, so the answer does not depend on row order.
  const rowOf = (paper: FetchedLiterature[]) => entries.find(e => e.row && paper.includes(e.row))?.row ?? paper[0]
  if (papers.length === 1) return rowOf(papers[0])

  const listed = papers.filter(p => entries.some(e => e.row && p.includes(e.row)))
  const byList = listed.length === 1 && entries.every(e => e.row) ? listed[0] : undefined
  const cited = [...new Set(extractSurnamesFromAuthors(authorPart).map(nameKey))]
  const named = cited.length < 2 ? [] : papers.filter(p => p.some(row => {
    const authors = new Set(extractSurnamesFromAuthors(row.authors).map(nameKey))
    return cited.every(c => authors.has(c))
  }))
  let byCoAuthors = named.length === 1 ? named[0] : undefined
  // "Bigdeli, Rad et al." gives the first authors in order: papers by one team share their names, so the order decides.
  // "Wang, Wang, et al." has two names though they are the same one.
  const leading = extractSurnamesFromAuthors(authorPart).map(nameKey)
  if (!byList && !byCoAuthors && etAl && leading.length > 1) {
    const led = (listed.length > 0 && entries.every(e => e.row) ? listed : papers).filter(p => p.some(row => {
      const authors = extractSurnamesFromAuthors(row.authors).map(nameKey)
      return leading.every((name, i) => authors[i] === name)
    }))
    byCoAuthors = led.length === 1 ? led[0] : undefined
  }
  if (byList && byCoAuthors && byList !== byCoAuthors) return undefined
  const paper = byList ?? byCoAuthors
  return paper && rowOf(paper)
}

function resolveOne(
  clauseText: string, style: CitationStyle, literature: FetchedLiterature[], referenceList: string,
): ResolvedCitation | null {
  let match: FetchedLiterature | undefined
  let sameKey: FetchedLiterature[] = []
  const index = indexLiterature(literature)

  if (style === 'mla') {
    match = index.bySurname.get(foldNamePunctuation(clauseText))?.[0]
  } else {
    const parsed = parseYearStyleInner(clauseText)
    if (!parsed) return null
    sameKey = index.bySurnameYear.get(`${parsed.surname}|${parsed.year}`) ?? []
    const identified = identifyCitedPaper(sameKey, referenceList, parsed.surname, parsed.year, parsed.authorPart, /\bet\s+al\b/i.test(clauseText))
    match = identified ?? sameKey[0]
    if (identified) sameKey = [identified]
  }

  if (!match) {
    return {
      displayTitle:  `(${clauseText})`,
      matchedSource: false,
    }
  }

  return {
    displayTitle:  match.title,
    authors:       match.authors,
    year:          match.year,
    abstract:      match.abstract,
    viewUrl:       match.doi ? `https://doi.org/${match.doi}` : match.url,
    doi:           match.doi,
    matchedSource: true,
    candidates:    sameKey.length > 1
      ? sameKey.map(l => ({
        id: l.id, title: l.title, authors: l.authors, year: l.year, doi: l.doi,
        viewUrl: l.doi ? `https://doi.org/${l.doi}` : l.url,
      }))
      : undefined,
  }
}

// A single clicked span can hold a grouped Harvard/APA citation like "(Alabi, 2020;
// Moodley, 2024)" — each `;`-separated clause names its own author/year and must be
// resolved against the literature independently. Resolving the whole inner string as
// one clause (the previous behaviour) paired the FIRST surname with the LAST year,
// so "Alabi, 2020; Moodley, 2024" looked up "Alabi, 2024" — which matches neither real
// source — and only ever showed one (wrong) result. MLA/IEEE hits are never grouped
// this way (MLA has no year to anchor a `;` split on; IEEE resolves separately via
// resolveIeeeHit), so they always return a single-element array.
//
// `referenceList` is the reference list of the section the hit is in: it settles which of two
// same-surname, same-year papers is cited (see identifyCitedPaper).
export function resolveHitAgainstLiterature(
  hit:       CitationHit,
  style:     CitationStyle,
  literature: FetchedLiterature[],
  referenceList = '',
): ResolvedCitation[] | null {
  if (style === 'ieee') return null // needs the compiled bibliography — resolved separately

  if (style === 'mla') {
    const resolved = resolveOne(hit.inner, style, literature, referenceList)
    return resolved ? [resolved] : null
  }

  const clauses = hit.inner.split(';').map(c => c.trim()).filter(Boolean)
  const resolved = clauses
    .map(clause => resolveOne(clause, style, literature, referenceList))
    .filter((r): r is ResolvedCitation => r !== null)

  return resolved.length > 0 ? resolved : null
}

// IEEE resolves the bracketed index against the compiled bibliography (the same
// ordering used when the citation was inserted — see formatInTextCitation), then
// cross-matches into `literature` for the richer title/abstract/DOI fields.
export function resolveIeeeHit(
  hit:        CitationHit,
  bibliography: ParsedReference[],
  literature: FetchedLiterature[],
): ResolvedCitation | null {
  const index = parseInt(hit.inner, 10) - 1
  const ref = bibliography[index]
  if (!ref) return null

  const match = ref.surnames[0]
    ? literature.find(l => firstSurname(l.authors) === ref.surnames[0] && String(l.year) === ref.year)
    : undefined

  if (!match) {
    return {
      displayTitle:  ref.raw,
      viewUrl:       ref.doiUrl,
      matchedSource: false,
    }
  }

  return {
    displayTitle:  match.title,
    authors:       match.authors,
    year:          match.year,
    abstract:      match.abstract,
    viewUrl:       match.doi ? `https://doi.org/${match.doi}` : (match.url ?? ref.doiUrl),
    doi:           match.doi,
    matchedSource: true,
  }
}

// ── Citation integrity flags ─────────────────────────────────────────────────
// Matches CitationVerificationFlag rows (fetched per-section from the backend) back onto a
// resolved in-text citation, so DocumentSurface can decorate it and CitationPopover can show
// the mismatch detail. Matched by DOI; when the same source is cited more than once in a
// section (and so carries more than one flag), a best-effort proximity check against the
// surrounding document text picks the flag whose claim sentence actually appears nearby,
// rather than showing every occurrence of that source as flagged.

export function findFlagsForDoi(doi: string | undefined, flags: CitationFlag[]): CitationFlag[] {
  if (!doi) return []
  return flags.filter(f => f.status === 'Open' && f.doi.toLowerCase() === doi.toLowerCase())
}

export function findFlagForHit(
  doi:            string | undefined,
  surroundingText: string,
  flags:          CitationFlag[],
): CitationFlag | undefined {
  const candidates = findFlagsForDoi(doi, flags)
  if (candidates.length <= 1) return candidates[0]
  return candidates.find(f => f.claimSentence && surroundingText.includes(f.claimSentence)) ?? candidates[0]
}
