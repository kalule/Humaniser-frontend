export type AbstractPrerequisiteSection = {
  code: string
  status: string
  /** The heading the study's design gives the section, when it has its own. */
  profileTitle?: string | null
  /** The Abstract's derived workflow (proposals): dependsOn is the required set for the confirmed design. */
  workflow?: { dependsOn: string[] } | null
}

/** The current unlock rule, the default for every design (backend ProposalDesignPathway.DefaultAbstractRequired). */
export const DEFAULT_ABSTRACT_REQUIRED = ['3.1', '3.2', '4.2', '4.3', '5.2']

const PREREQUISITE_NAMES: Record<string, string> = {
  '1.2': 'Background', '2.0': 'Literature Review', '3.1': 'Problem Statement', '3.2': 'Justification',
  '3.3': 'Conceptual Framework', '4.1': 'Research Questions', '4.2': 'General Objective', '4.3': 'Specific Objectives',
  '4.4': 'Hypotheses', '5.2': 'Study Design', '5.3': 'Study Population', '5.5': 'Sample Size', '5.6': 'Sampling Procedure',
  '5.7a': 'Data Analysis Plan', '5.8': 'Data Collection',
}

/**
 * The sections a Proposal Abstract waits on. Configurable per research design on the server (Stage B, 2026-12-04): the
 * Abstract's workflow carries the set for this project; without it the current five apply.
 */
export function abstractRequiredCodes(sections: readonly AbstractPrerequisiteSection[]): string[] {
  const fromServer = sections.find(section => section.code === '0.0')?.workflow?.dependsOn
  return fromServer && fromServer.length > 0 ? fromServer : DEFAULT_ABSTRACT_REQUIRED
}

/** "Unlocks after …" for a locked Abstract, naming the sections this project's design requires. */
export function abstractLockedReason(sections: readonly AbstractPrerequisiteSection[], documentType: string): string {
  if (documentType === 'Thesis' || documentType === 'Dissertation')
    return 'Unlocks after Conclusion (8.0) and Recommendations (8.1) are approved'
  const names = abstractRequiredCodes(sections).map(code =>
    sections.find(section => section.code === code)?.profileTitle || PREREQUISITE_NAMES[code] || code)
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]
  return `Unlocks after ${list} are approved`
}

const isApproved = (sections: readonly AbstractPrerequisiteSection[], code: string) =>
  sections.some(section => section.code === code && section.status === 'Approved')

/**
 * The Abstract is the only StepRail chapter with sibling approval prerequisites — mirrors
 * ResearchService's own document-type-forked gate (BuildThesisSectionPromptAsync). A Thesis/
 * Dissertation Abstract summarizes completed findings, so it waits on Conclusion (8.0) and
 * Recommendations (8.1). A Proposal-stage Abstract summarizes the INTENDED study instead — there
 * is no Conclusion yet to wait on — so it waits on Problem Statement (3.1), Justification (3.2),
 * General Objective (4.2), Specific Objectives (4.3), and Study Design (5.2) instead.
 */
export function isAbstractStepLocked(
  sections: readonly AbstractPrerequisiteSection[],
  documentType: string,
): boolean {
  if (documentType === 'Thesis' || documentType === 'Dissertation') {
    return !isApproved(sections, '8.0') || !isApproved(sections, '8.1')
  }
  return !abstractRequiredCodes(sections).every(code => isApproved(sections, code))
}
