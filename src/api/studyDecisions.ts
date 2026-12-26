import client from './client'

/** Standard §1.2 (P0-2): one planned study decision and whether the student still has to confirm it. */
export interface StudyDecisionItem {
  key: string
  label: string
  value: string
  state: string
  needsConfirmation: boolean
  isPlaceholder: boolean
  rationale: string
  assumptions: string[]
  missingInformation: string[]
  sections: string[]
}

/** What the design check changed and could not confirm (Round 2). The student's own questions stay available until restored. */
export interface DesignCheck {
  status: string
  checkedAt: string
  changes: { what: string; from: string | null; to: string; reason: string }[]
  open: string[]
  variables: { name: string; role: string; varies: string; basis: string; quote: string | null; source: string | null; confirmed: boolean }[]
  originalQuestions: string | null
  originalObjectives: string | null
  canRestore: boolean
  restored: boolean
  /** The student accepted this design formally: the check lists what it found and changes nothing. */
  accepted?: boolean
}

/** One fault of the exported Word file. `attention` false is advice only. */
export interface FinalCheckFault { code: string; where: string; quote: string; message: string; attention: boolean; sectionCode: string | null }
export interface FinalCheck { status: 'passed' | 'attention' | 'failed'; checkedAt: string; rounds: number; repaired: string[]; faults: FinalCheckFault[]; rules?: FinalRuleResult[] }
export interface FinalRuleResult { rule: string; name: string; result: 'found' | 'none' | 'not applicable' | 'could not run'; found: number; reason: string | null }

export interface StudyDecisions {
  items: StudyDecisionItem[]
  unconfirmedCount: number
  placeholderCount: number
  plannedBy: string
  plannedAt: string | null
  /** Both are absent while the design check is switched off. */
  designCheck?: DesignCheck | null
  finalCheck?: FinalCheck | null
}

export interface StudyDecisionChoice { key: string; value: string }

type Wrap<T> = { success: boolean; data: T }
const unwrap = <T>(res: { data: Wrap<T> | T }): T => ((res.data as Wrap<T>)?.data ?? res.data) as T

const url = (projectId: string) => `/api/v1/research/projects/${projectId}/study-decisions`

/** The planned decisions. Rejects when the project has none yet (404) or the request fails; the panel then stays hidden. */
export const getStudyDecisions = async (projectId: string): Promise<StudyDecisions> =>
  unwrap(await client.get<Wrap<StudyDecisions>>(url(projectId)))

/** Confirms (same value) or changes decisions; sections drafted from a changed decision are marked for revision. */
export const chooseStudyDecisions = async (projectId: string, choices: StudyDecisionChoice[]): Promise<StudyDecisions> =>
  unwrap(await client.post<Wrap<StudyDecisions>>(url(projectId), { choices }))

/** Puts the student's own questions and objectives back; the design check does not rewrite them again. */
export const restoreStudyQuestions = async (projectId: string): Promise<StudyDecisions> =>
  unwrap(await client.post<Wrap<StudyDecisions>>(`${url(projectId)}/restore-questions`, {}))
