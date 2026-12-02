import type {
  ExtractedValueItem, ExtractionRecord, ExtractionRunResult, ExtractionSummary, ExtractionVariable, ExtractionVariableImpact,
} from '../types/systematicReview'

/** Credits one extraction run costs, whatever the number of studies it reads. Mirrors the server's CreditCosts.SystematicReviewExtraction. */
export const EXTRACTION_CREDITS = 8

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export type CellState = 'pending' | 'edited' | 'check' | 'not-reported' | 'ok'

/** What a cell shows. Order matters: the reviewer's own entry wins over everything the model said. */
export function cellState(v: ExtractedValueItem | undefined): CellState {
  if (!v) return 'pending'
  if (v.isManualOverride) return 'edited'
  if (!v.attempted) return 'pending'
  if (v.value === null || v.value === '') return 'not-reported'
  if (v.quoteVerified === false && !v.checkedAt) return 'check'
  return 'ok'
}

export function cellLabel(state: CellState): string {
  switch (state) {
    case 'pending': return 'Not read yet'
    case 'edited': return 'Edited by you'
    case 'check': return 'Quote not found in the text. Check this value.'
    case 'not-reported': return 'Not reported'
    default: return ''
  }
}

/** The text a study was read from: its full text, only its abstract, or nothing at all. */
export type TextBasis = 'full-text' | 'abstract' | 'none'

export function textBasis(r: Pick<ExtractionRecord, 'fullTextStatus' | 'useAbstractFallback' | 'abstract'>): TextBasis {
  if (r.fullTextStatus === 'PdfUploaded') return 'full-text'
  if (r.abstract.trim().length > 0 && r.useAbstractFallback) return 'abstract'
  return 'none'
}

export function basisLabel(b: TextBasis): string {
  return b === 'full-text' ? 'Full text' : b === 'abstract' ? 'Abstract only' : 'No text'
}

/** A value read from the abstract although the full text has since been added: it is worth reading again. */
export function staleSource(r: Pick<ExtractionRecord, 'fullTextStatus'>, v: ExtractedValueItem | undefined): boolean {
  return !!v && v.attempted && !v.isManualOverride && v.sourceType === 'Abstract' && r.fullTextStatus === 'PdfUploaded'
}

/** Studies the model cannot read yet: no PDF and no decision to use the abstract, or no text at all. */
export function needsText(records: ExtractionRecord[]): ExtractionRecord[] {
  return records.filter(r => textBasis(r) === 'none')
}

export const progressLabel = (done: number, total: number) =>
  total > 0 ? `Reading study ${Math.min(done + 1, total)} of ${total}` : 'Starting'

/** The line above the Run button: what it will read and what it costs. */
export function costLine(readyToRun: number): string {
  if (readyToRun <= 0) return 'Every study that can be read has been read.'
  return `${plural(readyToRun, 'study', 'studies')} to read. ${EXTRACTION_CREDITS} credits per run.`
}

/** What the last run did, in one sentence. */
export function resultSentence(r: ExtractionRunResult): string {
  if (r.attempted === 0) return 'Nothing to read: every study that can be read has been read.'
  const parts = [`Read ${plural(r.extracted, 'study', 'studies')} of ${r.attempted}`]
  if (r.failed.length > 0) parts.push(`${r.failed.length} could not be read`)
  if (r.noText > 0) parts.push(`${plural(r.noText, 'study', 'studies')} had no text`)
  if (r.cancelled) parts.push('You stopped it early')
  return parts.join('. ') + '.'
}

/** Studies that were read from only the first part of a long full text. */
export function truncationNote(truncated: number): string | null {
  return truncated > 0
    ? `${plural(truncated, 'study', 'studies')} ${truncated === 1 ? 'is' : 'are'} longer than the model reads. Only the first part of the full text was used, so check the values from the later sections.`
    : null
}

/** What removing a variable takes with it. */
export function removalWarning(name: string, i: ExtractionVariableImpact): string {
  const bits: string[] = []
  if (i.values > 0) bits.push(`${plural(i.values, 'extracted value')}${i.edited > 0 ? ` (${i.edited} you edited)` : ''}`)
  if (i.gradeAssessments > 0) bits.push(`its ${plural(i.gradeAssessments, 'evidence grading rating')}`)
  if (i.effectData > 0) bits.push(`${plural(i.effectData, 'effect size entry', 'effect size entries')}`)
  if (bits.length === 0) return `"${name}" has no values yet, so nothing else is lost.`
  return `This also deletes ${bits.join(', ')}. It can't be undone.`
}

/** Said before a study is re-read, when some of its values are the reviewer's own. */
export function keepEditsSentence(edited: number): string {
  return `You edited ${plural(edited, 'value')} for this study. Keep ${edited === 1 ? 'it' : 'them'} and read the rest again, or replace everything with a fresh reading?`
}

export function checkingProgress(s: ExtractionSummary): string | null {
  if (!s.valuesTotal) return null
  const parts = [`${s.checked ?? 0} of ${plural(s.valuesTotal, 'value')} checked by you`]
  if (s.toCheck) parts.push(`${s.toCheck} with a quote not found in the text`)
  return parts.join(' · ')
}

/** A sentence for the review's methods section. Null until at least one value exists. */
export function methodsSentence(s: ExtractionSummary, variables: Pick<ExtractionVariable, 'name'>[]): string | null {
  const values = s.valuesTotal ?? 0
  if (values === 0 || variables.length === 0) return null
  const model = s.aiModel ? `an AI model (${s.aiModel})` : 'an AI model'
  const from: string[] = []
  if (s.fromFullText) from.push(`the full text of ${plural(s.fromFullText, 'study', 'studies')}`)
  if (s.fromAbstract) from.push(`the abstract of ${plural(s.fromAbstract, 'study', 'studies')}`)
  const source = from.length ? `, reading ${from.join(' and ')}` : ''
  const edited = s.edited ?? 0
  const pct = Math.round((edited / values) * 100)
  return `Data on ${plural(variables.length, 'variable')} were extracted from ${plural(s.total, 'included study', 'included studies')} by ${model}${source}. `
    + `The reviewer confirmed or corrected ${s.checked ?? 0} of ${plural(values, 'value')}; ${edited} (${pct}%) were changed by hand.`
}

/** The short text on the stepper: how many studies are extracted, and how many values still need a look. */
export function stepCount(s: ExtractionSummary): string {
  return s.toCheck ? `${s.extracted} extracted · ${s.toCheck} to check` : `${s.extracted} extracted`
}
