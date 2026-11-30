import type { Draft } from './citationChecks'

export type FieldKey = 'journalName' | 'volume' | 'issue' | 'pages' | 'publisher' | 'doi' | 'url'

export const FIELD_LABEL: Record<FieldKey, string> = {
  journalName: 'journal', volume: 'volume', issue: 'issue', pages: 'pages', publisher: 'publisher', doi: 'DOI', url: 'URL',
}

/** Fields worth having per item type. Recommended, never blocking: a reference can be saved without them. */
export const RECOMMENDED_BY_TYPE: Record<string, readonly FieldKey[]> = {
  journal: ['journalName', 'volume', 'issue', 'pages'],
  preprint: ['journalName', 'doi'],
  book: ['publisher'],
  chapter: ['journalName', 'publisher', 'pages'],
  conference: ['journalName', 'pages'],
  thesis: ['publisher'],
  report: ['publisher'],
  website: ['url'],
}

export const TYPE_NOUN: Record<string, string> = {
  journal: 'journal articles', preprint: 'preprints', book: 'books', chapter: 'book chapters',
  conference: 'conference papers', thesis: 'theses', report: 'reports', website: 'web pages',
}

type Fields = Pick<Draft, 'itemType' | 'journalName' | 'volume' | 'issue' | 'pages' | 'publisher' | 'doi' | 'url'>

const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === ''

/** Recommended fields that are empty right now. A pure function of the form values. */
export function missingFields(d: Fields): FieldKey[] {
  const wanted = RECOMMENDED_BY_TYPE[d.itemType] ?? RECOMMENDED_BY_TYPE.journal
  return wanted.filter(k => blank(d[k]))
}

/** Fill only empty fields from a fresh lookup. Anything the user typed is kept. */
export function fillEmptyFields(current: Draft, found: Draft): { draft: Draft; filled: FieldKey[] } {
  const filled: FieldKey[] = []
  const next: Draft = { ...current }
  for (const k of ['journalName', 'volume', 'issue', 'pages', 'publisher', 'doi', 'url'] as const) {
    if (blank(current[k]) && !blank(found[k])) { next[k] = found[k]; filled.push(k) }
  }
  if (current.publicationYear === null && found.publicationYear !== null) next.publicationYear = found.publicationYear
  if (current.authors.length === 0 && found.authors.length) next.authors = found.authors
  return { draft: next, filled }
}

/**
 * Verified (Crossref, complete), Incomplete (fields missing) or Needs review (parsed text or page).
 * Where a reference was found is remembered in this browser only, so a complete reference with an unknown origin
 * (saved elsewhere, or before this was tracked) gets no badge rather than a misleading one.
 */
export type RefStatus = 'verified' | 'incomplete' | 'review'
export function referenceStatus(d: Fields, source?: string | null): RefStatus | null {
  if (source === 'parsed-text' || source === 'page-metadata') return 'review'
  if (missingFields(d).length) return 'incomplete'
  return source === 'crossref' ? 'verified' : null
}

/** A doi.org link and the DOI field describe the same thing: keep them in step. */
export function doiFromUrl(url: string | null | undefined): string | null {
  const m = /^https?:\/\/(?:dx\.)?doi\.org\/(10\.\d{4,9}\/\S+)$/i.exec((url ?? '').trim())
  return m ? m[1] : null
}
