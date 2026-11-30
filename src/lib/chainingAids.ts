import type { SnowballResult, SnowballRun, SnowballSeed } from '../types/systematicReview'

/**
 * Wording and small calculations for Step 7, Citation Chaining. Pure, so the sentences a student reads (and may paste into a
 * methods section) are tested rather than assembled inline in components.
 */

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Studies one run searches (the server's limit). Selecting more is fine; running again takes the rest. */
export const STUDIES_PER_RUN = 50

const day = (iso: string, month: 'long' | 'short') =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month, year: 'numeric', timeZone: 'UTC' })

/** Papers the protocol's filters removed from what this run added. */
export function removedByFilters(r: SnowballResult): number {
  return r.excludedWithoutAbstract + r.excludedByPublicationDate + r.excludedByCitationThreshold
}

/** Added papers that went on to screening (before any duplicate the run's own check finds among them). */
export function readyToScreen(r: SnowballResult): number {
  return Math.max(0, r.newPapersAdded - removedByFilters(r))
}

/** "Found 212 unique papers: 148 were already in your review and 64 were added." Distinct papers, however many studies reached them. */
export function foundSentence(r: SnowballResult): string {
  const unique = r.uniqueFound ?? r.backwardReferencesFound + r.forwardCitationsFound
  if (unique === 0) return r.sourcePapersProcessed === 0 ? 'No papers were searched.' : 'No papers were found.'
  const already = r.alreadyInReview ?? Math.max(0, unique - r.newPapersAdded)
  const found = `Found ${plural(unique, 'unique paper')}`
  if (already === 0) return `${found}, all new to your review.`
  if (r.newPapersAdded === 0) return `${found}, all already in your review.`
  return `${found}: ${already} ${already === 1 ? 'was' : 'were'} already in your review and ${r.newPapersAdded} ${r.newPapersAdded === 1 ? 'was' : 'were'} added.`
}

/** What happened to the added records: "51 are ready to screen and 13 were removed by your filters." Null when nothing was added. */
export function addedSentence(r: SnowballResult): string | null {
  if (r.newPapersAdded === 0) return null
  const ready = readyToScreen(r)
  const removed = removedByFilters(r)
  const first = `${ready} ${ready === 1 ? 'is' : 'are'} ready to screen`
  return removed > 0 ? `${first} and ${removed} ${removed === 1 ? 'was' : 'were'} removed by your protocol filters.` : `${first}.`
}

/** "3 with no abstract, 2 outside the date range, 1 below the citation threshold". Empty when none were removed. */
export function removalBreakdown(r: SnowballResult): string {
  return [
    r.excludedWithoutAbstract > 0 && `${r.excludedWithoutAbstract} with no abstract`,
    r.excludedByPublicationDate > 0 && `${r.excludedByPublicationDate} outside the date range`,
    r.excludedByCitationThreshold > 0 && `${r.excludedByCitationThreshold} below the citation threshold`,
  ].filter(Boolean).join(', ')
}

/** Why a record was removed, as the student reads it. The server sends the rule's name. */
export function removalReasonLabel(reason: string | null): string {
  switch (reason) {
    case 'No abstract': return 'No abstract'
    case 'Abstract fetch failed': return 'No abstract could be retrieved'
    case 'Publication date': return 'Outside the date range'
    case 'Citation threshold': return 'Below the citation threshold'
    default: return reason ?? 'Removed by a protocol filter'
  }
}

/** A capped list must never read as a complete one. Null when nothing was cut off. */
export function capNote(r: SnowballResult): string | null {
  if (r.backwardTruncatedPapers === 0 && r.forwardTruncatedPapers === 0) return null
  const parts = [
    r.backwardTruncatedPapers > 0 && `${plural(r.backwardTruncatedPapers, 'study', 'studies')} had more references than the ${r.refsPerPaperCap} searched`,
    r.forwardTruncatedPapers > 0 && `${plural(r.forwardTruncatedPapers, 'study', 'studies')} had more citing papers than the ${r.refsPerPaperCap} searched`,
  ].filter(Boolean)
  return `${parts.join(' and ')}. For those, the papers found are a sample of the full list, not all of it.`
}

/** Studies that could not be searched this time. Null when every study was searched. */
export function seedProblemNote(r: SnowballResult): string | null {
  const failed = r.failedSeeds ?? 0
  const missing = r.notFoundSeeds ?? 0
  const parts: string[] = []
  if (failed > 0) parts.push(`${plural(failed, 'study', 'studies')} could not be searched because OpenAlex did not answer. ${failed === 1 ? 'It is' : 'They are'} not marked as searched, so running again tries ${failed === 1 ? 'it' : 'them'} once more.`)
  if (missing > 0) parts.push(`${plural(missing, 'study', 'studies')} ${missing === 1 ? 'is' : 'are'} not in OpenAlex under the DOI on record, so nothing could be found from ${missing === 1 ? 'it' : 'them'}.`)
  if (r.sourcePapersSkippedNoDoi > 0) parts.push(`${plural(r.sourcePapersSkippedNoDoi, 'included study', 'included studies')} ${r.sourcePapersSkippedNoDoi === 1 ? 'has' : 'have'} no DOI on record and cannot be searched.`)
  return parts.length > 0 ? parts.join(' ') : null
}

export function directionLabel(backward: boolean, forward: boolean): string {
  return backward && forward ? 'Backward and forward' : backward ? 'Backward only' : forward ? 'Forward only' : 'No direction'
}

/** Progress while a run is going: "Searching study 12 of 30". */
export function progressLabel(done: number, total: number): string {
  if (total <= 0) return 'Starting the search…'
  return `Searched ${done} of ${plural(total, 'study', 'studies')}`
}

/** The studies a plain "Run" would search: has a DOI and has not been searched. */
export function defaultSeedSelection(seeds: readonly SnowballSeed[]): string[] {
  return seeds.filter(s => s.searchable && !s.chainedAt).map(s => s.paperId)
}

export function seedStatusLabel(seed: SnowballSeed): string {
  if (!seed.searchable) return 'No DOI, cannot be searched'
  return seed.chainedAt ? `Searched ${day(seed.chainedAt, 'short')}` : 'Not searched yet'
}

/** "30 of 80 studies searched · 5 have no DOI". */
export function seedsSummary(seeds: readonly SnowballSeed[]): string {
  const searchable = seeds.filter(s => s.searchable)
  const done = searchable.filter(s => s.chainedAt).length
  const noDoi = seeds.length - searchable.length
  const base = `${done} of ${plural(searchable.length, 'study', 'studies')} searched`
  return noDoi > 0 ? `${base} · ${noDoi} ${noDoi === 1 ? 'has' : 'have'} no DOI` : base
}

/** A sentence for the methods section, from the search log. Runs are newest first, as the server returns them. Null before any run. */
export function methodsSentence(runs: readonly SnowballRun[], studiesSearched: number): string | null {
  const done = runs.filter(r => !r.failed)
  if (done.length === 0) return null
  const first = done[done.length - 1]
  const identified = done.reduce((n, r) => n + r.hitsReturned, 0)
  const added = done.reduce((n, r) => n + r.recordsAdded, 0)
  const capped = done.some(r => r.wasCapped)
  const cap = done.find(r => r.cap != null)?.cap
  return `Backward and forward citation searching of the included studies was carried out in OpenAlex, first on ${day(first.ranAt, 'long')} `
    + `(${plural(done.length, 'run')}). ${plural(studiesSearched, 'included study', 'included studies')} ${studiesSearched === 1 ? 'was' : 'were'} searched, `
    + `identifying ${plural(identified, 'record')}, of which ${added} ${added === 1 ? 'was' : 'were'} new to the review and screened with the other records.`
    + (capped && cap ? ` For some studies only the first ${cap} references or citing papers were searched.` : '')
}
