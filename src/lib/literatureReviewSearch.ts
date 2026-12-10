import type { DiscoveryDatabaseRun, DiscoveryStatus, LiteratureSearchQuery } from '../types/research'
import type { ProviderOutcome } from './literatureReview'

// Pure helpers for the Sources step's database search: one place for every count the screen shows, so the main panel, the
// side panel, the stepper and the header cannot disagree, plus the search log a methods section is written from.

/** A database that has stopped working on this run: it answered (with or without papers) or failed. Failed counts as finished. */
export const isFinishedProvider = (p: Pick<ProviderOutcome, 'state'>) =>
  p.state === 'Results' || p.state === 'NoSearchResults' || p.state === 'ProviderUnavailable'

export interface SearchProgress { finished: number; total: number; failed: number; records: number }

/** "<finished> of <total> finished · <failed> failed · <N> records found". Finished includes the failed ones. */
export function searchProgress(providers: readonly ProviderOutcome[], status: Pick<DiscoveryStatus, 'resultCount'> | null): SearchProgress {
  return {
    finished: providers.filter(isFinishedProvider).length,
    total: providers.length,
    failed: providers.filter(p => p.state === 'ProviderUnavailable').length,
    records: status?.resultCount ?? 0,
  }
}

export const progressLine = (p: SearchProgress) =>
  `${p.finished} of ${p.total || '?'} databases finished · ${p.failed} failed · ${p.records.toLocaleString()} ${p.records === 1 ? 'record' : 'records'} found`

export type SearchPhase = 'idle' | 'running' | 'finished'

export function searchPhase(status: Pick<DiscoveryStatus, 'status'> | null): SearchPhase {
  if (!status || status.status === 'NotStarted') return 'idle'
  return status.status === 'Running' ? 'running' : 'finished'
}

/** Records found, duplicates removed and papers left to screen. Duplicates are derived so found - duplicates always equals to screen. */
export function runSummary(status: Pick<DiscoveryStatus, 'resultCount' | 'uniqueCount'>) {
  const found = status.resultCount
  const toScreen = Math.min(status.uniqueCount, found)
  return { found, duplicates: found - toScreen, toScreen }
}

/**
 * Papers waiting for screening. Only a finished search has a settled figure; while it runs the unique count is not final.
 * A search that stopped with an error still keeps what it found.
 */
export const candidatesToScreen = (status: Pick<DiscoveryStatus, 'status' | 'uniqueCount'> | null) =>
  status && (status.status === 'Completed' || status.status === 'Error') ? status.uniqueCount : 0

/** The label under "Sources" in the stepper and in the header: what the student has, never a stale 0. */
export function sourcesLabel(poolCount: number, status: Pick<DiscoveryStatus, 'status' | 'uniqueCount' | 'resultCount'> | null): string {
  const plural = (n: number, w: string) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`
  if (status?.status === 'Running') return status.resultCount > 0 ? `Searching: ${plural(status.resultCount, 'record')}` : 'Searching'
  if (poolCount > 0) return plural(poolCount, 'source')
  const toScreen = candidatesToScreen(status)
  return toScreen > 0 ? `${toScreen.toLocaleString()} to screen` : '0 sources'
}

/** What the right-hand panel says about the search, or null when there is nothing to say yet. */
export function sidePanelLine(status: Pick<DiscoveryStatus, 'status' | 'uniqueCount' | 'resultCount'> | null): string | null {
  if (!status || status.status === 'NotStarted') return null
  if (status.status === 'Running') {
    return status.resultCount > 0
      ? `${status.resultCount.toLocaleString()} ${status.resultCount === 1 ? 'record' : 'records'} found. They are added to the review after duplicates are removed.`
      : null
  }
  const n = candidatesToScreen(status)
  return n > 0 ? `${n.toLocaleString()} candidate ${n === 1 ? 'paper' : 'papers'} ready to screen` : null
}

/** The cap facts for one database from the stored run, or null when it never hit its limit (then the screen says nothing extra). */
export function capNote(run: DiscoveryDatabaseRun | undefined): { short: string; long: string } | null {
  if (!run || run.callsAtLimit <= 0) return null
  // The limit varies as the cap is shared out, so a range is given when the searches had different limits (F1, review 398a5e8f).
  const low = run.minLimit && run.minLimit > 0 ? Math.min(run.minLimit, run.limit) : run.limit
  const limit = low < run.limit ? `${low}–${run.limit}` : `up to ${run.limit}`
  return {
    short: `Yes: ${limit} per query, reached on ${run.callsAtLimit} of ${run.calls}`,
    long: `Capped at ${low < run.limit ? `between ${low} and ${run.limit}` : run.limit} records per query (reached on ${run.callsAtLimit} of ${run.calls} queries). Not an exhaustive search of this database.`,
  }
}

export const DATABASE_NOTES: Record<string, string> = {
  // The Literature Search page's own search, run as one database of the review (OpenAlex and Semantic Scholar titles and abstracts).
  literaturesearch: 'The Literature Search page’s search: reads your question’s subject and place, ranked by relevance',
  consensus: 'Broad coverage across disciplines, ranked by relevance',
  semanticscholar: 'Large general index with citation counts',
  openalex: 'Open index of scholarly works across all fields',
  arxiv: 'Preprints, mainly physics, maths, computing and quantitative fields',
  pubmed: 'Health and biomedical research',
  scopus: 'Curated multidisciplinary citation database',
  clinicaltrials: 'Registered clinical trials',
}

export interface SearchLogInput {
  question: string
  yearFrom: number | null
  yearTo: number | null
  status: DiscoveryStatus
  providers: readonly ProviderOutcome[]
  queries: readonly Pick<LiteratureSearchQuery, 'queryText' | 'title'>[]
}

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')

/** The stored facts of a search, as a Markdown log a student can keep with the review. Only what is stored; nothing is rounded or inferred. */
export function buildSearchLog({ question, yearFrom, yearTo, status, providers, queries }: SearchLogInput): string {
  const { found, duplicates, toScreen } = runSummary(status)
  const run = status.run
  const ran = status.completedAt ?? run?.startedAt ?? null
  const range = yearFrom || yearTo
    ? `${yearFrom ?? 'any year'} to ${yearTo ?? 'now'} (applied at screening; databases are searched without a date filter)`
    : 'No date limit'
  const failed = providers.filter(p => p.state === 'ProviderUnavailable')
  const lines: string[] = [
    '# Search log',
    '',
    `- Research question: ${question}`,
    `- Date range: ${range}`,
    `- Search ran: ${ran ? new Date(ran).toISOString() : 'not recorded'}`,
    `- Search ended: ${status.stopReason ?? status.status}`,
    `- Queries run: ${run?.queryCount || queries.length}`,
    `- Records found: ${found}`,
    `- Duplicates removed: ${duplicates}`,
    `- Unique records to screen: ${toScreen}`,
    '',
    '## Databases',
    '',
    '| Database | Status | Records found | Result limit per query | Searches at limit | Searches answered |',
    '| --- | --- | --- | --- | --- | --- |',
  ]
  for (const p of providers) {
    const d = run?.databases?.[p.id]
    const state = p.state === 'ProviderUnavailable' ? 'No response (incomplete)'
      : p.state === 'NoSearchResults' ? 'No matching papers'
      : p.state === 'Results' ? 'Answered'
      : p.state === 'Searching' ? 'Still searching' : 'Not searched'
    lines.push(`| ${cell(p.name)} | ${state} | ${p.count} | ${d ? d.limit : 'not recorded'} | ${d ? `${d.callsAtLimit} of ${d.calls}` : 'not recorded'} | ${d ? d.calls : 'not recorded'} |`)
  }
  if (providers.some(p => (run?.databases?.[p.id]?.callsAtLimit ?? 0) > 0)) {
    lines.push('', 'Where searches reached the result limit, more records may exist than were retrieved: the search was not exhaustive for those databases.')
  }
  if (failed.length > 0) lines.push('', `Did not respond (results incomplete): ${failed.map(p => p.name).join(', ')}.`)
  lines.push('', '## Queries', '')
  if (queries.length === 0) lines.push('Not recorded.')
  queries.forEach((q, i) => lines.push(`${i + 1}. ${q.queryText}`))
  return lines.join('\n') + '\n'
}

export const searchLogFileName = (iso: string | null | undefined) => `search-log-${(iso ? new Date(iso) : new Date()).toISOString().slice(0, 10)}.md`

// ── Before a search: how long, and how many records (F2/F4, review 398a5e8f) ───────────────────────────

/** How long a search usually takes, from recent runs when the server has enough of them, else "usually 1–2 minutes". */
export function searchEstimate(typicalSeconds: number | null | undefined): string {
  if (!typicalSeconds || typicalSeconds <= 0) return 'Usually 1–2 minutes'
  if (typicalSeconds < 60) return 'Usually under a minute'
  const minutes = Math.round(typicalSeconds / 60)
  return minutes <= 1 ? 'Usually about a minute' : `Usually about ${minutes} minutes`
}

/**
 * The cap as the Search tab states it before searching: records per database per search when the number of searches is known, else the
 * total. The per-search figure is an even share of the cap, never below the per-call minimum (the server's rule).
 */
export function capLine(o: { cap: number; databases: number; queries: number; minPerCall?: number }): string {
  const total = o.cap.toLocaleString('en-US')
  if (o.databases <= 0 || o.queries <= 0) return `Up to ${total} unique records in total, shared over the databases and search strings.`
  const share = Math.max(o.minPerCall ?? 1, Math.ceil(o.cap / (o.databases * o.queries)))
  const per = Math.min(o.cap, share)
  return `Up to ${per.toLocaleString('en-US')} records per database per search (${total} unique records in total).`
}
