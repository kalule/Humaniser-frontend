import type { SearchRunOutcome, SearchRunRow, SystematicReviewDetail } from '../types/systematicReview'
import { MAX_TOTAL_RECORDS, effectiveSearchCaps } from './searchQuery'
import { yearOf } from './systematicReviewEligibility'

/**
 * What a fetch will do and what the last one did, for the Systematic Review "Fetch papers" step. Mirrors the backend:
 * every search runs on every chosen database (all six when none is chosen, FetchPapersJob.DefaultSources), each database returns
 * at most its cap per search (ReviewSourceSearch.CapFor), and the protocol's years are sent with the search.
 */

export const ALL_DATABASES = ['PubMed', 'OpenAlex', 'arXiv', 'Semantic Scholar', 'ClinicalTrials.gov', 'Scopus'] as const

export const capFor = (source: string) => (source === 'Semantic Scholar' ? 100 : 150)

export interface RunPlan {
  searches: number
  databases: { name: string; cap: number }[]
  /** No databases chosen, so the fetch searches all six. */
  usingAllDatabases: boolean
  yearsLabel: string
  maxRecords: number
  isBudgetSplit: boolean
  effectivePerSearch: number
}

export function runPlan(detail: Pick<SystematicReviewDetail, 'searchStrings' | 'protocol'>): RunPlan {
  const searches = detail.searchStrings.filter(s => s.queryText.trim()).length
  const chosen = detail.protocol.databasesSearched
  const names = chosen.length ? chosen : [...ALL_DATABASES]
  const caps = effectiveSearchCaps(detail.searchStrings)
  const perSearch = caps.isSplit ? caps.evenCap : (caps.perString.values().next().value ?? 150)
  const databases = names.map(name => ({ name, cap: name === 'Semantic Scholar' ? Math.min(100, perSearch) : perSearch }))
  const from = yearOf(detail.protocol.dateRangeStart)
  const to = yearOf(detail.protocol.dateRangeEnd)
  const yearsLabel = from == null && to == null ? 'Any year' : from != null && to != null ? `${from} to ${to}` : from != null ? `${from} onward` : `Up to ${to}`
  return {
    searches,
    databases,
    usingAllDatabases: chosen.length === 0,
    yearsLabel,
    maxRecords: Math.min(MAX_TOTAL_RECORDS, caps.effectiveMax),
    isBudgetSplit: caps.isSplit,
    effectivePerSearch: perSearch,
  }
}

export interface RunSummary {
  found: number
  added: number
  failed: SearchRunRow[]
  capped: SearchRunRow[]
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
