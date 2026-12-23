import type { ProjectSection } from '../types/research'
import { STEPS } from '../data/proposalOutline'
import { inDraftOrder, isThesisDocument } from './sectionWorkflow'

type NavSection = Pick<ProjectSection, 'code' | 'status' | 'isApplicableForMethodology' | 'workflow'>

const INTRODUCTION = '1.0'
const indexOfStep = new Map(STEPS.map((s, i) => [s.id, i]))
const chapters = STEPS.filter(s => s.type === 'chapter').map(s => s.id)

/** STEPS indexes in the order a proposal is worked through: setup, the sections in drafting order (Introduction last), output. */
const PROPOSAL_ORDER: readonly number[] = [
  ...STEPS.filter(s => s.group === 'setup').map(s => s.id), ...inDraftOrder(chapters), ...STEPS.filter(s => s.group === 'output').map(s => s.id),
].map(id => indexOfStep.get(id)!)

/** The Introduction cannot be written yet: sections it is written from do not exist (the server refuses it, 409). */
export function introductionWaits(sections: readonly NavSection[]): boolean {
  const intro = sections.find(s => s.code === INTRODUCTION)
  return intro?.status === 'NotStarted' && (intro.workflow?.awaitingOn.length ?? 0) > 0
}

/**
 * Where Previous and Next lead from a step (PS-06). STEPS is in reading order and its indexes are stored with the project,
 * so the order of work is kept here and STEPS is left alone. A section that does not apply to the study is passed over.
 * From an Introduction that has to wait, Next leads to the first section still to be approved. Null at either end.
 */
export function adjacentStep(current: number, dir: 1 | -1, sections: readonly NavSection[], documentType?: string): number | null {
  if (isThesisDocument(documentType)) return STEPS[current + dir] ? current + dir : null
  const byCode = new Map(sections.map(s => [s.code, s]))
  const applies = (i: number) => byCode.get(STEPS[i].id)?.isApplicableForMethodology !== false
  if (dir === 1 && STEPS[current]?.id === INTRODUCTION && introductionWaits(sections)) {
    return PROPOSAL_ORDER.find(i => STEPS[i].type === 'chapter' && i !== current && applies(i) && byCode.get(STEPS[i].id)?.status !== 'Approved') ?? null
  }
  for (let p = PROPOSAL_ORDER.indexOf(current) + dir; p >= 0 && p < PROPOSAL_ORDER.length; p += dir) {
    if (applies(PROPOSAL_ORDER[p])) return PROPOSAL_ORDER[p]
  }
  return null
}
