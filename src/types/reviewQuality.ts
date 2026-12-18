/** Reviewer fixes: the review-quality panel's data (GET /systematicreview/{id}/quality). */
export type AcceptanceStatus = 'Pass' | 'Fail' | 'Pending'

export interface AcceptanceCheck { id: string; name: string; status: AcceptanceStatus; detail: string }

export interface StageAgreement {
  stage: string; records: number; kappa: number | null; kappaLabel: string; percentAgreement: number
  adjudicated: number; changedByAdjudication: number; passAModel: string | null; passBModel: string | null; adjudicatorModel: string | null
}

export interface VerificationStatus { sampleSize: number; labelled: number; recall: number | null; precision: number | null; pending: boolean }

export interface StudyQualityRow {
  paperId: string; title: string; sourceType: string | null; textUsed: string; appraisalTool: string | null
  overallRiskOfBias: string | null; journalListFlag: string | null; possibleOverlapWith: string | null; eligibilityPassed: boolean | null
}

export interface ReviewQuality {
  protocolVersion: number | null; protocolFrozenAt: string | null; protocolSha256: string | null
  agreement: StageAgreement[]; verification: VerificationStatus; studies: StudyQualityRow[]
  synthesisMarkdown: string; summaryOfFindingsMarkdown: string; acceptance: AcceptanceCheck[]
}

export interface VerificationItem { paperId: string; stage: string; title: string; abstract: string | null; humanInclude: boolean | null }
