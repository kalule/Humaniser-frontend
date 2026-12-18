import type { SystematicReviewDetail } from '../types/systematicReview'
import { stepCount } from './extractionAids'
import { stepCount as appraisalStepCount } from './appraisalAids'
import { stepCount as gradingStepCount } from './gradingAids'
import { stepCount as writeStepCount } from './writeSlrAids'
import { computeStepStaleness } from './reviewStaleness'
import { validateYearRange, yearOf } from './systematicReviewEligibility'
import { validateQuery } from './searchQuery'

/**
 * The Systematic Review pipeline: its steps, what each one says about itself in the stepper, and why "Next" is unavailable.
 *
 * Before 2026-11-29 a step's tick was positional (every step above the current one read as done), so "Deduplication & filters"
 * said "Ready to run" before a single paper existed. Each step now derives its state from the review's data:
 * - locked: a step it depends on has not produced anything yet (the reason names the missing input);
 * - complete: its output exists and nothing in it is still waiting;
 * - in-progress: some output exists, or work is still pending;
 * - not-started: none of the above.
 */

export type StepId =
  | 'eligibility' | 'search-strings' | 'fetch-papers' | 'dedup'
  | 'screening-ta' | 'screening-ft' | 'snowball' | 'extraction'
  | 'risk-of-bias' | 'evidence-grading' | 'write-slr'

export type StepStateKind = 'not-started' | 'in-progress' | 'complete' | 'locked'

export interface StepState {
  state: StepStateKind
  /** Why the step is locked. Set only when state is 'locked'. */
  reason?: string
  /** Short count line for the stepper ("5 criteria", "Needs papers"). */
  count: string
}

export const PIPELINE_STEPS: readonly { id: StepId; label: string }[] = [
  { id: 'eligibility',      label: 'Eligibility Criteria' },
  { id: 'search-strings',   label: 'Form Search Strings' },
  { id: 'fetch-papers',     label: 'Fetch Papers' },
  { id: 'dedup',            label: 'Deduplication & filters' },
  { id: 'screening-ta',     label: 'Title and abstract screening' },
  { id: 'screening-ft',     label: 'Full text screening' },
  { id: 'snowball',         label: 'Citation Chaining' },
  { id: 'extraction',       label: 'Data Extraction' },
  { id: 'risk-of-bias',     label: 'Risk of bias assessment' },
  { id: 'evidence-grading', label: 'Evidence Grading' },
  { id: 'write-slr',        label: 'Write SLR' },
]

export const isStepId = (value: string | null): value is StepId => PIPELINE_STEPS.some(s => s.id === value)

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

const hasQuery = (d: SystematicReviewDetail) => d.searchStrings.some(s => s.queryText.trim().length > 0)

/** Nothing is waiting for a decision, or screening was stopped on purpose (recorded reason and rule) and the rest stays unscreened. */
const settled = (s: { pending: number; stopped?: boolean }) => s.pending === 0 || !!s.stopped

function taResolved(d: SystematicReviewDetail): boolean {
  return !!d.screeningSummary && settled(d.screeningSummary)
}

export function stepState(id: StepId, d: SystematicReviewDetail): StepState {
  const staleness = computeStepStaleness(d)
  const lock = (reason: string): StepState => ({ state: 'locked', reason, count: reason })
  switch (id) {
    case 'eligibility': {
      const count = plural(d.criteria.length, 'criterion', 'criteria')
      const sources = d.protocol.databasesSearched.length
      if (d.criteria.length > 0 && sources > 0) return { state: 'complete', count }
      if (d.criteria.length > 0 || sources > 0) return { state: 'in-progress', count }
      return { state: 'not-started', count }
    }
    case 'search-strings': {
      const runnable = d.searchStrings.filter(s => s.queryText.trim()).length
      // Every search is run to exhaustion (no per-search or per-review record cap), so the step only counts the searches.
      const count = plural(runnable > 0 ? runnable : d.searchStrings.length, 'search', 'searches')
      if (d.criteria.length === 0 && d.searchStrings.length === 0) return lock('Needs criteria')
      if (hasQuery(d)) return { state: 'complete', count }
      return { state: d.searchStrings.length > 0 ? 'in-progress' : 'not-started', count }
    }
    case 'fetch-papers': {
      if (!hasQuery(d) && (d.paperCount ?? 0) === 0) return lock('Needs search strings')
      const count = `${d.paperCount ?? 0} fetched`
      return { state: (d.paperCount ?? 0) > 0 ? 'complete' : 'not-started', count }
    }
    case 'dedup': {
      if ((d.paperCount ?? 0) === 0) return lock('Needs papers')
      const run = d.latestDedupeRun
      if (!run) return { state: 'not-started', count: 'Not run yet' }
      const removed = run.duplicatesRemovedByDoi + run.duplicatesRemovedByTitle + run.excludedWithoutAbstract
        + run.excludedByPublicationDate + (run.excludedByLanguage ?? 0) + run.excludedByCitationThreshold
      const count = `${run.readyForScreeningCount} ready · ${removed} removed`
        + (staleness.dedupPending > 0 ? ` · ${staleness.dedupPending} new since` : '')
      return { state: staleness.dedupPending > 0 ? 'in-progress' : 'complete', count }
    }
    case 'screening-ta': {
      if (!d.latestDedupeRun) return lock('Needs deduplication')
      const s = d.screeningSummary
      if (!s) return { state: 'not-started', count: 'Not started' }
      // One phrase everywhere: what is undecided first, then the decided counts. "Manual" and "still screening" were jargon.
      const decided = `${s.included} included · ${s.excluded} excluded` + (s.needsManualReview > 0 ? ` · ${s.needsManualReview} to review` : '')
      let count = s.stopped ? `Stopped with ${s.pending} unscreened · ${decided}` : s.pending > 0 ? `${s.pending} undecided · ${decided}` : decided
      if (staleness.screeningPending > 0) count += ` · ${staleness.screeningPending} unscreened`
      return { state: (s.pending > 0 && !s.stopped) || s.needsManualReview > 0 || staleness.screeningPending > 0 ? 'in-progress' : 'complete', count }
    }
    case 'screening-ft': {
      if (!taResolved(d)) return lock('Needs title and abstract screening')
      const s = d.fullTextScreeningSummary
      if (!s) {
        // Nothing passed title and abstract screening, so there is genuinely nothing to read in full.
        if (d.screeningSummary!.included === 0) return { state: 'complete', count: 'Nothing to screen' }
        return { state: 'not-started', count: 'Not started' }
      }
      return { state: s.pending > 0 && !s.stopped ? 'in-progress' : 'complete', count: s.stopped ? `Stopped with ${s.pending} unassessed · ${s.included} confirmed` : `${s.included} confirmed` }
    }
    case 'snowball': {
      const s = d.fullTextScreeningSummary
      if (!s) return lock('Needs full text screening')
      // Optional: "Skipped" is a real answer, and a search that has begun is finished once every study that can be searched has been.
      if (d.snowballSkipped) return { state: 'complete', count: 'Skipped' }
      const sn = d.snowball
      if (!sn || sn.chained === 0) return { state: 'not-started', count: `Optional · ${plural(sn?.seeds ?? s.included, 'paper')} to seed` }
      // Records chaining added wait in title and abstract screening; the footer says so, so moving on is a choice, not an oversight.
      const waiting = staleness.screeningPending > 0 ? ` · ${staleness.screeningPending} new to screen` : ''
      const count = `${sn.chained} of ${plural(sn.seeds, 'study', 'studies')} searched · ${sn.recordsAdded} added${waiting}`
      return { state: sn.chained < sn.seeds ? 'in-progress' : 'complete', count }
    }
    case 'extraction': {
      if (!d.fullTextScreeningSummary) return lock('Needs full text screening')
      if (d.extractionSkipped) return { state: 'complete', count: 'Skipped' }
      const s = d.extractionSummary
      if (!s) return { state: 'not-started', count: '0 extracted' }
      const done = s.total > 0 && s.extracted + s.noUsableText >= s.total
      return { state: done ? 'complete' : s.extracted > 0 ? 'in-progress' : 'not-started', count: stepCount(s) }
    }
    case 'risk-of-bias': {
      if (!d.fullTextScreeningSummary) return lock('Needs full text screening')
      if (d.riskOfBiasSkipped) return { state: 'complete', count: 'Skipped' }
      // The counts for the tool the review uses. riskOfBiasSummary is the RoB 2 table only, so a ROBINS-I review never finished on it.
      const s = d.appraisalSummary ?? d.riskOfBiasSummary
      if (!s) return { state: 'not-started', count: '0 assessed' }
      const assessed = s.total - s.pending
      const count = d.appraisalSummary ? appraisalStepCount(d.appraisalSummary) : `${assessed} assessed`
      return { state: s.pending <= s.noUsableText ? 'complete' : assessed > 0 ? 'in-progress' : 'not-started', count }
    }
    case 'evidence-grading': {
      if (!d.fullTextScreeningSummary) return lock('Needs full text screening')
      if (d.evidenceGradingSkipped) return { state: 'complete', count: 'Skipped' }
      // Outcomes no study reported on can never be graded, so they do not hold the step open (the step says why).
      const g = d.gradingSummary
      if (g) {
        // When no outcome has any study evidence (for example no study is included yet), nothing has been graded: that is not "complete".
        const graded = g.veryLow + g.low + g.moderate + g.high
        if (graded === 0 && g.pending <= g.noEvidence) {
          const ft = d.fullTextScreeningSummary
          if (ft.included === 0 && settled(ft)) return { state: 'complete', count: 'Nothing to grade' }
          return { state: 'not-started', count: `${plural(g.totalOutcomes, 'outcome')} · no study evidence yet` }
        }
        return { state: g.pending > g.noEvidence ? 'in-progress' : 'complete', count: gradingStepCount(g) }
      }
      const s = d.evidenceGradingSummary
      if (!s) return { state: 'not-started', count: '0 outcomes' }
      return { state: s.pending > 0 ? 'in-progress' : 'complete', count: plural(s.totalOutcomes, 'outcome') }
    }
    case 'write-slr': {
      if (!d.fullTextScreeningSummary) return lock('Needs full text screening')
      // The manuscript's own status: it is finished only when every section exists and the review has not changed since it was written.
      const m = d.manuscriptStatus
      if (m) {
        if (m.generating) return { state: 'in-progress', count: writeStepCount(m) }
        if (m.sections === 0) return { state: 'not-started', count: writeStepCount(m) }
        return { state: m.sections >= m.expectedSections && m.staleCount === 0 ? 'complete' : 'in-progress', count: writeStepCount(m) }
      }
      if (!d.manuscript) return { state: 'not-started', count: 'Draft pending' }
      return { state: 'in-progress', count: `${plural(d.manuscript.sections.length, 'section')} drafted` }
    }
  }
}

/**
 * Why "Next" is unavailable on this step, or null when the student may continue. Same rules the header button used before the
 * footer existed, plus the source and year checks the Eligibility step now needs.
 */
export function nextBlockedReason(id: StepId, d: SystematicReviewDetail): string | null {
  switch (id) {
    case 'eligibility': {
      if (d.criteria.length === 0) return 'Add at least one criterion to continue.'
      if (d.protocol.databasesSearched.length === 0) return 'Choose at least one source to search.'
      const years = validateYearRange(yearOf(d.protocol.dateRangeStart), yearOf(d.protocol.dateRangeEnd))
      return years
    }
    case 'search-strings': {
      if (!hasQuery(d)) return 'Add a search to continue.'
      const broken = d.searchStrings.findIndex(s => s.queryText.trim() && validateQuery(s.queryText).errors.length > 0)
      return broken >= 0 ? `Search ${broken + 1}: ${validateQuery(d.searchStrings[broken].queryText).errors[0]}` : null
    }
    case 'fetch-papers':
      return (d.paperCount || 0) > 0 ? null : 'Fetch papers to continue.'
    case 'dedup':
      return d.latestDedupeRun ? null : 'Run deduplication to continue.'
    case 'screening-ta': {
      const s = d.screeningSummary
      if (!s) return 'Run title and abstract screening to continue.'
      return settled(s) ? null : `${plural(s.pending, 'record')} undecided.`
    }
    case 'screening-ft': {
      const s = d.fullTextScreeningSummary
      if (s) return settled(s) ? null : `${plural(s.pending, 'record')} still need a full text decision.`
      // No full-text summary: either title/abstract screening hasn't resolved yet, or it resolved with nothing included, in which
      // case there is nothing to read in full and the student must not be trapped here.
      if (!d.screeningSummary || !settled(d.screeningSummary) || d.screeningSummary.included > 0) return 'Run full text screening to continue.'
      return null
    }
    case 'extraction': {
      if (d.extractionVariables.length === 0 || d.extractionSkipped) return null
      const s = d.extractionSummary
      // Papers with no readable text can never be extracted, so they must not hold the step open.
      if (!s || s.extracted + s.noUsableText < s.total) return 'Finish extracting the included studies to continue.'
      return null
    }
    case 'risk-of-bias': {
      const s = d.appraisalSummary ?? d.riskOfBiasSummary
      return !d.riskOfBiasSkipped && !!s && s.pending > s.noUsableText ? 'Finish assessing the included studies to continue.' : null
    }
    case 'evidence-grading': {
      const g = d.gradingSummary
      if (g) return !d.evidenceGradingSkipped && g.pending > g.noEvidence ? 'Finish grading the outcomes to continue.' : null
      const s = d.evidenceGradingSummary
      return !d.evidenceGradingSkipped && !!s && s.pending > 0 ? 'Finish grading the outcomes to continue.' : null
    }
    default:
      return null
  }
}
