// What the Screen sub-step says about papers the AI did not judge, and about screening them again. Pure, so the wording is tested.

const papers = (n: number) => `${n} ${n === 1 ? 'paper' : 'papers'}`

/** AI screening spends no credits (the screening job and service charge nothing), so the cost line says so rather than staying silent. */
export const SCREENING_COST_NOTE = 'Screening uses no credits.'
export const DECISIONS_SAFE_NOTE = 'Your own decisions are never changed.'

export interface RescreenInput {
  screeningStatus: string
  /** Papers the AI has not judged (its service failed for them). */
  unjudgedByAi: number
  /** Papers with no abstract: judged on the title alone and left to the reviewer. Screening again cannot help them. */
  noAbstract: number
  total: number
}

export interface RescreenInfo {
  /** "4 papers had no abstract and need your decision." or null. */
  noAbstractText: string | null
  /** "3 papers were not judged: the screening service failed for them." or null. */
  unjudgedText: string | null
  /** The button for the unjudged ones: only when some exist and screening is not running. */
  unjudgedButton: string | null
  /** What stays true when they are screened again. */
  unjudgedNote: string
  /** "Re-screen all" is offered once a run has finished and there is something to screen. */
  canRescreenAll: boolean
  rescreenAllLabel: string
  /** The confirmation that names what screening everything again replaces. */
  rescreenAllConfirm: string
}

export function rescreenInfo(i: RescreenInput): RescreenInfo {
  const finished = i.screeningStatus === 'Completed'
  const noAbstract = Math.max(0, i.noAbstract)
  const unjudged = finished ? Math.max(0, i.unjudgedByAi) : 0
  return {
    noAbstractText: noAbstract > 0 ? `${papers(noAbstract)} had no abstract and ${noAbstract === 1 ? 'needs' : 'need'} your decision.` : null,
    unjudgedText: unjudged > 0 ? `${papers(unjudged)} ${unjudged === 1 ? 'was' : 'were'} not judged: the screening service failed for ${unjudged === 1 ? 'it' : 'them'}.` : null,
    unjudgedButton: unjudged > 0 ? `Re-screen ${unjudged === 1 ? 'the unjudged paper' : `${unjudged} unjudged papers`}` : null,
    unjudgedNote: `Only the papers not yet judged are screened. ${DECISIONS_SAFE_NOTE} ${SCREENING_COST_NOTE}`,
    canRescreenAll: finished && i.total > 0,
    rescreenAllLabel: `Re-screen all ${i.total} papers…`,
    rescreenAllConfirm: `Screen all ${i.total} papers again? The AI judges every paper afresh and replaces its earlier verdicts and reasons, so some may change. ${DECISIONS_SAFE_NOTE} ${SCREENING_COST_NOTE}`,
  }
}
