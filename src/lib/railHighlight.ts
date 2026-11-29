/**
 * Which sidebar row is highlighted as "the view that is open". Exactly one is: the section being edited when a section
 * is open (`?section=`), otherwise the current step. The wizard's step pointer can still sit on an unfinished setup
 * step while a chapter is open (opening the Abstract does not move it); that row is only tagged "Next up".
 */
export type RailRowKind = 'active' | 'next-up' | 'none'

export function openViewId(s: { activeSectionCode?: string | null; currentStepId: string }): string {
  return s.activeSectionCode || s.currentStepId
}

export function railRowKind(s: {
  stepId: string
  group: 'setup' | 'chapters' | 'output'
  /** True when a setup step is confirmed; ignored for other groups. */
  confirmed: boolean
  activeSectionCode?: string | null
  currentStepId: string
}): RailRowKind {
  const open = openViewId(s)
  if (s.stepId === open) return 'active'
  if (s.group === 'setup' && s.stepId === s.currentStepId && !s.confirmed) return 'next-up'
  return 'none'
}

/** Ids of the rows that would carry the active highlight, for the list of step ids plus the Abstract row. */
export function activeRowIds(
  rows: ReadonlyArray<{ stepId: string; group: 'setup' | 'chapters' | 'output'; confirmed: boolean }>,
  s: { activeSectionCode?: string | null; currentStepId: string },
): string[] {
  return rows.filter(r => railRowKind({ ...r, ...s }) === 'active').map(r => r.stepId)
}
