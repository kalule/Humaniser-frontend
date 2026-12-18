import type { DedupeRun, ReviewProtocol } from '../types/systematicReview'
import { yearOf } from './systematicReviewEligibility'

/**
 * The Deduplication & filters result in PRISMA order: records fetched, duplicates removed, records removed by automation
 * (the protocol's filters), records ready for screening. Each removal line names the list it opens.
 */

export type DedupList = 'duplicates' | 'excluded' | 'ready'

export interface SummaryLine { key: string; label: string; count: number; list?: DedupList }

export interface DedupSummary {
  fetched: number
  duplicates: SummaryLine[]
  automation: SummaryLine[]
  ready: number
  /** Records excluded only because their abstract could not be downloaded; fetching again can recover them. */
  abstractFetchFailed: number
}

export function dedupSummary(run: DedupeRun): DedupSummary {
  const failed = Math.min(run.abstractFetchFailed ?? 0, run.excludedWithoutAbstract)
  return {
    fetched: run.fetchedRecordCount,
    duplicates: [
      { key: 'id', label: 'Same DOI, PubMed ID or OpenAlex ID', count: run.duplicatesRemovedByDoi, list: 'duplicates' },
      { key: 'title', label: 'Near-identical title', count: run.duplicatesRemovedByTitle, list: 'duplicates' },
    ],
    automation: [
      { key: 'no-abstract', label: 'No abstract (abstract required)', count: run.excludedWithoutAbstract - failed, list: 'excluded' },
      { key: 'abstract-failed', label: "Abstract couldn't be downloaded", count: failed, list: 'excluded' },
      { key: 'date', label: 'Outside the publication years', count: run.excludedByPublicationDate, list: 'excluded' },
      { key: 'language', label: 'Outside the language filter', count: run.excludedByLanguage ?? 0, list: 'excluded' },
      { key: 'citations', label: 'Below the minimum citations', count: run.excludedByCitationThreshold, list: 'excluded' },
    ].filter(l => l.count > 0 || l.key === 'no-abstract' && run.filterAbstractRequired) as SummaryLine[],
    ready: run.readyForScreeningCount,
    abstractFetchFailed: failed,
  }
}

export const removedTotal = (s: DedupSummary) =>
  s.duplicates.reduce((n, l) => n + l.count, 0) + s.automation.reduce((n, l) => n + l.count, 0)

/** Whether the protocol's filters differ from the ones the run applied. Years compared as years, since only years are used. */
export function filtersChanged(run: DedupeRun, protocol: ReviewProtocol): boolean {
  return yearOf(run.filterDateRangeStart) !== yearOf(protocol.dateRangeStart)
    || yearOf(run.filterDateRangeEnd) !== yearOf(protocol.dateRangeEnd)
    || run.filterMinCitations !== protocol.minCitations
    || run.filterAbstractRequired !== protocol.abstractRequired
    || (run.filterLanguage ?? null) !== (protocol.language ?? null)
}

const DUPLICATE_REASON: Record<string, string> = {
  'DOI match': 'Same DOI',
  'PubMed ID match': 'Same PubMed ID',
  'OpenAlex ID match': 'Same OpenAlex ID',
  'Title match': 'Near-identical title',
}
const EXCLUSION_REASON: Record<string, string> = {
  'No abstract': 'No abstract',
  'Abstract fetch failed': "Abstract couldn't be downloaded",
  'Language': 'Outside the language filter',
  'Publication date': 'Outside the publication years',
  'Citation threshold': 'Below the minimum citations',
}

export const duplicateReasonLabel = (r: string | null | undefined) => (r ? DUPLICATE_REASON[r] ?? r : 'Duplicate')
export const exclusionReasonLabel = (r: string | null | undefined) => (r ? EXCLUSION_REASON[r] ?? r : 'Removed by a filter')
export const isTitleMatch = (r: string | null | undefined) => r === 'Title match'
