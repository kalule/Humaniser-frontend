import type { PaperSearchResult, ResearchDocument } from '../../types/webLibrary'
import type { PaperDetails } from '../../types/researchLibrary'
import type { CitationDto, ResolvedCitation } from '../../types/citation'
import { referenceAuthorNames } from '../citationFormat'
import { isAllCapsTitle } from './titleCase'

/**
 * One canonical Paper for every surface that cites: the Cite popover, the detail drawer and the Citation
 * Generator. Search results, library details and Crossref lookups each know part of a work; this is where
 * they are merged, once.
 */
export type PaperType = 'journal-article' | 'preprint' | 'book' | 'chapter' | 'conference-paper' | 'report' | 'thesis' | 'webpage' | 'other'

export interface PaperName { family: string; given?: string; literal?: string }

export interface Paper {
  title: string
  authors: PaperName[]
  year?: number
  /** ISO date when the source knows the day, e.g. "2010-12-01". */
  publicationDate?: string
  type: PaperType
  containerTitle?: string
  volume?: string
  issue?: string
  pages?: string
  publisher?: string
  edition?: string
  doi?: string
  url?: string
  pdfUrl?: string
  openAccess?: { isOpenAccess: boolean; status?: string }
  abstract?: string
  citationCount?: number
  /** Fields the user typed themselves. Enrichment never overwrites these. */
  userEdited?: ReadonlyArray<keyof Paper>
}

const blank = (v: unknown) => v === undefined || v === null || String(v).trim() === ''
const clean = (v: unknown): string | undefined => blank(v) ? undefined : String(v).trim()

export function normaliseDoi(doi: string | null | undefined): string | undefined {
  const d = doi?.trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').toLowerCase()
  return d && /^10\.\d{4,9}\/\S+$/.test(d) ? d : undefined
}

// ── Type mapping: the single source of truth for what kind of work this is ─────────────────────────────
const TYPE_MAP: Record<string, PaperType> = {
  'article': 'journal-article', 'journal-article': 'journal-article', 'journal': 'journal-article', 'review': 'journal-article',
  'letter': 'journal-article', 'editorial': 'journal-article', 'erratum': 'journal-article',
  'preprint': 'preprint', 'posted-content': 'preprint',
  'book': 'book', 'monograph': 'book', 'edited-book': 'book', 'reference-book': 'book',
  'book-chapter': 'chapter', 'chapter': 'chapter', 'book-section': 'chapter',
  'proceedings-article': 'conference-paper', 'conference-paper': 'conference-paper', 'conference': 'conference-paper',
  'report': 'report', 'dissertation': 'thesis', 'thesis': 'thesis', 'website': 'webpage', 'webpage': 'webpage',
}

/** Maps a Crossref, OpenAlex or backend item type to a PaperType. Unknown or absent types are 'other'. */
export function mapPaperType(raw: string | null | undefined): PaperType {
  const key = raw?.trim().toLowerCase().replace(/[\s_]+/g, '-') ?? ''
  return TYPE_MAP[key] ?? 'other'
}

/** The item type the CSL layer and the backend use for each PaperType. */
export const CITATION_ITEM_TYPE: Record<PaperType, string> = {
  'journal-article': 'journal', preprint: 'preprint', book: 'book', chapter: 'chapter', 'conference-paper': 'conference',
  report: 'report', thesis: 'thesis', webpage: 'website', other: 'journal',
}

// ── Adapters: each source into a (partial) Paper ────────────────────────────────────────────────────────
export function namesFromStrings(authors: readonly string[]): PaperName[] {
  return referenceAuthorNames({ title: '', authors: authors.map(a => a.trim()).filter(Boolean).join('; ') })
    .map(a => 'family' in a ? { family: a.family, ...(a.given ? { given: a.given } : {}) } : { family: '', literal: a.literal })
}

const compact = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => !blank(v) && !(Array.isArray(v) && v.length === 0))) as T

export function paperFromSearchResult(r: PaperSearchResult): Partial<Paper> {
  return compact({
    title: r.title, authors: namesFromStrings(r.authors), year: r.year, type: mapPaperType(r.workType),
    containerTitle: clean(r.journal), doi: normaliseDoi(r.doi), url: clean(r.url), abstract: clean(r.abstract), citationCount: r.citationCount,
  })
}

export function paperFromDetails(d: PaperDetails): Partial<Paper> {
  return compact({
    title: d.title, authors: namesFromStrings(d.authors.map(a => a.name)), year: d.publicationYear, publicationDate: clean(d.publicationDate),
    type: mapPaperType(d.type), containerTitle: clean(d.source?.name), volume: clean(d.source?.volume), issue: clean(d.source?.issue),
    pages: clean(d.source?.pages), publisher: clean(d.source?.publisher), doi: normaliseDoi(d.doi ?? d.identifiers?.doi),
    url: clean(d.identifiers?.doiUrl) ?? clean(d.fullText?.landingPageUrl), pdfUrl: d.fullText?.canOpenInViewer ? clean(d.fullText.pdfEndpoint) : undefined,
    openAccess: d.openAccess ? { isOpenAccess: d.openAccess.isOpenAccess, status: d.openAccess.status } : undefined,
    abstract: clean(d.abstract), citationCount: d.citationCount,
  })
}

/** A Crossref lookup (ResolvedCitation) or a saved citation (CitationDto). */
export function paperFromCitation(c: Pick<ResolvedCitation | CitationDto, 'itemType' | 'authors' | 'title' | 'publicationYear' | 'journalName' | 'volume' | 'issue' | 'pages' | 'doi' | 'url' | 'publisher'> & { edition?: string | null }): Partial<Paper> {
  return compact({
    title: c.title,
    authors: c.authors.map(a => ({ family: a.lastName, given: [a.firstName, a.middleInitial].filter(Boolean).join(' ') || undefined })),
    year: c.publicationYear ?? undefined, type: mapPaperType(c.itemType), containerTitle: clean(c.journalName), volume: clean(c.volume),
    issue: clean(c.issue), pages: clean(c.pages), publisher: clean(c.publisher), edition: clean(c.edition), doi: normaliseDoi(c.doi), url: clean(c.url),
  })
}

export function paperFromLibraryDocument(d: ResearchDocument): Partial<Paper> {
  return compact({
    title: d.title, authors: namesFromStrings(d.authors), year: d.year, containerTitle: clean(d.journal), doi: normaliseDoi(d.doi),
    abstract: clean(d.abstract), citationCount: d.citationCount,
  })
}

// ── Merge: the most complete value per field, never over a user's own edit ───────────────────────────────
const nameScore = (names: PaperName[]) => names.length * 2 + names.filter(n => n.given && n.given.replace(/[.\s]/g, '').length > 1).length

function preferred<K extends keyof Paper>(key: K, current: Paper[K], incoming: Paper[K]): Paper[K] {
  if (blank(current) || (Array.isArray(current) && current.length === 0)) return incoming
  if (blank(incoming)) return current
  if (key === 'authors') return nameScore(incoming as PaperName[]) > nameScore(current as PaperName[]) ? incoming : current
  if (key === 'title') return isAllCapsTitle(current as string) && !isAllCapsTitle(incoming as string) ? incoming : current
  if (key === 'type') return current === 'other' ? incoming : current
  if (key === 'pages') return /[-–]/.test(String(incoming)) && !/[-–]/.test(String(current)) ? incoming : current
  if (key === 'publicationDate') return String(incoming).length > String(current).length ? incoming : current
  return current
}

/** Fills `base` from `incoming`. Earlier sources win ties; fields in `base.userEdited` are never replaced. */
export function mergePaper(base: Paper, incoming: Partial<Paper>): Paper {
  const next: Paper = { ...base }
  const locked = new Set(base.userEdited ?? [])
  for (const key of Object.keys(incoming) as (keyof Paper)[]) {
    if (key === 'userEdited' || locked.has(key)) continue
    ;(next as unknown as Record<string, unknown>)[key] = preferred(key, base[key], incoming[key] as never)
  }
  return next
}

/** Builds one Paper from any number of partial sources, listed most trusted first. */
export function normalisePaper(...sources: Partial<Paper>[]): Paper {
  const empty: Paper = { title: '', authors: [], type: 'other' }
  return sources.reduce<Paper>((acc, s) => mergePaper(acc, s), empty)
}

// ── Enrichment, cached by DOI ───────────────────────────────────────────────────────────────────────────
export interface EnrichmentSources {
  /** Crossref, through the backend resolver. */
  resolveDoi?: (doi: string) => Promise<Partial<Paper> | null>
  /** The library's canonical record (OpenAlex-backed), by canonical work id. */
  loadDetails?: (workId: string) => Promise<Partial<Paper> | null>
}

const cache = new Map<string, Promise<Partial<Paper>>>()
export const clearEnrichmentCache = () => cache.clear()

/**
 * Fills a paper's gaps from the canonical record and Crossref. Lookups are cached by DOI (or work id when
 * there is none); a failed lookup is dropped from the cache so it can be retried. Never throws: the
 * paper comes back as it was when nothing could be added.
 */
export async function enrichPaperMetadata(paper: Paper, sources: EnrichmentSources, workId?: string): Promise<Paper> {
  const doi = normaliseDoi(paper.doi)
  const key = doi ?? (workId ? `work:${workId}` : null)
  if (!key) return paper
  let pending = cache.get(key)
  if (!pending) {
    pending = (async () => {
      const [details, crossref] = await Promise.all([
        workId && sources.loadDetails ? sources.loadDetails(workId).catch(() => null) : null,
        doi && sources.resolveDoi ? sources.resolveDoi(doi).catch(() => null) : null,
      ])
      // Crossref is the publisher's own record, so it leads for volume, issue, pages and container.
      return normalisePaper(crossref ?? {}, details ?? {})
    })()
    cache.set(key, pending)
    void pending.then(found => { if (!found.title) cache.delete(key) })
  }
  const found = await pending
  return found.title || found.containerTitle ? mergePaper(paper, found) : paper
}
