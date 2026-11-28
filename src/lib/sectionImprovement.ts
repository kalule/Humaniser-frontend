import type { ProjectSection, SectionImprovementState } from '../types/research'

/**
 * Background improvement of a first draft (Research:BackgroundSectionImprovement): the draft opens as soon as it is
 * saved, and the length gate, citation fixes, new sources and full checks run afterwards. These helpers turn the
 * server's state into what the section shows. The section is open and editable in every state.
 */

export const isImprovementActive = (state: SectionImprovementState | null | undefined): boolean =>
  state === 'Pending' || state === 'Running'

/** What the chip in the section heading says while the improvement runs. */
export const IMPROVING_LABEL = 'Improving citations'

/** Hover text for that chip: what is happening and what an edit or an approval does to it. */
export const IMPROVING_DETAIL =
  'This draft is open and ready for review. Citations, sources and length are still being improved in the background. ' +
  'If you edit or approve it first, your version is kept and the automatic fixes are skipped.'

/** Under the Approve button while the improvement runs; approving is allowed and asks nothing more. */
export const APPROVE_WHILE_IMPROVING =
  'Approving now keeps this draft as it is; the citation fixes still running are skipped.'

export interface ImprovementNote {
  tone: 'info' | 'warning'
  text: string
}

/** How long after the draft was saved an outcome note stays on the section. */
export const NOTE_WINDOW_MS = 30 * 60_000

/**
 * A one-line note about how the improvement ended, shown for a while after the draft was saved (an old outcome is
 * not news). Null while it is still running, when none was queued, or once the window has passed.
 */
export function improvementNote(
  section: Pick<ProjectSection, 'improvementState' | 'generatedAt'>, now: number = Date.now(),
): ImprovementNote | null {
  const state = section.improvementState
  if (!state || isImprovementActive(state)) return null
  const saved = section.generatedAt ? Date.parse(section.generatedAt) : NaN
  if (Number.isNaN(saved) || now - saved > NOTE_WINDOW_MS) return null
  switch (state) {
    case 'Applied':
      return { tone: 'info', text: 'Citations improved. The first draft is kept in version history.' }
    case 'SkippedEdited':
      return { tone: 'info', text: 'You edited this section, so the automatic citation fixes were skipped. Your text is kept and its citations are still checked.' }
    case 'SkippedApproved':
      return { tone: 'info', text: 'Approved before the citation fixes finished, so the approved text was not changed.' }
    case 'Failed':
    case 'Interrupted':
      return { tone: 'warning', text: 'The automatic citation fixes could not finish. This draft is kept and its citations are still checked; review the flags before approving.' }
    default:
      return null
  }
}
