import type { ProjectSection } from '../types/research'
import { STEPS, getStepLabel } from '../data/proposalOutline'
import { METHODOLOGY_SENSITIVE_SECTIONS } from './sectionWorkflow'
import type { NoticeSection } from '../components/research-agent/FinishedProposalNotice'

type SectionLike = Pick<ProjectSection, 'code' | 'status' | 'isApplicableForMethodology' | 'profileTitle'>

const labelFor = (s: SectionLike) => {
  const step = STEPS.find(x => x.id === s.code)
  return step ? getStepLabel(step, undefined, s) : s.code
}

/**
 * Methodology-dependent sections (same list as the server's MethodologySensitiveSectionCodes) that apply
 * to this project, with their status. Section names come from the outline, not from hard-coded copy.
 */
export function methodologyDependentSections(sections: readonly SectionLike[]): NoticeSection[] {
  return sections
    .filter(s => METHODOLOGY_SENSITIVE_SECTIONS.has(s.code) && s.isApplicableForMethodology !== false)
    .map(s => ({ code: s.code, label: labelFor(s), status: s.status }))
}

/** Dependent sections that are Approved: the ones a methodology change would flag as Review needed. */
export function sectionsAffectedByMethodologyChange(sections: readonly SectionLike[]): NoticeSection[] {
  return methodologyDependentSections(sections).filter(s => s.status === 'Approved')
}

/** Pre-confirmation warning shown when a different approach is selected. */
export function methodologyChangeWarning(n: number): string {
  return `${n} ${n === 1 ? 'section' : 'sections'} will be marked Review needed.`
}

/**
 * Footer primary label. On a wizard step it is "Continue: X" once the step is confirmed and
 * "Confirm and continue: X" before that. Other step types keep "Next: X"; the last step is "Finish".
 */
export function nextButtonLabel(opts: { isLast: boolean; isWizard: boolean; confirmed: boolean; nextLabel?: string }): string {
  if (opts.isLast) return 'Finish'
  if (opts.isWizard && opts.nextLabel) return `${opts.confirmed ? 'Continue' : 'Confirm and continue'}: ${opts.nextLabel}`
  if (opts.nextLabel) return `Next: ${opts.nextLabel}`
  return 'Next'
}
