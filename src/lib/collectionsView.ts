import { renderCslDocument } from './csl/render'
import type { FormatStyle } from '../types/citation'
import type { Collection, ResearchDocument } from '../types/webLibrary'
import { formatLibraryDate } from './researchLabels'
import { relativeTime } from './systematicReviewList'

/** Search and sort only earn their place once the grid is long enough to need them. */
export const COLLECTION_CONTROLS_THRESHOLD = 8

export type SortDir = 'asc' | 'desc'
export type CollectionSortKey = 'updated' | 'name' | 'count'

export const COLLECTION_SORT_OPTIONS: { value: CollectionSortKey; label: string; defaultDir: SortDir }[] = [
  { value: 'updated', label: 'Last updated', defaultDir: 'desc' },
  { value: 'name',    label: 'Name',         defaultDir: 'asc' },
  { value: 'count',   label: 'Paper count',  defaultDir: 'desc' },
]

export function yearRangeLabel(from?: number | null, to?: number | null): string | null {
  if (from == null || to == null) return null
  return from === to ? String(from) : `${from}–${to}`
}

export function sortCollections(list: Collection[], key: CollectionSortKey, dir: SortDir): Collection[] {
  const sign = dir === 'asc' ? 1 : -1
  return [...list].sort((a, b) => {
    const primary = key === 'name' ? a.name.localeCompare(b.name)
      : key === 'count' ? a.paperCount - b.paperCount
      : a.updatedAt.localeCompare(b.updatedAt)
    // Ties fall back to name, always A–Z, so the order is stable whichever way you sort.
    return primary * sign || a.name.localeCompare(b.name)
  })
}

/**
 * A formatted reference list for every paper in a collection, from the saved metadata only — the
 * same renderer the editor uses, nothing reconstructed by a model. Papers the renderer rejects
 * (e.g. no title) are counted, not silently dropped.
 */
export function referenceList(papers: ResearchDocument[], style: FormatStyle): { entries: string[]; skipped: number } {
  const usable = papers.filter(p => p.title?.trim())
  const skipped = papers.length - usable.length
  if (usable.length === 0) return { entries: [], skipped }
  const sources = usable.map(p => ({
    id: p.id, title: p.title, authors: p.authors.join('; '), year: p.year, venue: p.journal, doi: p.doi,
  }))
  try {
    const rendered = renderCslDocument(sources, [], style, usable.map(p => p.id))
    return { entries: rendered.bibliography.map(e => e.text), skipped }
  } catch {
    return { entries: [], skipped: papers.length }
  }
}

/** Trimmed, whitespace-collapsed, lower-cased: what "the same name" means. */
export function normaliseCollectionName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]
}

type NamedCollection = Pick<Collection, 'id' | 'name'>

/** An existing collection with the same name (case, spacing ignored). `exceptId` skips the one being renamed. */
export function findDuplicateCollection(name: string, existing: NamedCollection[], exceptId?: string): NamedCollection | null {
  const n = normaliseCollectionName(name)
  if (!n) return null
  return existing.find(c => c.id !== exceptId && normaliseCollectionName(c.name) === n) ?? null
}

/** The closest existing name within a couple of edits (both names at least 5 characters), or null. */
export function findSimilarCollection(name: string, existing: NamedCollection[], exceptId?: string): NamedCollection | null {
  const n = normaliseCollectionName(name)
  if (n.length < 5) return null
  let best: NamedCollection | null = null
  let bestDistance = 3
  for (const c of existing) {
    if (c.id === exceptId) continue
    const other = normaliseCollectionName(c.name)
    if (other.length < 5 || other === n) continue
    const d = levenshtein(n, other)
    if (d <= 2 && d < bestDistance) { best = c; bestDistance = d }
  }
  return best
}

/** The papers' year span, only when it is a real span: a single year says nothing the papers don't. */
export function collectionYearSpan(from?: number | null, to?: number | null): string | null {
  if (from == null || to == null || from === to) return null
  return `${from}–${to}`
}

export interface CollectionMeta {
  count: string
  years: string | null
  /** "Updated 8 days ago" */
  updated: string
  /** "Updated 22 Nov 2026" — for the tooltip and screen readers. */
  updatedExact: string
}

export function collectionMeta(c: Collection, now: Date = new Date()): CollectionMeta {
  const relative = relativeTime(c.updatedAt, now)
  const exact = formatLibraryDate(c.updatedAt)
  return {
    count: `${c.paperCount} paper${c.paperCount === 1 ? '' : 's'}`,
    years: collectionYearSpan(c.yearFrom, c.yearTo),
    updated: relative ? `Updated ${relative}` : '',
    updatedExact: exact ? `Updated ${exact}` : '',
  }
}

/** The card link's accessible name, e.g. "Aids in South Africa, 7 papers, updated 16 Nov 2026". */
export function collectionCardLabel(c: Collection): string {
  const m = collectionMeta(c)
  return [c.name, m.count, m.updatedExact.replace(/^Updated/, 'updated')].filter(Boolean).join(', ')
}
