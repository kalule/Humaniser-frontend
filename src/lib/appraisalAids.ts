import type {
  AppraisalClearImpact, AppraisalRating, AppraisalRecord, AppraisalRunResult, AppraisalSummary, RiskOfBiasTool,
} from '../types/systematicReview'
import { APPRAISAL_TOOLS } from './appraisalTools'

/** Credits one assessment run costs, whatever the number of studies it reads. Mirrors the server's CreditCosts. */
export const APPRAISAL_CREDITS = 8

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export type RatingState = 'pending' | 'edited' | 'check' | 'ok'

/** What a rating shows. The reviewer's own choice wins over everything the model said. */
export function ratingState(r: AppraisalRating | undefined): RatingState {
  if (!r || r.rating === 'Pending') return 'pending'
  if (r.isManualOverride) return 'edited'
  if (r.quoteVerified === false && !r.checkedAt) return 'check'
  return 'ok'
}

export function ratingNote(state: RatingState, r: AppraisalRating | undefined): string {
  if (state === 'edited') return 'Set by you'
  if (state === 'check') return r?.supportingQuote ? 'Quote not found in the text. Check this rating.' : 'No quote supports the most favourable rating. Check it.'
  if (state === 'pending') return 'Not assessed yet'
  return ''
}

/** Whether the model read the full text or only the abstract for this rating (a rating the reviewer set has no such basis). */
export function ratingBasis(r: AppraisalRating): 'full-text' | 'abstract' | 'reviewer' | 'none' {
  if (r.isManualOverride) return 'reviewer'
  if (r.readFromFullText === true) return 'full-text'
  if (r.readFromFullText === false) return 'abstract'
  return 'none'
}

/** The text a study was assessed on, when its ratings agree. */
export function recordBasis(rec: AppraisalRecord): 'full-text' | 'abstract' | 'none' {
  const bases = new Set(rec.ratings.map(ratingBasis).filter(b => b === 'full-text' || b === 'abstract'))
  return bases.size === 1 ? ([...bases][0] as 'full-text' | 'abstract') : 'none'
}

export const basisLabel = (b: 'full-text' | 'abstract' | 'none') =>
  b === 'full-text' ? 'Full text' : b === 'abstract' ? 'From the abstract' : 'Not read yet'

export const progressLabel = (done: number, total: number) =>
  total > 0 ? `Assessing study ${Math.min(done + 1, total)} of ${total}` : 'Starting'

export function costLine(readyToRun: number): string {
  if (readyToRun <= 0) return 'Every study that can be read has been assessed.'
  return `${plural(readyToRun, 'study', 'studies')} to assess. ${APPRAISAL_CREDITS} credits per run.`
}

export function resultSentence(r: AppraisalRunResult): string {
  if (r.attempted === 0) return 'Nothing to assess: every study that can be read has been assessed.'
  const parts = [`Assessed ${plural(r.assessed, 'study', 'studies')} of ${r.attempted}`]
  if (r.failed.length > 0) parts.push(`${r.failed.length} could not be assessed`)
  if (r.noText > 0) parts.push(`${plural(r.noText, 'study', 'studies')} had no text`)
  if (r.cancelled) parts.push('You stopped it early')
  return parts.join('. ') + '.'
}

export function truncationNote(truncated: number): string | null {
  return truncated > 0
    ? `${plural(truncated, 'study', 'studies')} ${truncated === 1 ? 'is' : 'are'} longer than the model reads. Only the sections that matter for bias were used, so check the ratings against the full text.`
    : null
}

/** What changing the tool (which deletes every rating) takes with it. */
export function clearWarning(i: AppraisalClearImpact): string {
  if (i.ratings === 0) return 'No ratings have been made yet, so nothing is lost.'
  const what = `${plural(i.ratings, 'rating')} for ${plural(i.studies, 'study', 'studies')}${i.edited > 0 ? ` (${i.edited} you set yourself)` : ''}`
  const grade = i.gradeAssessments > 0 ? ` Evidence Grading's ${plural(i.gradeAssessments, 'risk of bias rating')} used them and will need to be done again.` : ''
  return `This deletes ${what}.${grade} It can't be undone.`
}

export function keepEditsSentence(edited: number): string {
  return `You set ${plural(edited, 'rating')} for this study. Keep ${edited === 1 ? 'it' : 'them'} and assess the rest again, or replace everything with a fresh assessment?`
}

export function checkingProgress(s: AppraisalSummary): string | null {
  if (!s.ratingsTotal) return null
  const parts = [`${s.checked} of ${plural(s.ratingsTotal, 'rating')} checked by you`]
  if (s.toCheck) parts.push(`${s.toCheck} with no supporting quote in the text`)
  return parts.join(' · ')
}

/** A sentence for the review's methods section. Null until at least one rating exists. */
export function methodsSentence(s: AppraisalSummary, tool: RiskOfBiasTool): string | null {
  if (!s.ratingsTotal) return null
  const t = APPRAISAL_TOOLS[tool]
  const model = s.aiModel ? `an AI model (${s.aiModel})` : 'an AI model'
  const from: string[] = []
  if (s.fromFullText) from.push(`the full text of ${plural(s.fromFullText, 'study', 'studies')}`)
  if (s.fromAbstract) from.push(`the abstract of ${plural(s.fromAbstract, 'study', 'studies')}`)
  const source = from.length ? `, reading ${from.join(' and ')}` : ''
  const pct = Math.round((s.edited / s.ratingsTotal) * 100)
  const high = tool === 'RobinsI' ? (s.levels.Serious ?? 0) + (s.levels.Critical ?? 0)
    : tool === 'RobinsE' ? (s.levels.High ?? 0) + (s.levels.VeryHigh ?? 0) : s.levels.High ?? 0
  const highText = tool === 'RobinsI' ? 'serious or critical' : tool === 'RobinsE' ? 'high or very high' : 'high'
  return `Risk of bias was assessed with ${t.name} (${plural(t.domains, 'domain')}) by ${model}${source}. `
    + `The reviewer confirmed or set ${s.checked} of ${plural(s.ratingsTotal, 'domain rating')}; ${s.edited} (${pct}%) were changed by hand. `
    + `${plural(high, 'study', 'studies')} ${high === 1 ? 'was' : 'were'} at ${highText} risk overall.`
}

/** The short text on the stepper. */
export function stepCount(s: AppraisalSummary): string {
  return s.toCheck ? `${s.assessed} assessed · ${s.toCheck} to check` : `${s.assessed} assessed`
}
