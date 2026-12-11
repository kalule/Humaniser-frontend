import type { GradingRating, GradingRecord, GradingRunResult, GradingSummary } from '../types/systematicReview'

/** Credits one grading run costs, whatever the number of outcomes. Mirrors the server's CreditCosts.SystematicReviewEvidenceGrading. */
export const GRADING_CREDITS = 8

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** How a rating or a certainty is drawn: a word and a symbol, never a colour alone. */
export interface GradeStyle { label: string; symbol: string; cls: string }

const CHIP = {
  good: 'bg-green-100 text-green-950 border-green-300',
  some: 'bg-amber-100 text-amber-950 border-amber-300',
  bad: 'bg-red-100 text-red-950 border-red-300',
  unsure: 'bg-sky-100 text-sky-950 border-sky-300',
  none: 'bg-slate-100 text-slate-900 border-slate-300',
} as const

const STYLES: Record<string, GradeStyle> = {
  Pending: { label: 'Not graded', symbol: '', cls: CHIP.none },
  NotSerious: { label: 'Not serious', symbol: '+', cls: CHIP.good },
  Serious: { label: 'Serious', symbol: '−', cls: CHIP.some },
  VerySerious: { label: 'Very serious', symbol: '×', cls: CHIP.bad },
  Unclear: { label: 'Unclear', symbol: '?', cls: CHIP.unsure },
  Present: { label: 'Present', symbol: '+', cls: CHIP.good },
  Absent: { label: 'Absent', symbol: '−', cls: CHIP.none },
  High: { label: 'High', symbol: '+', cls: CHIP.good },
  Moderate: { label: 'Moderate', symbol: '−', cls: CHIP.some },
  Low: { label: 'Low', symbol: '×', cls: CHIP.bad },
  VeryLow: { label: 'Very low', symbol: '!', cls: 'bg-red-200 text-red-950 border-red-400' },
}

export const gradeStyle = (value: string): GradeStyle => STYLES[value] ?? STYLES.Pending

/** The choices for setting a rating, in the order they are offered. */
export const DOMAIN_LEVELS = ['NotSerious', 'Serious', 'VerySerious', 'Unclear']
export const UPGRADE_LEVELS = ['Present', 'Absent']

/**
 * H2: the levels a reviewer can choose for a rating. Unclear is a GRADE answer for publication bias only; another domain keeps it on show
 * only while an earlier run's Unclear is still its rating, so the reviewer sees what is there and replaces it.
 */
export function levelsFor(r: GradingRating): string[] {
  if (r.kind !== 'Domain') return UPGRADE_LEVELS
  return r.key === 'PublicationBias' || r.rating === 'Unclear' ? DOMAIN_LEVELS : DOMAIN_LEVELS.filter(l => l !== 'Unclear')
}

export type RatingState = 'pending' | 'edited' | 'ok'

export function ratingState(r: GradingRating): RatingState {
  if (r.rating === 'Pending') return 'pending'
  return r.isManualOverride ? 'edited' : 'ok'
}

/** Where a rating came from, in words. */
export function sourceLabel(r: GradingRating): string {
  switch (r.source) {
    case 'Calculated': return 'Calculated from the study data'
    case 'Model': return 'Rated by the model'
    case 'You': return 'Set by you'
    default: return 'Not rated yet'
  }
}

export const progressLabel = (done: number, total: number) =>
  total > 0 ? `Grading outcome ${Math.min(done + 1, total)} of ${total}` : 'Starting'

export function costLine(readyToRun: number): string {
  if (readyToRun <= 0) return 'Every outcome with evidence has been graded.'
  return `${plural(readyToRun, 'outcome')} to grade. ${GRADING_CREDITS} credits per run.`
}

export function resultSentence(r: GradingRunResult): string {
  if (r.attempted === 0) return r.noEvidence > 0 ? `Nothing to grade: ${plural(r.noEvidence, 'outcome')} had no reported value.` : 'Nothing to grade: every outcome with evidence has been graded.'
  const parts = [`Graded ${plural(r.graded, 'outcome')} of ${r.attempted}`]
  if (r.failed.length > 0) parts.push(`${r.failed.length} could not be graded`)
  if (r.noEvidence > 0) parts.push(`${plural(r.noEvidence, 'outcome')} had no reported value`)
  if (r.cancelled) parts.push('You stopped it early')
  return parts.join('. ') + '.'
}

export function keepEditsSentence(edited: number): string {
  return `You set ${plural(edited, 'rating')} for this outcome. Keep ${edited === 1 ? 'it' : 'them'} and grade the rest again, or replace everything with a fresh grading?`
}

/** The server's reason when it gives one (H3), otherwise the general note. */
export const staleNote = (r: { staleReason?: string | null }) => r.staleReason || STALE_NOTE

export const STALE_NOTE = 'A study value or risk-of-bias rating changed after this was graded, or the model answered Unclear where GRADE needs a judgement. Grade it again to bring it up to date.'
export const NO_EVIDENCE_NOTE = 'No included study reported a value for this outcome, so there is nothing to grade.'

export function checkingProgress(s: GradingSummary): string | null {
  if (!s.ratingsTotal) return null
  return `${s.checked} of ${plural(s.ratingsTotal, 'rating')} checked by you`
}

/** The short text on the stepper. */
export function stepCount(s: GradingSummary): string {
  const outcomes = plural(s.totalOutcomes, 'outcome')
  return s.stale ? `${outcomes} · ${s.stale} to update` : outcomes
}

/** A plain-text Summary of findings: one line per outcome with its certainty and the reasons. */
export function summaryOfFindings(records: GradingRecord[]): string {
  const graded = records.filter(r => !r.noEvidence)
  if (graded.length === 0) return ''
  const lines = ['Outcome | Studies | Certainty | Why']
  for (const r of graded) lines.push(`${r.outcomeName} | ${r.studyCount} | ${gradeStyle(r.overall).label} | ${r.certaintyReason}`)
  return lines.join('\n')
}

/** A sentence for the review's methods section. Null until at least one rating exists. */
export function methodsSentence(s: GradingSummary): string | null {
  if (!s.ratingsTotal) return null
  const model = s.aiModel ? `an AI model (${s.aiModel})` : 'an AI model'
  const sources: string[] = []
  if (s.calculated) sources.push(`${s.calculated} calculated from the studies' risk of bias or the meta-analysis`)
  if (s.byModel) sources.push(`${s.byModel} rated by ${model}`)
  if (s.setByYou) sources.push(`${s.setByYou} set by the reviewer`)
  const start = s.observational ? 'Low for non-randomised evidence, with upgrades considered' : 'High for randomised evidence'
  return `The certainty of the evidence for ${plural(s.totalOutcomes - s.noEvidence, 'outcome')} was rated with the GRADE approach, starting ${start} and `
    + `considering risk of bias, inconsistency, indirectness, imprecision and publication bias. Of ${plural(s.ratingsTotal, 'rating')}, ${sources.join(', ')}. `
    + `The reviewer confirmed or set ${s.checked} of them.`
}
