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

export interface StudyDecisions {
  items: StudyDecisionItem[]
  unconfirmedCount: number
  placeholderCount: number
  plannedBy: string
  plannedAt: string | null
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
