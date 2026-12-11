import client from './client'
import { acceptExportBlocked, throwIfExportBlocked } from '../lib/exportBlocked'

// The shared client already unwraps the server's ApiResponse envelope.
const data = <T>(response: { data: T }) => response.data
const base = '/api/v1/research/deep-research'

export type DeepResearchMode =
  | 'EvidenceForClaim' | 'TopicExploration' | 'RelationshipInvestigation' | 'ResearchGapInvestigation'
  | 'MethodologyEvidence' | 'TheoreticalFramework' | 'MeasurementInstrument' | 'ContradictoryEvidence'

/** NeedsReview: most searches returned off-topic papers, so no answer is given and nothing is charged. */
/** The API sends "Stopped" for a run that hit a research/search/source limit (stored server-side as BudgetExhausted). */
export type DeepResearchStatus = 'Queued' | 'Running' | 'Completed' | 'Stopped' | 'Cancelled' | 'Failed' | 'NeedsReview'

export interface StartDeepResearchPayload {
  projectId: string
  researchQuestion: string
  mode: DeepResearchMode
  population?: string
  geography?: string
  academicField?: string
  minimumPublicationYear?: number
  maximumPublicationYear?: number
  requirePeerReviewed?: boolean
  /** summary | standard | deep. Sets the credits held and the search/read budget; the server ignores unknown values. */
  depth?: 'summary' | 'standard' | 'deep'
  /** Continue an earlier finished or stopped session of this project: its answered questions and verified sources are kept and only the unanswered ones are researched. */
  continueFromSessionId?: string
  /** Retry a session whose results were off-topic (status NeedsReview): same question, fresh search, no credits held. */
  retryOfSessionId?: string
}

/** What continuing a session would research and cost, against starting again. */
export interface FollowUpQuote {
  canContinue: boolean
  reason: string | null
  answeredQuestions: number
  unansweredQuestions: number
  freshCredits: number
  followUpCredits: number
  depth: string
  /** The results were off-topic (our failure): the run can be retried once at no credit cost. */
  canRetryFree?: boolean
}

/** How long a depth usually takes for this student; `minutes` is null until there are enough finished runs. */
export interface DepthEstimate { depth: string; minutes: number | null; samples: number }

export interface DeepResearchProgress {
  phase: string
  message: string
  evidenceQuestions: number
  questionsAnswered: number
  sourcesDiscovered: number
  sourcesRelevant: number
  sourcesVerified: number
  searchesRun: number
}

/** The one verdict per question, decided on the server; the card badge, progress strip and headline all show it. */
export type QuestionVerdict = 'Answered' | 'Partial' | 'NoEvidence' | 'NotResearched' | 'OffTopic'

export interface EvidenceQuestion {
  id: string; type: string; question: string; status: string; sufficiency: string; reasons: string[]
  verdict?: QuestionVerdict | null
  verdictLabel?: string | null
  /** A short label for the progress strip ("Definition", "Mechanisms", "South Africa"). */
  shortTitle?: string | null
  acceptedSources?: number
  sourceBudget?: number
  sourcesDiscovered?: number
  offTopicQuery?: string | null
}

/** The results page's numbers, counted once on the server. found = accepted + offTopic + leftOut; the rest are parts of accepted. */
export interface DeepResearchCounts {
  found: number; relevant: number; accepted: number; cited: number
  supports: number; contradicts: number; noEffect: number; background: number
  offTopic: number; leftOut: number; relevanceUnknown: number
}
export interface KeyFinding {
  statement: string
  evidenceQuestionId: string
  supportingSourceIds: string[]
  contradictingSourceIds: string[]
  strength: string
  scope: string
  caveats: string[]
}
export interface EvidenceGap { questionId: string; question: string; sufficiency: string; reasons: string[] }
export interface GapCandidate { questionId: string; status: string; type: string | null; confidence: string | null; reasons: string[] }
export interface ProviderCoverage { provider: string; searches: number; withResults: number; empty: number; unavailable: number; rateLimited: number; unconfirmed: number }

export interface VerifiedEvidencePackage {
  schemaVersion: string
  sessionId: string
  projectId: string
  contentHash: string
  researchQuestion: string
  scope: { topic: string; relationship: string | null; concepts: string[]; population: string[]; geography: string[]; timePeriod: string | null; academicField: string | null; minYear: number | null; maxYear: number | null } | null
  evidenceQuestions: EvidenceQuestion[]
  keyFindings: KeyFinding[]
  acceptedEvidence: EvidenceSource[]
  potentialResearchGaps: GapCandidate[]
  insufficientEvidence: EvidenceGap[]
  contradictions: EvidenceSource[]
  limitations: string[]
  searchCoverage: { questionId: string; query: string; intent: string; contradictionSearch: boolean; newCandidates: number; duplicates: number; providers: { provider: string; outcome: string; results: number; detail: string | null }[] }[]
  providerCoverage: ProviderCoverage[]
  completionReason: string
  usage: { searches: number; providerCalls: number; llmCalls: number; inputTokens: number; outputTokens: number; estimatedLlmCostUsd: number; elapsedSeconds: number }
  evidenceSufficient: boolean
}

export interface DeepResearchResult {
  evidenceStrength: string
  keyFindings: KeyFinding[]
  questions: EvidenceQuestion[]
  evidenceGaps: EvidenceGap[]
  gapCandidates: GapCandidate[]
  limitations: string[]
  providerCoverage: ProviderCoverage[]
  acceptedSources: number
  contradictorySources: number
  counts?: DeepResearchCounts | null
  verdict?: 'Answered' | 'Partial' | 'NoEvidence' | 'NeedsReview' | null
  verdictLabel?: string | null
}

export interface DeepResearchSession {
  id: string
  projectId: string
  researchQuestion: string
  mode: string
  status: DeepResearchStatus
  isFinished: boolean
  progress: DeepResearchProgress
  completionNote: string | null
  createdAt: string
  updatedAt: string
  result: DeepResearchResult | null
  /** summary | standard | deep; absent for sessions started before depth existed. */
  depth?: string | null
  /** Why it ended, for the status badge ("Stopped: source limit reached"). */
  statusReason?: string | null
  /** Credits actually charged, once settled. */
  creditsUsed?: number | null
  retryOfSessionId?: string | null
}

/** One sentence of the report. `sourceIds` is never empty: the server drops a claim that has no verified source. */
export interface DeepResearchReportClaim {
  text: string
  sourceIds: string[]
  /** Qualifications of this claim. They rest on the same sources, so they are shown with the same markers. */
  caveats?: string[] | null
}
export interface DeepResearchReportSection {
  questionId: string
  heading: string
  sufficiency: 'Sufficient' | 'PartiallySufficient' | 'Insufficient' | string
  claims: DeepResearchReportClaim[]
}
export interface DeepResearchReportGap { questionId: string; question: string; reason: string }
export interface DeepResearchReportReference {
  number: number; sourceId: string; title: string; authors: string[]; year: number | null; journal: string | null; doi: string | null
}
export interface DeepResearchReport {
  sessionId: string
  researchQuestion: string
  evidenceStrength: string
  bottomLine: DeepResearchReportClaim[]
  bottomLineNote: string | null
  sections: DeepResearchReportSection[]
  /** Sources that contradict. Null results are in `noEffect`, never here. */
  conflicts: DeepResearchReportClaim[]
  noEffect?: DeepResearchReportClaim[] | null
  gaps: DeepResearchReportGap[]
  references: DeepResearchReportReference[]
  status: string
  /** True when the browser built this report from the session's findings because the server's report was unavailable. */
  builtLocally?: boolean
}

export type SourceDecision = 'Accepted' | 'Rejected' | 'Pending'

export interface EvidenceSource {
  id: string
  questionId: string
  title: string
  authors: string[]
  year: number | null
  journal: string | null
  doi: string | null
  polarity: string
  strength: string
  geography: string
  decision: SourceDecision
  decidedBy: 'Humaniser' | 'You'
  exclusionReason: string | null
  quote: string | null
  verification: string
  foundVia: string[]
  /** What the agent read to judge this source. Older sessions have no value and were abstract-level. */
  coverage?: 'Abstract' | 'FullText'
  studyDesign?: string | null
  /** Supports | Contradicts | NoEffect | Background | OffTopic | NotUsed, decided on the server after relevance. */
  stance?: 'Supports' | 'Contradicts' | 'NoEffect' | 'Background' | 'OffTopic' | 'NotUsed' | null
  relevance?: 'Relevant' | 'OffTopic' | 'Unknown'
  relevanceReason?: string | null
  /** Already in the project's literature, by any route (research-platform W1.3). */
  inProject?: boolean
}

export interface DeepResearchSessionSummary {
  id: string
  projectId: string
  researchQuestion: string
  mode: string
  status: DeepResearchStatus
  isFinished: boolean
  canResume: boolean
  message: string
  acceptedSources: number
  createdAt: string
  updatedAt: string
}

export interface EvidencePackageReuse {
  id: string; sessionId: string; specificationId: string; packageHash: string; isCurrent: boolean; createdAt: string
  package: VerifiedEvidencePackage; sources: { sourceId: string; literatureId: string }[]; limitations: string[]
}
export interface AddToProjectResult { literatureId: string; alreadyInProject: boolean; title: string }

export interface BindingSuggestion {
  canBind: boolean
  reason: string | null
  literatureId: string | null
  coverage: string | null
  start: number
  length: number
  quote: string | null
  purpose: 'Support' | 'CounterEvidence' | null
  suggestedClaim: string | null
}

export interface AcademicReport {
  sessionId: string
  status: 'NotStarted' | 'Writing' | 'Ready' | 'Failed'
  markdown: string | null
  tier: 'Full' | 'Partial' | 'Minimal' | 'Draft' | null
  keptSources: number
  wordCount: number
  /** Why the report is limited: failed stages, unverified sentences, a thin evidence base. */
  notes: string[]
  error: string | null
  generatedAt: string | null
  credits: number
}

export const deepResearchApi = {
  start: async (payload: StartDeepResearchPayload): Promise<DeepResearchSession> => data(await client.post(base, payload)),
  list: async (projectId?: string, take = 15): Promise<DeepResearchSessionSummary[]> =>
    data(await client.get(base, { params: { projectId, take } })),
  get: async (id: string): Promise<DeepResearchSession> => data(await client.get(`${base}/${id}`)),
  followUpQuote: async (id: string, depth?: string): Promise<FollowUpQuote> => data(await client.get(`${base}/${id}/follow-up`, { params: { depth } })),
  estimates: async (): Promise<DepthEstimate[]> => data(await client.get(`${base}/estimates`)),
  report: async (id: string): Promise<DeepResearchReport> => data(await client.get(`${base}/${id}/report`)),
  /** Downloads the report as a Word document. */
  exportReportDocx: async (id: string, acknowledgeIssues = false): Promise<void> => {
    const res = await client.get(`${base}/${id}/report/docx`, { responseType: 'blob', validateStatus: acceptExportBlocked, ...(acknowledgeIssues ? { params: { acknowledgeIssues: true } } : {}) })
    // 409 with open issues → ExportBlockedError (callers confirm, then repeat with acknowledgeIssues=true).
    await throwIfExportBlocked(res)
    const url = URL.createObjectURL(new Blob([res.data], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `deep-research-report-${id}.docx`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
  academicReport: async (id: string): Promise<AcademicReport> => data(await client.get(`${base}/${id}/academic-report`)),
  /** Starts writing the full report (credits are held, the write runs in the background). A Ready report is returned unchanged unless `regenerate`. */
  requestAcademicReport: async (id: string, regenerate = false): Promise<AcademicReport> =>
    data(await client.post(`${base}/${id}/academic-report`, null, { params: { regenerate } })),
  exportAcademicReportDocx: async (id: string, acknowledgeIssues = false): Promise<void> => {
    const res = await client.get(`${base}/${id}/academic-report/docx`, { responseType: 'blob', validateStatus: acceptExportBlocked, ...(acknowledgeIssues ? { params: { acknowledgeIssues: true } } : {}) })
    await throwIfExportBlocked(res)
    const url = URL.createObjectURL(new Blob([res.data], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `academic-report-${id}.docx`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
  evidencePackage: async (id: string): Promise<VerifiedEvidencePackage> => data(await client.get(`${base}/${id}/evidence-package`)),
  projectPackages: async (projectId: string): Promise<EvidencePackageReuse[]> => data(await client.get(`${base}/projects/${projectId}/packages`)),
  detachPackage: async (id: string): Promise<void> => { await client.delete(`${base}/${id}/reuse`) },
  projectReviewFeedback: async (projectId: string): Promise<{ isCurrent: boolean; review: { Id: string; Verdict: string; Findings: { Text: string; Suggestion: string }[] } } | null> => data(await client.get(`${base}/projects/${projectId}/review-feedback`)),
  reusePackage: async (id: string, payload: { expectedSpecificationId: string; expectedPackageHash: string; sourceIds: string[]; acknowledgePartialEvidence: boolean }): Promise<EvidencePackageReuse> => data(await client.post(`${base}/${id}/reuse`, payload)),
  evidence: async (id: string, include: 'relevant' | 'all' | 'rejected' = 'relevant'): Promise<EvidenceSource[]> =>
    data(await client.get(`${base}/${id}/evidence`, { params: { include } })),
  cancel: async (id: string): Promise<DeepResearchSession> => data(await client.post(`${base}/${id}/cancel`)),
  resume: async (id: string): Promise<DeepResearchSession> => data(await client.post(`${base}/${id}/continue`)),
  addToProject: async (id: string, sourceId: string): Promise<AddToProjectResult> =>
    data(await client.post(`${base}/${id}/sources/${sourceId}/add-to-project`)),
  bindingSuggestion: async (id: string, sourceId: string): Promise<BindingSuggestion> =>
    data(await client.get(`${base}/${id}/sources/${sourceId}/binding-suggestion`)),
  decide: async (id: string, sourceId: string, decision: 'accept' | 'reject' | 'clear'): Promise<EvidenceSource> =>
    data(await client.post(`${base}/${id}/sources/${sourceId}/decision`, { decision })),
}
