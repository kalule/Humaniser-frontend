export interface SlrExaminerCriterion {
  key: string
  name: string
  awarded: number
  maxMarks: number
  evidence: string
  deductions: string[]
  corrections: string[]
}

export interface SlrExaminerAssessment {
  totalAwarded: number
  maxTotal: number
  percentage: number
  band: string
  summary: string
  criteria: SlrExaminerCriterion[]
}

export type SystematicReviewStatus = 'Draft' | 'InProgress' | 'Completed'
export type SystematicReviewType = 'Systematic' | 'Scoping' | 'Rapid' | 'Integrative' | 'Qualitative'
export type ReviewCreationPath = 'PrismaFirst' | 'DatabaseSearch' | 'UploadOwn'

export interface SystematicReview {
  id:               string
  researchQuestion: string | null
  /** Display name set by Rename; null/absent means the research question is the name. */
  title?:           string | null
  status:           SystematicReviewStatus
  creationPath:     ReviewCreationPath
  paperCount:       number
  createdAt:        string
  updatedAt:        string
  /** Optional link to a research project (research-platform W1.4). */
  researchProjectId?: string | null
  /** List-page stage (additive; absent on older backends). */
  stage?:         ReviewStage
  /** Papers passing every criterion at the latest screening stage; null/absent when nothing is screened. */
  includedCount?: number | null
  /** Records that came from the home library rather than a database search. */
  importedCount?: number
}

export type ReviewStage = 'NeedsSearch' | 'Searching' | 'Screening' | 'Extracting' | 'Drafting' | 'Complete'

// ── Eligibility Criteria step ────────────────────────────────────────────────

export type CriterionType   = 'Population' | 'Intervention' | 'Comparator' | 'Outcome' | 'StudyDesign' | 'Custom'
export type SearchStringUse = 'ScreeningOnly' | 'DatabaseFilter'

export interface EligibilityCriterion {
  id:              string
  type:            CriterionType
  name:            string
  description:     string
  include:         string | null
  exclude:         string | null
  searchStringUse: SearchStringUse
  sortOrder:       number
  createdAt:       string
  /** Screening decisions (either stage, not Pending) made against this criterion. Absent on older backends. */
  decidedCount?:   number
}

export interface KnownStudy {
  title: string
  doi?:  string | null
}

export interface ReviewProtocol {
  databasesSearched: string[]
  dateRangeStart:    string | null
  dateRangeEnd:      string | null
  minCitations:      number
  abstractRequired:  boolean
  language?:         string | null
  /** Why the search is limited to these publication years; required when a limit is set, printed in Methods. */
  dateRangeRationale?: string | null
  /** Studies the search should find (title, optional DOI); whether each was retrieved is checked after every fetch (PRISMA-S). */
  knownStudies?:     KnownStudy[] | null
  /** When the protocol was locked (manually, or by the first search). Absent/null = unlocked. */
  lockedAt?:         string | null
}

export interface SystematicReviewDetail extends SystematicReview {
  protocol:                 ReviewProtocol
  criteria:                 EligibilityCriterion[]
  searchStrings:            SearchStringItem[]
  latestDedupeRun:          DedupeRun | null
  screeningSummary:         ScreeningSummary | null
  fullTextScreeningSummary: ScreeningSummary | null
  extractionVariables:      ExtractionVariable[]
  extractionSummary:        ExtractionSummary | null
  extractionSkipped:        boolean
  riskOfBiasSummary:        RiskOfBiasSummary | null
  riskOfBiasSkipped:        boolean
  evidenceGradingSummary:   EvidenceGradingSummary | null
  evidenceGradingSkipped:   boolean
  manuscript:               Manuscript | null
  // stepId -> ISO timestamp a reviewer last confirmed that step — informational, never gates "Next".
  checkpoints:              Record<string, string>
  riskOfBiasTool:           RiskOfBiasTool
  reviewType?:              SystematicReviewType
  /** Why the appraisal tool is what it is, from the included studies' designs; null when they say nothing either way. */
  riskOfBiasToolNote?:      string | null
  /** The risk-of-bias counts for the tool the review uses (riskOfBiasSummary is the RoB 2 table only). */
  appraisalSummary?:        AppraisalSummary | null
  /** The grading counts with no-evidence and stale outcomes separated out (evidenceGradingSummary counts them as pending). */
  gradingSummary?:          GradingSummary | null
  /** Where the manuscript stands: how many sections, whether it is being written, whether the review changed since. */
  manuscriptStatus?:        ManuscriptStatus | null
  /** The student chose not to do citation chaining (it is optional). Reversible. */
  snowballSkipped?:         boolean
  /** Where citation chaining stands; null until there are included studies or found records. */
  snowball?:                SnowballSummary | null
}

export interface SuggestedCriterion {
  type:        CriterionType
  name:        string
  description: string
  include:     string | null
  exclude:     string | null
}

// Recorded only once a search has already been executed — PROSPERO-style amendment log.
// Never blocks an edit; purely observational (see SystematicReviewService.RecordAmendmentAsync).
export interface ProtocolAmendment {
  id:        string
  field:     string
  oldValue:  string | null
  newValue:  string | null
  changedAt: string
  /** Why the change was made; required once the protocol is locked. */
  reason?:   string | null
}

/** Whether a database can be searched on this deployment (Scopus needs an institutional API key). */
export interface SourceAvailability {
  name:      string
  available: boolean
  reason:    string | null
}

// ── Form Search Strings step ─────────────────────────────────────────────────
// Search strings are independent, user-manageable query blocks belonging to the
// review — not bound to a specific source. Source execution happens later, in
// the Fetch Papers step.

export interface SearchStringItem {
  id:           string
  terms:        string[]
  queryText:    string
  isUserEdited: boolean
  isValid:      boolean
  sortOrder:    number
  createdAt:    string
  maxResults?:  number
}

/** Records a database reports for a search before fetching; count is null where it can't be counted (note says why). */
export interface SearchCount {
  source: string
  count:  number | null
  /** More records than Fetch takes from this database for one search. */
  capped: boolean
  note:   string | null
}

// Archived by "Regenerate with AI" just before it replaces the live SearchString rows — preserves
// the literal query and fetch count for PRISMA search-strategy reproducibility.
export interface SearchStringHistoryItem {
  id:                string
  queryText:         string
  terms:             string[]
  fetchedPaperCount: number
  archivedAt:        string
}

// ── Fetch Papers step ────────────────────────────────────────────────────────

export interface FetchedPaper {
  id: string
  title: string
  authors: string
  publicationDate: string
  journal: string
  doi: string
  source: string
  typeBadge: string
  citations: number
  abstract: string
  searchStringId: string
  isLibrary: boolean
  // Deduplication & filters step (additive; absent on older backends).
  isDuplicate?:        boolean
  /** "DOI match", "PubMed ID match", "OpenAlex ID match" or "Title match". */
  duplicateReason?:    string | null
  duplicateOfPaperId?: string | null
  /** The copy that was kept. */
  duplicateOf?:        { id: string; title: string; source: string; publicationDate: string } | null
  /** "No abstract", "Abstract fetch failed", "Publication date" or "Citation threshold". */
  exclusionReason?:    string | null
  /** The student said a title match was a different work. */
  keepSeparate?:       boolean
}

export type PaperListFilter = 'web' | 'library' | 'duplicates' | 'excluded' | 'ready'

export interface FetchStatus {
  isFetching: boolean
  fetchedQueries: string[] // IDs of search strings that have been fetched
  sourceCounts: Record<string, number>
  totalFetched: number
  truncatedSources: string[] // sources that hit the per-query result cap — recall may be incomplete
  // Run state and report (additive; absent on older backends).
  fetchStartedAt?:     string | null
  fetchFinishedAt?:    string | null
  /** Why the last run stopped early, in words; null when it finished. */
  lastFetchError?:     string | null
  /** Marked as fetching but never finished long after starting (the worker died). Fetching again is allowed. */
  stalled?:            boolean
  /** One row per search × database from the most recent run. */
  lastRun?:            SearchRunRow[]
  /** Searches whose text changed after they last ran. */
  changedSearchIds?:   string[]
  /** Searches that have never run. */
  notYetRunSearchIds?: string[]
}

/** What one search returned from one database in a fetch run. */
export interface SearchRunRow {
  searchStringId: string | null
  queryText:      string
  source:         string
  hitsReturned:   number
  recordsAdded:   number
  cap:            number | null
  wasCapped:      boolean
  failed:         boolean
  error:          string | null
  ranAt:          string
  /** How the search ended (#118.2). Absent from older backends; see runOutcome. */
  outcome?:       SearchRunOutcome | null
  /** PRISMA-S: the query exactly as sent to this database, its own total, pages fetched, whether every page was fetched,
   *  the filters applied, and the database's own warnings or errors. Absent from older backends. */
  translatedQuery?: string | null
  totalAvailable?:  number | null
  pagesFetched?:    number
  exhausted?:       boolean
  filters?:         string | null
  messages?:        string[] | null
}

export type SearchRunOutcome = 'Complete' | 'Capped' | 'NoResults' | 'Failed' | 'QueryNotAccepted' | 'SearchedWithOlderMethod'

export interface PaginatedPapers {
  items: FetchedPaper[]
  total: number
  page: number
  pageSize: number
}

// ── Deduplication & mechanical filters step ──────────────────────────────────
// Filter fields themselves (min citations, abstract required, date range) are NOT
// duplicated here — they live on ReviewProtocol, edited via updateProtocol from both this
// step and the Eligibility Criteria step's Selection Filters panel. DedupeRun does carry a
// read-only *snapshot* of the filter values that produced it (filter*), so the UI can detect
// "filters changed since this run" even after a page reload, without trusting client memory.

export interface DedupeRun {
  id:                          string
  fetchedRecordCount:          number
  duplicatesRemovedByDoi:      number
  duplicatesRemovedByTitle:    number
  excludedWithoutAbstract:     number
  excludedByPublicationDate:   number
  excludedByCitationThreshold: number
  excludedByLanguage?:         number
  readyForScreeningCount:      number
  filterDateRangeStart:        string | null
  filterDateRangeEnd:          string | null
  filterMinCitations:          number
  filterAbstractRequired:      boolean
  filterLanguage?:             string | null
  runAt:                       string
  /** Of the abstract exclusions, records whose abstract could not be downloaded (fetching again can recover them). */
  abstractFetchFailed?:        number
}

// ── Title & abstract screening step ──────────────────────────────────────────
// A paper's overall decision is derived from its per-criterion verdicts on the
// backend, never set directly — see SystematicReviewService.ComputeOverall.

export type ScreeningVerdict = 'Pending' | 'Match' | 'NoMatch' | 'Uncertain'
export type OverallScreeningDecision = 'Pending' | 'Included' | 'Excluded' | 'NeedsManualReview'

export interface EvidenceSpan {
  id:       string
  quote:    string
  location: string | null
}

export interface ScreeningDecision {
  id:               string
  criterionId:      string
  criterionName:    string
  verdict:          ScreeningVerdict
  aiRationale:      string | null
  isManualOverride: boolean
  evidenceSpans:    EvidenceSpan[]
  aiModel?:         string | null
  promptVersion?:   string | null
}

export interface ScreeningRecord {
  paperId:         string
  title:           string
  authors:         string
  publicationDate: string
  journal:         string
  doi:             string
  source:          string
  typeBadge:       string
  citations:       number
  abstract:        string
  overall:         OverallScreeningDecision
  decisions:       ScreeningDecision[]
}

export interface ScreeningSummary {
  total:             number
  pending:           number
  included:          number
  excluded:          number
  needsManualReview: number
  manual:            number
  /** Reviewer-led screening was stopped on purpose; the unscreened records are the ones left at that point. The review may move on. */
  stopped?:          boolean
}

export interface PaginatedScreening {
  items:    ScreeningRecord[]
  total:    number
  page:     number
  pageSize: number
  summary:  ScreeningSummary
}

/** What an AI suggestion run would cover and cost, from the server's own selection (#118.6e). */
export interface AiRunEstimate {
  records: number
  credits: number
  minimumCredits: number
  papersPerCredit: number
  /** Reviewer-led: only the next records in the suggested order are sent, at most maxRecords. */
  batchLimited: boolean
  maxRecords: number
  defaultRecords: number
}

export interface ScreeningRunStatus {
  isRunning: boolean
  done:      number
  total:     number
}

// ── Screening agreement check (dual-reviewer QA overlay) ────────────────────
// An independent second AI pass over already-screened Title & Abstract decisions, run on
// demand purely to measure inter-rater agreement (Cohen's kappa) — it never changes a
// decision's actual verdict. Disagreements surface here for manual reconciliation via the
// existing per-cell override already used elsewhere on this step.

export interface ScreeningAgreementRunStatus {
  isRunning: boolean
  done:      number
  total:     number
}

export interface ScreeningAgreementDisagreement {
  decisionId:          string
  paperId:             string
  paperTitle:          string
  criterionName:       string
  firstPassVerdict:    ScreeningVerdict
  secondPassVerdict:   ScreeningVerdict
  firstPassRationale:  string | null
  secondPassRationale: string | null
}

export interface ScreeningAgreementSummary {
  compared:         number
  agreements:       number
  disagreements:    number
  percentAgreement: number
  cohensKappa:      number | null
  disagreementList: ScreeningAgreementDisagreement[]
}

// ── Full text screening step ─────────────────────────────────────────────────
// Reuses ScreeningDecision/ScreeningVerdict from the title/abstract stage above — only the
// per-paper PDF-availability state and query/summary shapes are stage-specific.

export type FullTextStatus = 'PdfUnavailable' | 'PdfUploaded'
export type FullTextScreeningFilter = 'all' | 'needsPdf' | 'abstractOnly' | 'included' | 'excluded'

export interface FullTextScreeningRecord {
  paperId:             string
  title:               string
  authors:             string
  publicationDate:     string
  journal:             string
  doi:                 string
  source:              string
  typeBadge:           string
  citations:           number
  abstract:            string
  fullTextStatus:      FullTextStatus
  useAbstractFallback: boolean
  overall:             OverallScreeningDecision
  decisions:           ScreeningDecision[]
  /** "Uploaded PDF" or "Open-access copy (found automatically)". Null when there is no full text. */
  fullTextSource?:     string | null
}

export interface FullTextScreeningSummary extends ScreeningSummary {
  needsPdf:     number
  abstractOnly: number
}

export interface PaginatedFullTextScreening {
  items:    FullTextScreeningRecord[]
  total:    number
  page:     number
  pageSize: number
  summary:  FullTextScreeningSummary
}

export interface FullTextScreeningRunStatus {
  isRunning: boolean
  done:      number
  total:     number
  skipped:   number
}

// ── Shared review-wide summary bar ───────────────────────────────────────────
// Meant to persist visually from this step through Data Extraction, Risk of Bias, Evidence
// Grading, and Write SLR — Extracted/Outcomes read 0 until those steps exist.

export interface ReviewSummary {
  retrieved: number
  ready:     number
  /** Passed title and abstract screening. */
  included:  number
  extracted: number
  outcomes:  number
  /** Included at full text: the studies extraction, appraisal and synthesis use. Absent from older servers. */
  fullTextIncluded?: number
}

// ── Data Extraction step ─────────────────────────────────────────────────────
// Operates over the same candidate paper set as Full Text Screening (Title/Abstract-Included,
// with usable text via an uploaded PDF or abstract fallback). ExtractionVariable is a
// user/AI-defined column; ExtractedValueItem is one (paper × variable) cell.

export interface ExtractionVariable {
  id:           string
  name:         string
  isAiSuggested: boolean
  isOutcome:    boolean
  sortOrder:    number
  createdAt:    string
  /** What to read and how to write it (unit, format). Sent to the model with the name. */
  description?: string | null
}

export type ExtractionSourceType = 'Abstract' | 'FullText'

export interface ExtractedValueItem {
  id:               string
  variableId:       string
  value:            string | null
  sourceExcerpt:    string | null
  sourceType:       ExtractionSourceType
  isManualOverride: boolean
  attempted:        boolean
  aiModel?:         string | null
  promptVersion?:   string | null
  /** The model read the text and the variable is not in it. */
  notReported?:     boolean
  /** Whether the quote was found in the text that was read. Null when there is no quote. */
  quoteVerified?:   boolean | null
  /** When the reviewer confirmed or edited this value. */
  checkedAt?:       string | null
  /** What the model first read, kept when the reviewer edits the value. */
  aiValue?:         string | null
}

export interface ExtractionRecord {
  paperId:             string
  title:               string
  authors:             string
  publicationDate:     string
  journal:             string
  doi:                 string
  source:              string
  typeBadge:           string
  citations:           number
  abstract:            string
  fullTextStatus:      FullTextStatus
  useAbstractFallback: boolean
  values:              ExtractedValueItem[]
}

/// A variable the AI proposes for data extraction. `isOutcome` marks the ones that record a RESULT
/// the review measures (efficacy, symptom scores, adverse events) rather than a descriptive field —
/// those become the rows Evidence Grading rates.
export interface SuggestedExtractionVariable {
  name:      string
  isOutcome: boolean
}

export interface ExtractionSummary {
  total:        number
  extracted:    number
  needsPdf:     number
  abstractOnly: number
  // Papers with neither an uploaded PDF nor any abstract text. Distinct from needsPdf (no source
  // decision made yet): these have one, and it resolves to nothing readable, so no re-run can
  // ever extract them. Counted separately so the step can name the problem instead of waiting.
  noUsableText: number
  /** Studies with readable text that still have a value the model has not tried: what a run would read. */
  readyToRun?:   number
  /** Values whose quote was not found in the text and that the reviewer has not checked. */
  toCheck?:      number
  checked?:      number
  valuesTotal?:  number
  edited?:       number
  fromFullText?: number
  fromAbstract?: number
  aiModel?:      string | null
}

export type ExtractionFilter = 'all' | 'needsPdf' | 'abstractOnly'

export interface PaginatedExtraction {
  items:    ExtractionRecord[]
  total:    number
  page:     number
  pageSize: number
  summary:  ExtractionSummary
}

export interface ExtractionFailure { paperId: string; title: string; reason: string }

/** What the last run did. Kept until the next run writes its own. */
export interface ExtractionRunResult {
  attempted: number
  extracted: number
  failed:    ExtractionFailure[]
  noText:    number
  cancelled: boolean
  ranAt:     string | null
  truncated: number
}

export interface ExtractionRunStatus {
  isRunning: boolean
  done:      number
  total:     number
  skipped:   number
  result?:   ExtractionRunResult | null
  error?:    string | null
}

export interface ExtractionVariableImpact { values: number; edited: number; gradeAssessments: number; effectData: number }

export interface ExtractionVariableDraft { name: string; isAiSuggested?: boolean; isOutcome?: boolean; description?: string | null }

/** Edit a value (value), confirm it as read (confirm), or put back what the model read (restoreAi). */
export interface ExtractedValueUpdate { value?: string | null; confirm?: boolean; restoreAi?: boolean }

// ── Risk of Bias Assessment step ─────────────────────────────────────────────
// One rating per (ImportedPaper × fixed RoB 2 domain) — mirrors ScreeningDecision/verdict shape,
// but Domain is a fixed enum rather than a user-defined criterion, since every review assesses
// the same five domains. Operates over the same candidate paper set as Data Extraction.

export type RiskOfBiasDomain =
  | 'RandomizationProcess' | 'DeviationsFromIntendedInterventions' | 'MissingOutcomeData'
  | 'MeasurementOfTheOutcome' | 'SelectionOfReportedResult'

export type RiskOfBiasRating = 'Pending' | 'Low' | 'SomeConcerns' | 'High'

export interface RiskOfBiasDomainRating {
  id:               string
  domain:           RiskOfBiasDomain
  rating:           RiskOfBiasRating
  aiRationale:      string | null
  isManualOverride: boolean
  aiModel?:         string | null
  promptVersion?:   string | null
}

export interface RiskOfBiasRecord {
  paperId:             string
  title:               string
  authors:             string
  publicationDate:     string
  journal:             string
  doi:                 string
  source:              string
  typeBadge:           string
  citations:           number
  abstract:            string
  fullTextStatus:      FullTextStatus
  useAbstractFallback: boolean
  overall:             RiskOfBiasRating
  ratings:             RiskOfBiasDomainRating[]
}

export interface RiskOfBiasSummary {
  total:        number
  pending:      number
  noUsableText: number
  low:          number
  someConcerns: number
  high:         number
  needsPdf:     number
  abstractOnly: number
}

export type RiskOfBiasTool = 'RobTwo' | 'RobinsI' | 'JbiCrossSectional' | 'CaspQualitative' | 'Mmat'

// ── Risk of bias step, both tools through one set of shapes ──────────────────
// Ratings are named by level ("Low", "SomeConcerns", "Serious", ...) and domains by key; which tool applies is the review's riskOfBiasTool.

export interface AppraisalRating {
  id:               string
  domain:           string
  domainLabel:      string
  domainIndex:      number
  rating:           string
  /** What the model rated, kept when the reviewer changed the rating. */
  aiRating:         string | null
  aiRationale:      string | null
  supportingQuote:  string | null
  /** False also when the most favourable rating has no quote behind it. */
  quoteVerified:    boolean | null
  isManualOverride: boolean
  checkedAt:        string | null
  /** True when the model read the full text, false when only the abstract. */
  readFromFullText: boolean | null
  aiModel:          string | null
  promptVersion:    string | null
}

export interface AppraisalRecord {
  paperId:             string
  title:               string
  authors:             string
  publicationDate:     string
  journal:             string
  doi:                 string
  source:              string
  typeBadge:           string
  citations:           number
  abstract:            string
  fullTextStatus:      FullTextStatus
  useAbstractFallback: boolean
  overall:             string
  overallReason:       string
  overallAdvice:       string | null
  ratings:             AppraisalRating[]
}

export interface AppraisalSummary {
  tool:         RiskOfBiasTool
  total:        number
  pending:      number
  assessed:     number
  /** Studies at each overall level, by level name (Pending included). */
  levels:       Record<string, number>
  needsPdf:     number
  abstractOnly: number
  noUsableText: number
  /** Studies with readable text that still have a domain the model has not tried: what a run would read. */
  readyToRun:   number
  /** Ratings whose quote was not found in the text and that the reviewer has not checked. */
  toCheck:      number
  checked:      number
  edited:       number
  ratingsTotal: number
  fromFullText: number
  fromAbstract: number
  aiModel:      string | null
}

export interface PaginatedAppraisal {
  items:    AppraisalRecord[]
  total:    number
  page:     number
  pageSize: number
  summary:  AppraisalSummary
  toolDesignMismatchWarning: string | null
}

export interface AppraisalFailure { paperId: string; title: string; reason: string }

export interface AppraisalRunResult {
  attempted: number
  assessed:  number
  failed:    AppraisalFailure[]
  noText:    number
  cancelled: boolean
  ranAt:     string | null
  truncated: number
}

export interface AppraisalRunStatus {
  isRunning: boolean
  done:      number
  total:     number
  skipped:   number
  result?:   AppraisalRunResult | null
  error?:    string | null
}

/** Set a rating (rating), confirm it as read (confirm), or put back the model's rating (restoreAi). */
export interface AppraisalRatingUpdate { rating?: string; confirm?: boolean; restoreAi?: boolean }

export interface AppraisalClearImpact { tool: RiskOfBiasTool; ratings: number; edited: number; studies: number; gradeAssessments: number }

// ── Risk of bias step, both tools through one set of shapes ──────────────────
// Ratings are named by level ("Low", "SomeConcerns", "Serious", ...) and domains by key; which tool applies is the review's riskOfBiasTool.

export interface AppraisalRating {
  id:               string
  domain:           string
  domainLabel:      string
  domainIndex:      number
  rating:           string
  /** What the model rated, kept when the reviewer changed the rating. */
  aiRating:         string | null
  aiRationale:      string | null
  supportingQuote:  string | null
  /** False also when the most favourable rating has no quote behind it. */
  quoteVerified:    boolean | null
  isManualOverride: boolean
  checkedAt:        string | null
  /** True when the model read the full text, false when only the abstract. */
  readFromFullText: boolean | null
  aiModel:          string | null
  promptVersion:    string | null
}

export interface AppraisalRecord {
  paperId:             string
  title:               string
  authors:             string
  publicationDate:     string
  journal:             string
  doi:                 string
  source:              string
  typeBadge:           string
  citations:           number
  abstract:            string
  fullTextStatus:      FullTextStatus
  useAbstractFallback: boolean
  overall:             string
  overallReason:       string
  overallAdvice:       string | null
  ratings:             AppraisalRating[]
}

export interface AppraisalSummary {
  tool:         RiskOfBiasTool
  total:        number
  pending:      number
  assessed:     number
  /** Studies at each overall level, by level name (Pending included). */
  levels:       Record<string, number>
  needsPdf:     number
  abstractOnly: number
  noUsableText: number
  /** Studies with readable text that still have a domain the model has not tried: what a run would read. */
  readyToRun:   number
  /** Ratings whose quote was not found in the text and that the reviewer has not checked. */
  toCheck:      number
  checked:      number
  edited:       number
  ratingsTotal: number
  fromFullText: number
  fromAbstract: number
  aiModel:      string | null
}

export interface PaginatedAppraisal {
  items:    AppraisalRecord[]
  total:    number
  page:     number
  pageSize: number
  summary:  AppraisalSummary
  toolDesignMismatchWarning: string | null
}

export interface AppraisalFailure { paperId: string; title: string; reason: string }

export interface AppraisalRunResult {
  attempted: number
  assessed:  number
  failed:    AppraisalFailure[]
  noText:    number
  cancelled: boolean
  ranAt:     string | null
  truncated: number
}

export interface AppraisalRunStatus {
  isRunning: boolean
  done:      number
  total:     number
  skipped:   number
  result?:   AppraisalRunResult | null
  error?:    string | null
}

/** Set a rating (rating), confirm it as read (confirm), or put back the model's rating (restoreAi). */
export interface AppraisalRatingUpdate { rating?: string; confirm?: boolean; restoreAi?: boolean }

export interface AppraisalClearImpact { tool: RiskOfBiasTool; ratings: number; edited: number; studies: number; gradeAssessments: number }

// ── ROBINS-I (Risk of Bias Assessment step, alternative tool) ────────────────
// Opt-in alternative to the RoB 2 set above, for reviews of non-randomized/observational studies
// — selected via SystematicReviewDetail.riskOfBiasTool. Mirrors the RoB 2 shapes 1:1 over
// ROBINS-I's own 7-domain / 5-level-rating vocabulary (kept separate rather than reusing RoB 2's
// types, since the two tools' domains and rating scales are methodologically distinct).

export type RiskOfBiasDomainRobinsI =
  | 'ConfoundingBias' | 'SelectionOfParticipants' | 'ClassificationOfInterventions'
  | 'DeviationsFromIntendedInterventions' | 'MissingData' | 'MeasurementOfOutcomes'
  | 'SelectionOfReportedResult'

export type RobinsIRatingValue = 'Pending' | 'Low' | 'Moderate' | 'Serious' | 'Critical' | 'NoInformation'

export interface RobinsIDomainRating {
  id:               string
  domain:           RiskOfBiasDomainRobinsI
  rating:           RobinsIRatingValue
  aiRationale:      string | null
  isManualOverride: boolean
  aiModel?:         string | null
  promptVersion?:   string | null
}

export interface RobinsIRecord {
  paperId:             string
  title:               string
  authors:             string
  publicationDate:     string
  journal:             string
  doi:                 string
  source:              string
  typeBadge:           string
  citations:           number
  abstract:            string
  fullTextStatus:      FullTextStatus
  useAbstractFallback: boolean
  overall:             RobinsIRatingValue
  ratings:             RobinsIDomainRating[]
}

export interface RobinsISummary {
  total:         number
  pending:       number
  low:           number
  moderate:      number
  serious:       number
  critical:      number
  noInformation: number
  needsPdf:      number
  abstractOnly:  number
  noUsableText:  number
}

// ── Evidence Grading step ────────────────────────────────────────────────────
// One rating per (outcome ExtractionVariable × fixed GRADE domain). Outcomes are whichever
// ExtractionVariables have isOutcome set (see ExtractionVariable above) — there's no separate
// outcome-management surface. Rated once per outcome across every contributing paper, not per
// paper, so unlike every other step this one is a flat list, not paginated.

export type GradeDomain = 'RiskOfBias' | 'Inconsistency' | 'Indirectness' | 'Imprecision' | 'PublicationBias'
export type GradeRating = 'Pending' | 'NotSerious' | 'Serious' | 'VerySerious' | 'Unclear'
export type GradeCertainty = 'Pending' | 'VeryLow' | 'Low' | 'Moderate' | 'High'

export interface GradeDomainRating {
  id:               string
  domain:           GradeDomain
  rating:           GradeRating
  aiRationale:      string | null
  isManualOverride: boolean
  aiModel?:         string | null
  promptVersion?:   string | null
}

// GRADE's upgrading factors — only ever populated for reviews using ROBINS-I (non-randomized
// studies), since RCT evidence starts at High certainty and has nothing to upgrade from. Always
// an empty array on EvidenceGradeRecord.upgradeRatings for RoB 2 reviews.
export type GradeUpgradeFactor = 'LargeEffect' | 'DoseResponseGradient' | 'OpposingPlausibleConfounding'
export type GradeUpgradeRating = 'Pending' | 'Present' | 'Absent'

export interface GradeUpgradeRatingRecord {
  id:               string
  factor:           GradeUpgradeFactor
  rating:           GradeUpgradeRating
  aiRationale:      string | null
  isManualOverride: boolean
  aiModel?:         string | null
  promptVersion?:   string | null
}

export interface EvidenceGradeRecord {
  outcomeVariableId: string
  outcomeName:       string
  studyCount:        number
  overall:           GradeCertainty
  ratings:           GradeDomainRating[]
  upgradeRatings:    GradeUpgradeRatingRecord[]
}

// ── Evidence grading, one set of shapes for downgrade domains and upgrade factors ──

export type GradingSource = 'Calculated' | 'Model' | 'You' | 'None'

export interface GradingRating {
  id:               string
  /** "Domain" (a downgrade) or "Upgrade". */
  kind:             'Domain' | 'Upgrade'
  key:              string
  label:            string
  index:            number
  rating:           string
  /** What the model or the calculation rated, kept when the reviewer changed the rating. */
  aiRating:         string | null
  aiRationale:      string | null
  source:           GradingSource
  isManualOverride: boolean
  checkedAt:        string | null
}

export interface GradingRecord {
  outcomeVariableId: string
  outcomeName:       string
  studyCount:        number
  overall:           string
  starting:          'High' | 'Low'
  certaintyReason:   string
  /** A study's value or risk-of-bias rating changed after this outcome was last graded. */
  stale:             boolean
  /** No included study reported a value for the outcome. */
  noEvidence:        boolean
  ratings:           GradingRating[]
  upgradeRatings:    GradingRating[]
}

export interface GradingSummary {
  tool:          RiskOfBiasTool
  observational: boolean
  totalOutcomes: number
  pending:       number
  veryLow:       number
  low:           number
  moderate:      number
  high:          number
  noEvidence:    number
  stale:         number
  /** Outcomes with evidence that still have a rating nobody has made: what a run would grade. */
  readyToRun:    number
  calculated:    number
  byModel:       number
  setByYou:      number
  checked:       number
  ratingsTotal:  number
  aiModel:       string | null
}

export interface GradingRecordsResponse { items: GradingRecord[]; summary: GradingSummary }

export interface GradingFailure { outcomeId: string; name: string; reason: string }

export interface GradingRunResult {
  attempted: number
  graded:    number
  failed:    GradingFailure[]
  noEvidence: number
  cancelled: boolean
  ranAt:     string | null
}

export interface GradingRunStatus {
  isRunning: boolean
  done:      number
  total:     number
  result?:   GradingRunResult | null
  error?:    string | null
}

/** Set a rating (rating), confirm it as read (confirm), or put back the model's rating (restoreAi). */
export interface GradingRatingUpdate { rating?: string; confirm?: boolean; restoreAi?: boolean }

export interface EvidenceGradingSummary {
  totalOutcomes: number
  pending:       number
  veryLow:       number
  low:           number
  moderate:      number
  high:          number
}

// ── Write SLR step ────────────────────────────────────────────────────────────
// The terminal step — a fixed set of prose sections generated from every prior step's
// accumulated data. Citation numbering ([1], [2], ...) is fixed the moment a manuscript is
// (re)generated, so regenerating a single section never renumbers citations already baked into
// another section's prose. Citations are never AI-invented — always built from the review's own
// retrieved paper metadata.

export type ManuscriptSectionKey =
  | 'Abstract' | 'Introduction' | 'Methods' | 'StudyCharacteristics' | 'RiskOfBiasByDomain'
  | 'Results' | 'Discussion' | 'Limitations' | 'Conclusion'

export interface ManuscriptSection {
  key:         ManuscriptSectionKey
  title:       string
  content:     string
  wordCount:   number
  sortOrder:   number
  generatedAt: string | null
  updatedAt:   string
  /** "Written" (the model wrote it) or "Built" (made from the review's data; free to refresh). */
  kind?:       'Written' | 'Built'
  /** The reviewer changed the text by hand. */
  isEdited?:   boolean
  /** A regenerate or refresh replaced earlier text that can be brought back. */
  hasPrevious?: boolean
  /** The text differs from what the system wrote, and what it wrote is still held. */
  canRestoreWritten?: boolean
  /** The section's target length in words (0 for built sections). */
  targetWords?: number
}

export interface ManuscriptCitation {
  paperId:         string
  index:           number
  title:           string
  authors:         string
  journal:         string
  publicationDate: string
  doi:             string
  citationText:    string
}

export interface Manuscript {
  sections:    ManuscriptSection[]
  citations:   ManuscriptCitation[]
  generatedAt: string | null
  wordCount:   number
  /** What changed in the review after this was generated, in words. Empty when the manuscript still matches the review. */
  staleReasons?: string[] | null
}

export interface ManuscriptStatus {
  sections:         number
  expectedSections: number
  generating:       boolean
  done:             number
  total:            number
  error:            string | null
  staleCount:       number
  editedSections:   number
}

export interface ManuscriptChecks {
  readinessBlockers: { type: string; detail: string }[]
  prismaIssues:      string[]
  issues:            { type: string; section: string; detail: string }[]
}

// ── Export step ──────────────────────────────────────────────────────────────
// Raw-data exports (Papers/Screening/Extraction/RiskOfBias/EvidenceGrading) are downloaded
// directly as CSV blobs — only PRISMA is structured JSON, since reviewers use it to drive their
// own flow-diagram tooling rather than reading it as a table.

export interface PrismaFlow {
  retrieved:                      number
  retrievedBySource:              Record<string, number>
  duplicatesRemovedByDoi:         number
  duplicatesRemovedByTitle:       number
  excludedWithoutAbstract:        number
  excludedByPublicationDate:      number
  excludedByCitationThreshold:    number
  readyForScreening:              number
  titleAbstractScreened:          number
  titleAbstractIncluded:          number
  titleAbstractExcluded:          number
  titleAbstractNeedsManualReview: number
  // Papers screening has not resolved yet. This and the two full-text buckets below complete each
  // stage's partition: without them the counts cannot sum to their stage total, which is what left
  // 277 records unaccounted for in a real review's flow diagram. PrismaFlowLogic.Validate asserts
  // included + excluded + needsManualReview + pending == the stage total.
  titleAbstractPending:           number
  fullTextAssessed:               number
  fullTextIncluded:               number
  fullTextExcluded:               number
  fullTextNeedsManualReview:      number
  fullTextPending:                number
  fullTextNeedsPdf:               number
}

// ── Citation Chaining (Snowballing) step ────────────────────────────────────────
// Backward (reference list) and forward (citing works) search over OpenAlex, seeded from the included studies that have a DOI.
// Runs as a background job the step polls. Each run searches a bounded number of studies and marks them, so running again takes
// the next ones. New candidates land as records with source "Snowball", are de-duplicated by the run itself, and are then
// screened in the normal title and abstract step.

export interface SnowballResult {
  sourcePapersProcessed:   number
  sourcePapersSkippedNoDoi: number
  /** Distinct papers found, by direction (a paper reached from several studies counts once). Backward + forward = uniqueFound. */
  backwardReferencesFound: number
  forwardCitationsFound:   number
  newPapersAdded:          number
  // How many seed papers had their list cut off at the per-paper cap. Non-zero means the counts
  // above are a SAMPLE, not the whole reference list — say so, or a capped result reads as
  // complete. `refsPerPaperCap` is the cap in force so the message can name the real number.
  backwardTruncatedPapers: number
  forwardTruncatedPapers:  number
  refsPerPaperCap:         number
  // Added papers whose source carried no abstract and for which one was recovered from PubMed or
  // Crossref before the filters below ran — the difference between entering screening and being
  // excluded for having no abstract.
  abstractsRecovered:      number
  // The protocol's mechanical filters applied to what THIS run added. Snowballing runs after the
  // Deduplication & filters step, so these exclusions are its own and are reported here.
  excludedWithoutAbstract:    number
  excludedByPublicationDate:  number
  excludedByCitationThreshold: number
  /** Distinct papers found across every study searched, and how many of them were already in the review. */
  uniqueFound?:     number
  alreadyInReview?: number
  /** Studies whose lookup failed (tried again next run) and studies OpenAlex has no record of. */
  failedSeeds?:     number
  notFoundSeeds?:   number
  /** Searchable included studies still not searched after this run. */
  seedsRemaining?:  number
  backward?:        boolean
  forward?:         boolean
  /** Stop was pressed: what was found is kept, the remaining studies were not searched. */
  cancelled?:       boolean
  ranAt?:           string | null
}

export interface SnowballSummary {
  /** Included studies that can be searched (they have a DOI). */
  seeds:        number
  chained:      number
  recordsAdded: number
}

export interface SnowballRunRequest {
  /** Studies to search. Omitted or empty: every searchable study not yet searched. */
  seedIds?:  string[]
  backward?: boolean
  forward?:  boolean
}

export interface SnowballSeed {
  paperId:         string
  title:           string
  doi:             string | null
  publicationDate: string
  /** Has a DOI, which is what the lookup uses. */
  searchable:      boolean
  chainedAt:       string | null
}

export type SnowballRecordStatus = 'Ready' | 'Removed' | 'Duplicate'

export interface SnowballRecord {
  paperId:         string
  title:           string
  authors:         string
  publicationDate: string
  journal:         string
  direction:       'Backward' | 'Forward'
  foundViaPaperId: string | null
  foundViaTitle:   string | null
  status:          SnowballRecordStatus
  /** For a removed record: the protocol rule that removed it ("No abstract", "Abstract fetch failed", "Publication date", "Citation threshold"). */
  reason:          string | null
}

export interface SnowballRecordsPage {
  items:     SnowballRecord[]
  total:     number
  ready:     number
  removed:   number
  duplicate: number
}

export interface SnowballRun {
  ranAt:         string
  query:         string
  hitsReturned:  number
  recordsAdded:  number
  cap:           number | null
  wasCapped:     boolean
  failed:        boolean
  error:         string | null
}

export interface RecoverAbstractsResult {
  attempted:    number
  recovered:    number
  stillMissing: number
  noDoi:        number
}

export interface SnowballStatus {
  isRunning: boolean
  /** The last completed run; kept while a new one is in flight. */
  result:    SnowballResult | null
  seedsDone?:  number
  seedsTotal?: number
  /** Why the last run produced nothing, when it did not. */
  error?:    string | null
}
