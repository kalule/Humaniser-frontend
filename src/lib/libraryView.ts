import type { LibraryFolder, ResearchDocument } from '../types/webLibrary'
import { TRASH_FOLDER, savedSourceText, matchesSavedSourceFilter } from './savedSources'
import type { SavedPaperFilters } from './savedPaperFilters'
import { activeSavedFilterCount } from './savedPaperFilters'

// Everything the Research Library page works out about its papers lives here, so no component counts, labels or
// classifies a paper on its own. The page, the sidebar and the bulk bar all read these functions.

// ── origin ───────────────────────────────────────────────────────────────────────────────────

export type OriginKind = 'deep-research' | 'literature-search' | 'import'

export interface PaperOrigin {
  /** What the origin filter compares: a kind, or `deep-research:<sessionId>` for one research session. */
  key: string
  kind: OriginKind
  /** The muted line on the row, e.g. "Deep Research · leadership styles · 30 Nov". */
  label: string
  /** The shorter name used in the Origin filter. */
  filterLabel: string
}

const KIND_NAME: Record<OriginKind, string> = { 'deep-research': 'Deep Research', 'literature-search': 'Literature Search', import: 'Imported' }

/** "30 Nov", with the year when it is not this year. */
export function shortDate(iso: string | undefined, now = new Date()): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
}

/**
 * Where a saved paper came from. The server's `origin` (session id, title, date) is used when it sends one. Until it does,
 * the only thing known is whether the paper has a canonical work id (it was saved from a search) or not (imported/uploaded),
 * so those are the only two answers given.
 */
export function originOf(doc: Pick<ResearchDocument, 'origin' | 'canonicalWorkId' | 'createdAt'>, now = new Date()): PaperOrigin {
  const o = doc.origin
  if (o?.kind === 'deep-research') {
    const when = shortDate(o.savedAt ?? doc.createdAt, now)
    const title = o.sessionTitle?.trim()
    return {
      key: o.sessionId ? `deep-research:${o.sessionId}` : 'deep-research', kind: 'deep-research',
      label: ['Deep Research', title, when].filter(Boolean).join(' · '),
      filterLabel: title ? `Deep Research · ${title}` : 'Deep Research',
    }
  }
  const kind: OriginKind = o?.kind ?? (doc.canonicalWorkId ? 'literature-search' : 'import')
  if (kind === 'import') return { key: 'import', kind, label: KIND_NAME.import, filterLabel: 'Imported' }
  const when = shortDate(o?.savedAt ?? doc.createdAt, now)
  return { key: kind, kind, label: when ? `${KIND_NAME[kind]} · ${when}` : KIND_NAME[kind], filterLabel: KIND_NAME[kind] }
}

/** True when a paper's origin key matches a filter key: a kind filter takes every session of that kind. */
export const matchesOrigin = (doc: ResearchDocument, key: string): boolean => {
  const o = originOf(doc)
  return o.key === key || o.kind === key
}

/** The origins present in a list, for the Origin filter: one entry per kind, then one per research session. */
export function originOptions(docs: ResearchDocument[]): { key: string; label: string; n: number }[] {
  const seen = new Map<string, { key: string; label: string; n: number }>()
  for (const d of docs) {
    const o = originOf(d)
    const add = (key: string, label: string) => { const e = seen.get(key); if (e) e.n++; else seen.set(key, { key, label, n: 1 }) }
    if (o.kind === 'deep-research') { if (o.key !== 'deep-research') add(o.key, o.filterLabel) }
    else add(o.key, o.filterLabel)
  }
  return [...seen.values()]
}

// ── filters ──────────────────────────────────────────────────────────────────────────────────

export type ReadFilter = 'read' | 'unread'

export type LibraryFilters = SavedPaperFilters & { origin?: string | null; read?: ReadFilter | null; folder?: string | null; collection?: string | null }

export const activeLibraryFilterCount = (f: LibraryFilters): number =>
  activeSavedFilterCount(f) + (f.origin ? 1 : 0) + (f.read ? 1 : 0) + (f.folder ? 1 : 0) + (f.collection ? 1 : 0)

/** `members` is the paper ids of the chosen collection (null until they have loaded). */
export function matchesLibraryFilters(doc: ResearchDocument, f: LibraryFilters, query: string, isRead: (doc: ResearchDocument) => boolean, members: ReadonlySet<string> | null = null): boolean {
  if (f.origin && !matchesOrigin(doc, f.origin)) return false
  if (f.read && (f.read === 'read') !== isRead(doc)) return false
  if (f.folder && doc.folderId !== f.folder) return false
  if (f.collection && !members?.has(doc.id)) return false
  return matchesSavedSourceFilter(doc, { ...f, query })
}

// ── duplicates ───────────────────────────────────────────────────────────────────────────────

const normDoi = (doi?: string) => doi?.toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, '').trim() || ''
const normTitle = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/**
 * Papers that repeat an earlier one, by DOI or by normalised title. The earlier paper (by date added) is the original; each
 * later copy maps to it. Trashed papers are ignored.
 */
export function findDuplicates(docs: ResearchDocument[]): Map<string, string> {
  const byKey = new Map<string, string>()
  const out = new Map<string, string>()
  const live = docs.filter(d => d.folderId !== TRASH_FOLDER).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  for (const d of live) {
    const keys = [normDoi(d.doi) && `doi:${normDoi(d.doi)}`, normTitle(d.title).length >= 12 && `title:${normTitle(d.title)}`].filter(Boolean) as string[]
    const original = keys.map(k => byKey.get(k)).find(Boolean)
    if (original) out.set(d.id, original)
    else keys.forEach(k => byKey.set(k, d.id))
  }
  return out
}

// ── what a row shows ─────────────────────────────────────────────────────────────────────────

export const DEFAULT_DOC_TYPE = 'Journal Article'

/**
 * The chips a row earns. A chip appears only when it differs from the default and says something: a type other than
 * Journal Article, or a paper with no abstract. A value that is the same for every paper in a list of two or more says
 * nothing about any one of them, so it is left out.
 */
export function rowChips(doc: ResearchDocument, list: ResearchDocument[]): string[] {
  const chips: string[] = []
  const uniform = (pick: (d: ResearchDocument) => string) => list.length > 1 && list.every(d => pick(d) === pick(list[0]))
  if (doc.docType !== DEFAULT_DOC_TYPE && !uniform(d => d.docType)) chips.push(doc.docType)
  if (savedSourceText(doc) === 'metadata' && !uniform(d => savedSourceText(d))) chips.push('No abstract')
  return chips
}

/** One line of the abstract, for the "With abstracts" view. */
export function abstractSnippet(doc: Pick<ResearchDocument, 'abstract'>, max = 220): string {
  const text = doc.abstract?.replace(/\s+/g, ' ').trim()
  if (!text) return ''
  return text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, '')}…`
}

// ── counts ───────────────────────────────────────────────────────────────────────────────────

export interface LibraryCounts {
  /** Papers in the library, not counting the trash. The one total. */
  total: number
  trash: number
  /** Papers per folder id; a paper with no folder is in none of these. */
  byFolder: Record<string, number>
}

/** The ONE place the Research Library gets its numbers from. Components read this and count nothing themselves. */
export function libraryCounts(docs: ResearchDocument[], folders: Pick<LibraryFolder, 'id'>[]): LibraryCounts {
  const byFolder: Record<string, number> = Object.fromEntries(folders.map(f => [f.id, 0]))
  let total = 0, trash = 0
  for (const d of docs) {
    if (d.folderId === TRASH_FOLDER) { trash++; continue }
    total++
    if (d.folderId && d.folderId in byFolder) byFolder[d.folderId]++
  }
  return { total, trash, byFolder }
}
