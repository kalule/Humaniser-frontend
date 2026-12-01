import type { ManuscriptSection, ManuscriptSectionKey, ManuscriptStatus } from '../types/systematicReview'

/** Credits writing the manuscript costs, whole or one written section. Mirrors the server's CreditCosts.SystematicReviewManuscriptGeneration. */
export const MANUSCRIPT_CREDITS = 10

/** The manuscript in document order, with what each section is for. */
export const SECTIONS: { key: ManuscriptSectionKey; label: string; hint: string }[] = [
  { key: 'Abstract', label: 'Abstract', hint: 'A structured summary of the review.' },
  { key: 'Introduction', label: 'Introduction', hint: 'The question and why it matters.' },
  { key: 'Methods', label: 'Methods', hint: 'Built from your protocol and records: criteria, sources, screening, tools.' },
  { key: 'StudyCharacteristics', label: 'Study characteristics', hint: 'A table of the included studies and what you extracted.' },
  { key: 'RiskOfBiasByDomain', label: 'Risk of bias in included studies', hint: 'A table of each study\'s rating by domain.' },
  { key: 'Results', label: 'Results', hint: 'Study selection and findings.' },
  { key: 'Discussion', label: 'Discussion', hint: 'What the findings mean and how certain they are.' },
  { key: 'Limitations', label: 'Limitations', hint: 'What the review could not do.' },
  { key: 'Conclusion', label: 'Conclusion', hint: 'What follows from the evidence.' },
]

export const sectionLabel = (key: string) => SECTIONS.find(s => s.key === key)?.label ?? key

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export const progressLabel = (done: number, total: number) =>
  total > 0 ? `Writing section ${Math.min(done + 1, total)} of ${total}` : 'Starting'

export const generateCostLine = () =>
  `Writing the whole manuscript costs ${MANUSCRIPT_CREDITS} credits. Every section is saved together, or none is.`

/** A section's length against its target, in words. */
export function wordNote(s: Pick<ManuscriptSection, 'wordCount' | 'targetWords'>): string {
  const words = plural(s.wordCount, 'word')
  return s.targetWords ? `${words} · aim for about ${s.targetWords}` : words
}

/** What a section is, in a word: written by the model, or built from the review's data. */
export const kindLabel = (s: Pick<ManuscriptSection, 'kind'>) => (s.kind === 'Built' ? 'Built from your data' : 'Written by the model')

/** The confirmation before the whole manuscript is written again. */
export function regenerateAllWarning(edited: number): string {
  const edits = edited > 0
    ? ` ${plural(edited, 'section')} you edited will be replaced. Each keeps its earlier text, so you can go back.`
    : ''
  return `This writes every section again and numbers the citations afresh.${edits} It costs ${MANUSCRIPT_CREDITS} credits.`
}

/** The one-line status on the stepper. */
export function stepCount(s: ManuscriptStatus): string {
  if (s.generating) return 'Writing…'
  if (s.sections === 0) return 'Draft pending'
  if (s.sections < s.expectedSections) return `${s.sections} of ${s.expectedSections} sections`
  return s.staleCount > 0 ? `Draft ready · ${plural(s.staleCount, 'change')} to review` : 'Draft ready'
}

/** A copy of the sections keyed for lookup, so the step can show all nine in order and say which are missing. */
export function sectionsInOrder(sections: ManuscriptSection[]): { def: (typeof SECTIONS)[number]; section: ManuscriptSection | null }[] {
  return SECTIONS.map(def => ({ def, section: sections.find(s => s.key === def.key) ?? null }))
}
