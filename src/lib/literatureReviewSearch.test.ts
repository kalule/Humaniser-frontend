import { describe, expect, it } from 'vitest'
import {
  buildSearchLog, candidatesToScreen, capNote, progressLine, runSummary, searchPhase, searchProgress, searchLogFileName, sidePanelLine, sourcesLabel,
} from './literatureReviewSearch'
import type { ProviderOutcome } from './literatureReview'
import type { DiscoveryStatus } from '../types/research'

const provider = (id: string, state: ProviderOutcome['state'], count = 0): ProviderOutcome => ({ id, name: id, state, count, message: '' })
const status = (extra: Partial<DiscoveryStatus> = {}): DiscoveryStatus => ({
  status: 'Completed', stageIndex: 5, statusMessage: '', liveActivityMessage: '', progressPct: 100, resultCount: 444, duplicateCount: 47, uniqueCount: 397,
  likelyRelevantCount: 300, coveragePct: 75, sourceCounts: {}, stopReason: 'Completed all queries and databases', failedSources: [], completedAt: '2026-11-29T08:00:00Z', ...extra,
})

describe('search progress', () => {
  it('counts a failed database as finished, so three answers plus one failure plus one still running is 4 of 5', () => {
    const p = searchProgress([provider('a', 'Results', 24), provider('b', 'Results', 24), provider('c', 'NoSearchResults'), provider('d', 'ProviderUnavailable'), provider('e', 'Searching')], { resultCount: 72 })
    expect(p).toEqual({ finished: 4, total: 5, failed: 1, records: 72 })
    expect(progressLine(p)).toBe('4 of 5 databases finished · 1 failed · 72 records found')
  })
  it('reads phase from the server status', () => {
    expect(searchPhase(null)).toBe('idle')
    expect(searchPhase(status({ status: 'NotStarted' }))).toBe('idle')
    expect(searchPhase(status({ status: 'Running' }))).toBe('running')
    expect(searchPhase(status({ status: 'Error' }))).toBe('finished')
  })
})

describe('one set of counts', () => {
  it('found minus duplicates always equals the number to screen', () => {
    expect(runSummary(status())).toEqual({ found: 444, duplicates: 47, toScreen: 397 })
    // A stored duplicate count that does not reconcile never reaches the screen: it is derived.
    const s = runSummary(status({ duplicateCount: 50 }))
    expect(s.found - s.duplicates).toBe(s.toScreen)
  })

  it('the stepper and header never say 0 or "Setting scope" when records or candidates exist', () => {
    expect(sourcesLabel(0, null)).toBe('0 sources')
    expect(sourcesLabel(0, status({ status: 'NotStarted', resultCount: 0, uniqueCount: 0 }))).toBe('0 sources')
    expect(sourcesLabel(0, status({ status: 'Running', resultCount: 72, uniqueCount: 0 }))).toBe('Searching: 72 records')
    expect(sourcesLabel(0, status())).toBe('397 to screen')
    expect(sourcesLabel(12, status())).toBe('12 sources')
    expect(sourcesLabel(1, null)).toBe('1 source')
    expect(sourcesLabel(0, status())).not.toMatch(/Setting scope/)
  })

  it('the side panel never shows "0 papers found" while records exist', () => {
    expect(sidePanelLine(null)).toBeNull()
    expect(sidePanelLine(status({ status: 'Running', resultCount: 72, uniqueCount: 0 }))).toBe('72 records found. They are added to the review after duplicates are removed.')
    expect(sidePanelLine(status({ status: 'Running', resultCount: 0 }))).toBeNull()
    expect(sidePanelLine(status())).toBe('397 candidate papers ready to screen')
    expect(candidatesToScreen(status({ status: 'Running' }))).toBe(0)
  })
})

describe('result cap', () => {
  it('says something only for a database that returned its whole limit', () => {
    expect(capNote(undefined)).toBeNull()
    expect(capNote({ limit: 16, calls: 9, callsAtLimit: 0 })).toBeNull()
    const n = capNote({ limit: 16, calls: 9, callsAtLimit: 9 })
    expect(n?.short).toBe('Yes: up to 16 per query, reached on 9 of 9')
    expect(n?.long).toContain('Not an exhaustive search')
  })
})

describe('search log', () => {
  const providers = [provider('consensus', 'ProviderUnavailable'), provider('openalex', 'Results', 148), provider('arxiv', 'NoSearchResults')]
  const run = { startedAt: '2026-11-29T07:58:00Z', queryCount: 9, candidateCap: 500, databases: { openalex: { limit: 16, calls: 9, callsAtLimit: 9 }, arxiv: { limit: 16, calls: 9, callsAtLimit: 0 } } }
  const log = buildSearchLog({
    question: 'How do leadership styles relate to productivity?', yearFrom: 2015, yearTo: 2026, status: status({ run }), providers,
    queries: [{ title: 'Core', queryText: '("leadership style") AND (productivity)' }],
  })

  it('carries the queries, per-database counts, caps, duplicates, run date and failures exactly as stored', () => {
    expect(log).toContain('("leadership style") AND (productivity)')
    expect(log).toContain('- Records found: 444')
    expect(log).toContain('- Duplicates removed: 47')
    expect(log).toContain('- Unique records to screen: 397')
    expect(log).toContain('- Search ran: 2026-11-29T08:00:00.000Z')
    expect(log).toContain('- Queries run: 9')
    expect(log).toContain('| openalex | Answered | 148 | 16 | 9 of 9 | 9 |')
    expect(log).toContain('| arxiv | No matching papers | 0 | 16 | 0 of 9 | 9 |')
    expect(log).toContain('| consensus | No response (incomplete) | 0 | not recorded | not recorded | not recorded |')
    expect(log).toContain('Did not respond (results incomplete): consensus.')
    expect(log).toContain('the search was not exhaustive')
  })

  it('says nothing about a cap when none was reached and "not recorded" when the run predates run metadata', () => {
    const none = buildSearchLog({ question: 'q', yearFrom: null, yearTo: null, status: status({ run: { ...run, databases: { openalex: { limit: 16, calls: 9, callsAtLimit: 0 } } } }), providers: [provider('openalex', 'Results', 5)], queries: [] })
    expect(none).not.toContain('not exhaustive')
    expect(none).toContain('No date limit')
    const old = buildSearchLog({ question: 'q', yearFrom: null, yearTo: null, status: status(), providers: [provider('openalex', 'Results', 5)], queries: [] })
    expect(old).toContain('not recorded')
    expect(old).not.toContain('not exhaustive')
  })

  it('names the file by run date', () => {
    expect(searchLogFileName('2026-11-29T08:00:00Z')).toBe('search-log-2026-11-29.md')
  })
})
