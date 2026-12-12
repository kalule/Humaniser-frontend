import client from './client'

// Deep Research projects (the evidence engine, Milestone 1). Built beside the existing Deep Research
// sessions (api/deepResearch.ts) and reachable only when VITE_DEEP_RESEARCH_PROJECTS is on.
// The shared client already unwraps the server's ApiResponse envelope.
const data = <T>(response: { data: T }) => response.data
const base = '/api/v1/research/deep-research-projects'

export type EvidenceProjectStatus =
  | 'Created' | 'Planning' | 'AwaitingPlanApproval' | 'Searching' | 'Resolving' | 'Screening' | 'Expanding' | 'RetrievingFullText'
  | 'Extracting' | 'Appraising' | 'AwaitingMatrixApproval' | 'MatrixApproved' | 'Paused' | 'Cancelled' | 'Failed' | 'BudgetExceeded'
  // The report stages, which follow an approved matrix when the server has reports switched on.
  | 'Synthesising' | 'TestingGaps' | 'Outlining' | 'Writing' | 'Validating' | 'Reviewing' | 'ReportReady' | 'ReportBlocked'

export type EvidenceStageName =
  | 'Plan' | 'Strategy' | 'Retrieval' | 'Resolve' | 'Screening' | 'Expansion' | 'FullText' | 'Extraction' | 'Appraisal'
  | 'Synthesis' | 'GapTest' | 'Outline' | 'Writing' | 'Validation' | 'QualityReview'

export interface EvidenceStage {
  stage: EvidenceStageName
  /** Running | Completed | Interrupted | Failed */
  status: string
  attempt: number
  startedAt: string | null
  endedAt: string | null
  elapsedSeconds: number
  /** Null until the stage has finished at least one item. */
  estimatedRemainingSeconds: number | null
  itemsTotal: number
  itemsDone: number
  cacheHits: number
  tokensIn: number
  tokensOut: number
  costUsd: number
  error: string | null
}

export interface EvidenceBudget { budgetTokens: number; spentTokens: number; budgetCostUsd: number; spentCostUsd: number }

/** Every number is counted from stored records on the server. */
export interface EvidenceCounts {
  identified: number; afterDeduplication: number; unresolvable: number; retracted: number; overCap: number
  screened: number; included: number; excluded: number; fullTextObtained: number; abstractOnly: number
  extracted: number; evidenceRecords: number
  /** Of `identified`, the records reached through the citation links of included papers. Absent from older servers. */
  identifiedByCitationChaining?: number
}

export interface EvidenceProject {
  id: string; topic: string; reportType: string; academicLevel: string; citationStyle: string
  status: EvidenceProjectStatus
  currentStage: string | null
  activity: string | null
  resumeStatus: string | null
  autoApprovePlan: boolean
  error: string | null
  createdAt: string; startedAt: string | null; updatedAt: string
  elapsedSeconds: number
  budget: EvidenceBudget
  stages: EvidenceStage[]
  counts: EvidenceCounts
}

export interface EvidenceProjectSummary {
  id: string; topic: string; reportType: string; academicLevel: string; status: EvidenceProjectStatus
  activity: string | null; createdAt: string; updatedAt: string
}

export interface ResearchPlanContent {
  problem: string
  discipline: string
  constructs: { name: string; definition: string }[]
  variables: { name: string; role: string; symbol?: string | null }[]
  questions: string[]
  objectives: string[]
  scope: { population: string; geography: string; timeframe: string }
  theories: string[]
  approachRecommendation: 'Quantitative' | 'Qualitative' | 'MixedMethods'
  ambiguities: string[]
  clarifyingQuestions: string[]
}

export interface EvidencePlan {
  id: string; version: number; author: string; approvedAt: string | null; createdAt: string
  content: ResearchPlanContent
}

export interface SearchStrategyContent {
  conceptBlocks: { concept: string; terms: string[] }[]
  queryFamilies: { name: string; purpose: string; queries: string[] }[]
  dateRange: { fromYear: number | null; toYear: number | null }
  inclusionCriteria: string[]
  exclusionCriteria: string[]
}

export interface EvidenceSearchExecution {
  id: string; source: string; queryFamily: string; queryText: string; filters: string | null; isGapTest: boolean
  executedAt: string; resultCount: number | null; returnedCount: number; durationMs: number; error: string | null
}

export interface EvidenceSearchLog {
  strategy: SearchStrategyContent | null
  executions: EvidenceSearchExecution[]
  counts: EvidenceCounts
  exclusionReasons: Record<string, number>
}

export type VerificationStatus = 'FullTextVerified' | 'AbstractVerified' | 'MetadataVerified' | 'Unverified'

export interface EvidenceStatistic { type: string; value: string; ci: string | null; p: string | null; n: string | null }

export interface EvidenceRecord {
  id: string; fieldType: string; text: string
  /** Copied from the paper; the server keeps a record only when this text was found in what was read. */
  excerpt: string
  location: string
  verificationStatus: VerificationStatus
  statistics: EvidenceStatistic[]
}

export interface EvidenceMatrixRow {
  paperId: string; publicationId: string; rank: number | null
  title: string; authors: string[]; year: number | null; venue: string | null; doi: string | null
  publicationType: string
  /** True, false, or null when it cannot be told from the index record. */
  isPeerReviewed: boolean | null
  venueIndexed: string
  /** The search found a preprint or deposit and the journal-published version is used instead. */
  publishedVersionPreferred: boolean
  originalDoi: string | null
  decision: string; justification: string | null; directness: string
  verificationStatus: VerificationStatus
  fullTextHeld: boolean; licence: string | null
  design: string | null; population: string | null; sample: string | null; keyFinding: string | null
  statistic: string | null; limitation: string | null
  /** R5: "Some concerns (RoB 2)"; "Not appraised" when the appraisal did not run for this paper; "Not yet appraised" when appraisal is off. */
  riskOfBias: string
  addedByUser: boolean; excludedByUser: boolean; extracted: boolean
  evidence: EvidenceRecord[]
  /** R5: the study's critical appraisal, with the tool chosen for its design; null when there is none. */
  appraisal?: EvidenceAppraisal | null
}

export interface EvidenceAppraisal {
  /** RandomisedTrial, NonRandomisedIntervention, Cohort, CrossSectional, Qualitative, SystematicReview or Other. */
  design: string
  tool: string
  /** In the tool's own words: Low, SomeConcerns, High; ROBINS-I also Moderate, Serious, Critical. */
  overall: string
  overallReason: string
  /** FullText or Abstract: what the appraiser read. */
  basis: string
  domains: EvidenceAppraisalDomain[]
}

export interface EvidenceAppraisalDomain {
  label: string
  rating: string
  rationale: string
  /** The paper's own sentence, shown only when the server found it in the text. */
  quote: string | null
  quoteVerified: boolean | null
  /** Why the server changed the appraiser's rating, when it did. */
  note: string | null
}

export interface EvidenceMatrix { status: EvidenceProjectStatus; canApprove: boolean; rows: EvidenceMatrixRow[]; counts: EvidenceCounts }

/** One block of the finished report. Text may carry *italic* and **bold**. */
export interface ReportBlock {
  type: 'title' | 'subtitle' | 'heading' | 'paragraph' | 'bullets' | 'numbered' | 'checklist' | 'table' | 'note' | 'reference' | 'pagebreak'
  text: string | null
  level: number
  items: string[] | null
  columns: string[] | null
  rows: string[][] | null
}

export interface ReportDocument { title: string; blocks: ReportBlock[]; wordCount: number; publishable: boolean; generatedAt: string }

export interface ReportFinding { rule: string; severity: 'HardStop' | 'Warning'; section: string; message: string; quote: string | null }

/** What the checks found, and what this report was produced without. */
export interface ReportValidation {
  findings: ReportFinding[]
  hardStops: number
  warnings: number
  wordCount: number
  citedPublications: number
  citedEvidenceRecords: number
  citedSentenceShare: number
  peerReviewedShare: number
  missingInputs: string[]
  notYetBuilt: string[]
  /** R4: how many claim–evidence pairs the citation judge read, and what it said; null when it did not run. */
  claimChecks?: ClaimCheckSummary | null
  /** R5: the examiner's mark against the rubric (out of 100); null when the review did not run. */
  qualityReview?: QualityReviewSummary | null
}

export interface RubricAreaScore { area: string; label: string; points: number; max: number; reason: string }

export interface QualityReviewSummary {
  /** Out of 100, capped at 49 when a check that blocks publication failed. */
  score: number
  rawScore: number
  capped: boolean
  reviews: number
  repairPasses: number
  repairedSections: string[]
  /** Issues still open after the last review. */
  majorIssues: number
  minorIssues: number
  areas: RubricAreaScore[]
  summary: string
  model: string | null
  sameModelAsWriter: boolean
  failed: boolean
  outcome: string | null
}

export interface ClaimCheckSummary {
  pairs: number
  judged: number
  notJudged: number
  supported: number
  partiallySupported: number
  notSupported: number
  contradicted: number
  cannotVerify: number
  /** Why some pairs were not judged, or null. */
  limit: string | null
  retractionsChecked: number | null
  retractionsFailed: number | null
}

export interface EvidenceReport {
  status: EvidenceProjectStatus
  /** False when a check that blocks publication failed: the report is a review copy. */
  publishable: boolean
  wordCount: number
  generatedAt: string
  document: ReportDocument
  validation: ReportValidation | null
}

export interface CreateEvidenceProjectPayload {
  topic: string
  reportType?: string
  academicLevel?: string
  citationStyle?: string
  autoApprovePlan?: boolean
}

export const evidenceEngineApi = {
  create: (payload: CreateEvidenceProjectPayload) => client.post<EvidenceProject>(base, payload).then(data),
  list: (take = 20) => client.get<EvidenceProjectSummary[]>(base, { params: { take } }).then(data),
  get: (id: string) => client.get<EvidenceProject>(`${base}/${id}`).then(data),
  plan: (id: string) => client.get<EvidencePlan>(`${base}/${id}/plan`).then(data),
  /** With `content`, the edited plan is checked on the server and saved as a new version before the search starts. */
  approvePlan: (id: string, content?: ResearchPlanContent) =>
    client.post<EvidenceProject>(`${base}/${id}/plan/approve`, content ? { content } : {}).then(data),
  matrix: (id: string) => client.get<EvidenceMatrix>(`${base}/${id}/matrix`).then(data),
  setExcluded: (id: string, paperId: string, excluded: boolean) =>
    client.post<EvidenceMatrix>(`${base}/${id}/matrix/papers/${paperId}/exclude`, { excluded }).then(data),
  addPaper: (id: string, doi: string) => client.post<EvidenceProject>(`${base}/${id}/matrix/papers`, { doi }).then(data),
  approveMatrix: (id: string) => client.post<EvidenceProject>(`${base}/${id}/matrix/approve`).then(data),
  searchLog: (id: string) => client.get<EvidenceSearchLog>(`${base}/${id}/search-log`).then(data),
  report: (id: string) => client.get<EvidenceReport>(`${base}/${id}/report`).then(data),
  /** The report as a Word file. */
  reportDocx: (id: string) => client.get<Blob>(`${base}/${id}/report/docx`, { responseType: 'blob' }).then(data),
  pause: (id: string) => client.post<EvidenceProject>(`${base}/${id}/pause`).then(data),
  resume: (id: string) => client.post<EvidenceProject>(`${base}/${id}/resume`).then(data),
  cancel: (id: string) => client.post<EvidenceProject>(`${base}/${id}/cancel`).then(data),
}
