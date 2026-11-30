import type { CitationAuthor, CitationDto } from '../types/citation'
import { doiKey } from './citationLibrarySave'
import type { ImportedReference } from './citationImport'

export type Draft = ImportedReference

export interface FieldIssue {
  field: 'title' | 'authors' | 'year' | 'container'
  message: string
  /** A suggestion the user applies with one click. Never applied automatically. */
  fix?: { label: string; apply: (draft: Draft) => Draft }
}

const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'vs', 'via', 'with'])

export function toTitleCase(text: string): string {
  return text.toLowerCase().replace(/[\p{L}\p{N}'’]+/gu, (word, index: number) =>
    index > 0 && SMALL.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1))
}

const isAllCaps = (s: string) => { const letters = s.replace(/[^\p{L}]/gu, ''); return letters.length >= 4 && letters === letters.toUpperCase() }
const capName = (s: string) => s.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_m, sep: string, c: string) => sep + c.toUpperCase())

/** Missing or suspicious fields. Fields that cannot be found stay empty and are flagged, never invented. */
export function fieldIssues(d: Draft, now = new Date()): FieldIssue[] {
  const issues: FieldIssue[] = []
  if (!d.title.trim()) issues.push({ field: 'title', message: 'No title found. A citation needs a title.' })
  else if (isAllCaps(d.title)) issues.push({ field: 'title', message: 'The title is all capitals.',
    fix: { label: 'Use title case', apply: x => ({ ...x, title: toTitleCase(x.title) }) } })
  if (d.authors.length === 0) issues.push({ field: 'authors', message: 'No authors found. Add them, or the citation will start with the title.' })
  else if (d.authors.some(a => isAllCaps(a.lastName))) issues.push({ field: 'authors', message: 'An author surname is all capitals.',
    fix: { label: 'Fix capitalisation', apply: x => ({ ...x, authors: x.authors.map((a): CitationAuthor => isAllCaps(a.lastName) ? { ...a, lastName: capName(a.lastName) } : a) }) } })
  if (d.publicationYear === null) issues.push({ field: 'year', message: 'No year found. It will appear as "n.d." or be left out.' })
  else if (d.publicationYear > now.getFullYear() + 1) issues.push({ field: 'year', message: `The year ${d.publicationYear} is in the future.` })
  if (/^(journal|article)/i.test(d.itemType) && !d.journalName?.trim()) issues.push({ field: 'container', message: 'No journal name found.' })
  return issues
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim()
const metaKey = (d: Pick<Draft, 'title' | 'authors' | 'publicationYear'>) =>
  [norm(d.title), norm(d.authors[0]?.lastName ?? ''), d.publicationYear ?? ''].join('|')

export type DuplicateMatch = { record: CitationDto; by: 'doi' | 'title-author-year' }

/** Same DOI, or the same normalised title, first author and year. */
export function findDuplicate(d: Draft, library: readonly CitationDto[]): DuplicateMatch | null {
  const doi = doiKey(d.doi)
  if (doi) { const hit = library.find(c => doiKey(c.doi) === doi); if (hit) return { record: hit, by: 'doi' } }
  if (!norm(d.title)) return null
  const key = metaKey(d)
  const hit = library.find(c => metaKey(c) === key)
  return hit ? { record: hit, by: 'title-author-year' } : null
}

/** Identity keys for spotting repeats inside one batch (for example a file listing the same paper twice). */
export function draftKeys(d: Draft): string[] {
  const doi = doiKey(d.doi)
  return [doi ? `doi:${doi}` : '', norm(d.title) ? `meta:${metaKey(d)}` : ''].filter(Boolean)
}

/** Merge: keep the existing record's values and fill only its blanks from the incoming draft. */
export function mergeDraft(existing: CitationDto, incoming: Draft): Draft {
  const pick = <T,>(a: T | null | undefined, b: T | null | undefined) => (a === null || a === undefined || a === '' ? b ?? null : a)
  return {
    itemType: existing.itemType, title: existing.title,
    authors: existing.authors.length ? existing.authors : incoming.authors,
    publicationYear: pick(existing.publicationYear, incoming.publicationYear),
    journalName: pick(existing.journalName, incoming.journalName), volume: pick(existing.volume, incoming.volume),
    issue: pick(existing.issue, incoming.issue), pages: pick(existing.pages, incoming.pages),
    doi: pick(existing.doi, incoming.doi), url: pick(existing.url, incoming.url), publisher: pick(existing.publisher, incoming.publisher),
    edition: pick(existing.edition, incoming.edition),
  }
}

export function authorYearLabel(c: Pick<Draft, 'authors' | 'publicationYear'>): string {
  const a = c.authors
  const who = a.length === 0 ? 'Unknown author' : a.length === 1 ? a[0].lastName : a.length === 2 ? `${a[0].lastName} & ${a[1].lastName}` : `${a[0].lastName} et al.`
  return `${who}, ${c.publicationYear ?? 'n.d.'}`
}
