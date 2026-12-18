import type { SearchRunOutcome, SearchRunRow, SystematicReviewDetail } from '../types/systematicReview'
import { yearOf } from './systematicReviewEligibility'

/**
 * What a fetch will do and what the last one did, for the Systematic Review "Fetch papers" step. Mirrors the backend:
 * every search runs on every chosen database (the six defaults when none is chosen, FetchPapersJob.DefaultSources), each search is
 * translated into the database's syntax and paged to exhaustion with no record limit (ReviewSourceSearch.ExhaustiveSources), and
 * the protocol's years are sent with the search.
 */

export const DEFAULT_DATABASES = ['OpenAlex', 'PubMed', 'Semantic Scholar', 'EconBiz', 'CORE', 'ClinicalTrials.gov'] as const
/** Databases searched page by page to the last record. The others take one request; the search log says when it was full. */
export const EXHAUSTIVE_DATABASES: readonly string[] = ['OpenAlex', 'PubMed', 'Semantic Scholar', 'EconBiz', 'CORE']

export interface RunPlan {
  searches: number
  databases: { name: string; exhaustive: boolean }[]
  /** No databases chosen, so the fetch searches the defaults. */
  usingAllDatabases: boolean
  yearsLabel: string
}

export function runPlan(detail: Pick<SystematicReviewDetail, 'searchStrings' | 'protocol'>): RunPlan {
  const searches = detail.searchStrings.filter(s => s.queryText.trim()).length
  const chosen = detail.protocol.databasesSearched
  const names = chosen.length ? chosen : [...DEFAULT_DATABASES]
  const databases = names.map(name => ({ name, exhaustive: EXHAUSTIVE_DATABASES.includes(name) }))
  const from = yearOf(detail.protocol.dateRangeStart)
  const to = yearOf(detail.protocol.dateRangeEnd)
  const yearsLabel = from == null && to == null ? 'Any year' : from != null && to != null ? `${from} to ${to}` : from != null ? `${from} onward` : `Up to ${to}`
  return { searches, databases, usingAllDatabases: chosen.length === 0, yearsLabel }
}

export interface RunSummary {
  found: number
  added: number
  failed: SearchRunRow[]
  /** Searches that could not be fetched to the last record. */
  capped: SearchRunRow[]
  /** Databases searched without failure whose every search returned nothing: a real zero, reported, never named as a source. */
  zeroDatabases: string[]
  ranAt: string | null
}

/** How one search ended: the server's outcome, or the same rule applied to an older response without one. */
export function runOutcome(r: SearchRunRow): SearchRunOutcome {
  if (r.outcome) return r.outcome
  return r.failed ? 'Failed' : r.wasCapped ? 'Capped' : r.hitsReturned > 0 ? 'Complete' : 'NoResults'
}

export function summariseRun(rows: readonly SearchRunRow[] | undefined): RunSummary {
  const list = rows ?? []
  return {
    found: list.reduce((n, r) => n + r.hitsReturned, 0),
    added: list.reduce((n, r) => n + r.recordsAdded, 0),
    failed: list.filter(r => r.failed),
    capped: list.filter(r => r.wasCapped && !r.failed),
    zeroDatabases: [...new Set(list.map(r => r.source))].filter(src => {
      const rows = list.filter(r => r.source === src)
      return rows.some(r => !r.failed) && rows.every(r => r.failed || r.hitsReturned === 0)
    }),
    ranAt: list.length ? list.map(r => r.ranAt).sort().at(-1)! : null,
  }
}

/** "Search 2" for a search id, by its position in the review; null when it no longer exists. */
export function searchLabel(detail: Pick<SystematicReviewDetail, 'searchStrings'>, id: string | null): string | null {
  if (!id) return null
  const i = detail.searchStrings.findIndex(s => s.id === id)
  return i < 0 ? null : `Search ${i + 1}`
}

/** "Search 1 and Search 3" from ids, skipping any that no longer exist. */
export function listSearches(detail: Pick<SystematicReviewDetail, 'searchStrings'>, ids: readonly string[] | undefined): string {
  const labels = (ids ?? []).map(id => searchLabel(detail, id)).filter((x): x is string => !!x)
  if (labels.length <= 1) return labels.join('')
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`
}

/** Minutes since an ISO time, for "started 3 min ago". */
export function minutesSince(iso: string | null | undefined, now = Date.now()): number | null {
  if (!iso) return null
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000))
}
