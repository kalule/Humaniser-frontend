import client from './client'
import type { ProposalIssue } from '../types/research'

/** PR 11: the pre-export quality report, estimated from the automatic checks (no model call). */
export interface QualityCriterion { id: string; label: string; score: number; max: number; issues: number }
export interface QualityCalibration { examples: number; meanAbsError: number; leaveOneOutError: number; rankCorrelation: number; note: string }
export interface ProposalQualityReport {
  version: string
  total: number
  rawTotal: number
  criteria: QualityCriterion[]
  failedChecks: ProposalIssue[]
  dismissedCount: number
  calibration: QualityCalibration
  notApplicable: string[]
  /** Standard §2.3 (P0-7): the score before the critical-failure cap; `total` is after it. */
  uncappedTotal?: number | null
  criticalFailures?: CriticalFailure[] | null
  capReason?: string | null
  /** Open claim-support flags behind a critical failure, so a student who cannot see citation flags can clear them. */
  unsupportedClaims?: UnsupportedClaim[] | null
}

/** A cited claim the check found the source does not support (or contradicts). Dismissing needs a full-text check. */
export interface UnsupportedClaim { flagId: string; sectionCode: string; claim: string; citation: string; reason?: string | null; canDismiss: boolean }

/** One open critical failure: the condition, the checks that show it and their sections. */
export interface CriticalFailure { id: string; condition: string; issueTypes: string[]; sections: string[] }

type Wrap<T> = { success: boolean; data: T }
const unwrap = <T>(res: { data: Wrap<T> | T }): T => ((res.data as Wrap<T>)?.data ?? res.data) as T

export const getQualityReport = async (projectId: string): Promise<ProposalQualityReport> =>
  unwrap(await client.get<Wrap<ProposalQualityReport>>(`/api/v1/research/projects/${projectId}/proposal-quality-report`))
