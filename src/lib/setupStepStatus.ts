import type { ProjectSection, ResearchProject } from '../types/research'
import { STEPS } from '../data/proposalOutline'

export type StepStatus = 'prefilled-review' | 'confirmed' | 'needs-attention' | 'out-of-date'

export const SETUP_STEP_IDS = ['research-topic', 'research-title', 'location', 'methodology-type', 'literature'] as const
export type SetupStepId = typeof SETUP_STEP_IDS[number]

export const STEP_STATUS_TEXT: Record<StepStatus, string> = {
  'prefilled-review': 'Pre-filled · review',
  confirmed:          'Confirmed',
  'needs-attention':  'Needs attention',
  'out-of-date':      'Out of date',
}

type ProjectLike = Pick<ResearchProject,
  'selectedTopic' | 'title' | 'studyLocation' | 'methodologyType' | 'confirmedMethodology' | 'gatherMode' | 'sectionContent'> & Partial<Pick<ResearchProject, 'selectedLibraryDocumentIds'>>

/** "1.0 Introduction" reads as "Chapter 1: Introduction" in button text; other labels pass through. */
export function readableStepLabel(label: string): string {
  const m = /^(\d+)\.0\s+(.+)$/.exec(label)
  return m ? `Chapter ${m[1]}: ${m[2]}` : label
}

function hasLiterature(p: ProjectLike): boolean {
  const text = p.sectionContent?.['literature'] ?? ''
  return text.split(/\r?\n/).some(l => l.trim()) || (p.selectedLibraryDocumentIds?.length ?? 0) > 0
}

function hasValue(id: SetupStepId, p: ProjectLike): boolean {
  switch (id) {
    case 'research-topic':   return !!p.selectedTopic
    case 'research-title':   return !!p.title && p.title !== 'Untitled Research Project'
    // Location can be switched off; an intentionally skipped step has nothing left to fill in.
    case 'location':         return (p.sectionContent?.['location-enabled'] ?? 'true') === 'false' || !!p.studyLocation?.trim()
    case 'methodology-type': return !!p.methodologyType
    // Web (alone or with documents) needs no source from the student: the app searches for papers itself. "My Documents"
    // does. Saved-source imports are not visible here (they live server-side), so hasChosenPapers or a confirmation also counts.
    case 'literature':       return p.gatherMode === 'web' || p.gatherMode === 'hybrid' || (!!p.gatherMode && hasLiterature(p))
  }
}

/**
 * Derives the status of every setup step from project data plus the set of steps the student has
 * explicitly confirmed. A value that exists but was never confirmed reads "Pre-filled · review",
 * never "Confirmed".
 */
export function deriveStepStatuses(
  project: ProjectLike,
  sections: Pick<ProjectSection, 'isMethodologyStale'>[],
  confirmedSteps: ReadonlySet<string>,
  /** The project holds papers the student chose (Saved Sources, CSV). They live on the server, so the project itself does not show them. */
  hasChosenPapers = false,
): Record<SetupStepId, StepStatus> {
  const methodologyStale = sections.some(s => s.isMethodologyStale)
  const out = {} as Record<SetupStepId, StepStatus>
  for (const id of SETUP_STEP_IDS) {
    const literatureOnServer = id === 'literature' && (confirmedSteps.has(id) || hasChosenPapers) && !!project.gatherMode
    if (!hasValue(id, project) && !literatureOnServer) { out[id] = 'needs-attention'; continue }
    if (id === 'methodology-type' && methodologyStale) { out[id] = 'out-of-date'; continue }
    const confirmed = confirmedSteps.has(id) || (id === 'methodology-type' && !!project.confirmedMethodology)
    out[id] = confirmed ? 'confirmed' : 'prefilled-review'
  }
  return out
}

/**
 * Why a setup step is not confirmed, in a few words for the sidebar. Derived from the same data as the status, so it
 * always names what is missing. A step with no derivable reason gets a generic one, logged so it is noticed.
 */
export function setupStatusReason(
  id: SetupStepId, status: StepStatus, project: Pick<ProjectLike, 'gatherMode'>,
): string | null {
  if (status === 'confirmed' || status === 'prefilled-review') return null
  if (status === 'out-of-date') return 'Methodology changed since sections were drafted'
  switch (id) {
    case 'research-topic':   return 'Choose a research topic'
    case 'research-title':   return 'Add a research title'
    case 'location':         return 'Enter the study location'
    case 'methodology-type': return 'Choose a methodology type'
    case 'literature':       return project.gatherMode ? 'Add at least 1 source' : 'Choose how to gather literature'
    default:
      console.warn(`[setupStatusReason] no reason for step "${id}" with status "${status}"`)
      return 'Information is missing'
  }
}

export function countConfirmed(statuses: Record<SetupStepId, StepStatus>): number {
  return SETUP_STEP_IDS.filter(id => statuses[id] === 'confirmed').length
}

export interface ProposalProgress { pct: number; approved: number; total: number; allApproved: boolean }

/** Share of applicable chapter sections that are Approved, not how many rail steps were visited. */
export function deriveProposalProgress(
  sections: Pick<ProjectSection, 'code' | 'status' | 'isApplicableForMethodology'>[],
): ProposalProgress {
  const chapterCodes = new Set(STEPS.filter(s => s.type === 'chapter').map(s => s.id))
  const notApplicable = sections.filter(s => chapterCodes.has(s.code) && s.isApplicableForMethodology === false)
  const total = chapterCodes.size - notApplicable.length
  const approved = sections.filter(
    s => chapterCodes.has(s.code) && s.isApplicableForMethodology !== false && s.status === 'Approved',
  ).length
  const pct = total > 0 ? Math.round((approved / total) * 100) : 0
  return { pct, approved, total, allApproved: total > 0 && approved >= total }
}

/**
 * sectionContent key of the confirmed steps (PS-07, PS-21). The server owns the list: a sync asks for a step, and the server
 * records it only when that step's values are there (SetupStepConfirmations), so what is read here is what it accepted.
 */
export const CONFIRMED_STEPS_KEY = 'setupConfirmedSteps'

function parseSteps(raw: string | null | undefined): string[] {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch { return [] }
}

export const confirmedStepsOf = (sectionContent: Record<string, string> | undefined): Set<string> =>
  new Set(parseSteps(sectionContent?.[CONFIRMED_STEPS_KEY]))

/** The sectionContent to send when asking the server to confirm these steps too. */
export const withConfirmedSteps = (sectionContent: Record<string, string>, steps: readonly string[]): Record<string, string> => ({
  ...sectionContent, [CONFIRMED_STEPS_KEY]: JSON.stringify([...new Set([...confirmedStepsOf(sectionContent), ...steps])]),
})

// Confirmations an earlier version kept only in this browser. They are offered to the server once, then forgotten.
const legacyKey = (projectId: string) => `ra-confirmed-steps:${projectId}`
export function legacyConfirmedSteps(projectId: string): string[] {
  try { return parseSteps(localStorage.getItem(legacyKey(projectId))) } catch { return [] }
}
export function clearLegacyConfirmedSteps(projectId: string): void {
  try { localStorage.removeItem(legacyKey(projectId)) } catch { /* private mode */ }
}
