import client from './client'
import type {
  CriterionType,
  EligibilityCriterion,
  ProtocolAmendment,
  ReviewCreationPath,
  ReviewProtocol,
  SearchStringItem,
  SearchStringUse,
  SourceAvailability,
  SuggestedCriterion,
  SystematicReview,
  SystematicReviewDetail,
} from '../types/systematicReview'

type Wrap<T> = { success: boolean; data: T }
const unwrap = <T>(res: { data: Wrap<T> }): T => res.data.data ?? (res.data as unknown as T)

export interface CreateSystematicReviewPayload {
  researchQuestion?: string | null
  creationPath:      ReviewCreationPath
  researchProjectId?: string | null
}

export interface SendToProjectResult { projectId: string; added: number; alreadyInProject: number; included: number }

export interface CriterionPayload {
  type:            CriterionType
  name:            string
  description:     string
  searchStringUse: SearchStringUse
  include?:        string | null
  exclude?:        string | null
  /** Why the criterion changed; required by the API once the protocol is locked. */
  amendmentReason?: string | null
}

/** Protocol fields plus the reason for the change, required by the API once the protocol is locked. */
export type ProtocolUpdatePayload = Omit<ReviewProtocol, 'lockedAt'> & { amendmentReason?: string | null }

export const systematicReviewApi = {
  list: async (search?: string): Promise<SystematicReview[]> =>
    unwrap(await client.get<Wrap<SystematicReview[]>>('/api/v1/systematicreview', {
      params: search ? { search } : undefined,
    })),

  create: async (payload: CreateSystematicReviewPayload): Promise<SystematicReview> =>
    unwrap(await client.post<Wrap<SystematicReview>>('/api/v1/systematicreview', payload)),

  /** Adds the studies included at full text to the linked project's literature (W1.4). */
  sendToProject: async (id: string): Promise<SendToProjectResult> =>
    unwrap(await client.post<Wrap<SendToProjectResult>>(`/api/v1/systematicreview/${id}/send-to-project`)),

  /** Sets the review's display name; a blank title clears it (the research question is unchanged). */
  rename: async (id: string, title: string | null): Promise<SystematicReview> =>
    unwrap(await client.put<Wrap<SystematicReview>>(`/api/v1/systematicreview/${id}/title`, { title })),

  /** Copies the setup (question, protocol, criteria, search strings) into a new Draft review; no papers. */
  duplicate: async (id: string): Promise<SystematicReview> =>
    unwrap(await client.post<Wrap<SystematicReview>>(`/api/v1/systematicreview/${id}/duplicate`)),

  delete: async (id: string): Promise<void> => {
    await client.delete(`/api/v1/systematicreview/${id}`)
  },

  // ── Eligibility Criteria step ────────────────────────────────────────────

  getDetail: async (id: string): Promise<SystematicReviewDetail> =>
    unwrap(await client.get<Wrap<SystematicReviewDetail>>(`/api/v1/systematicreview/${id}`)),

  addCriterion: async (id: string, payload: CriterionPayload): Promise<EligibilityCriterion> =>
    unwrap(await client.post<Wrap<EligibilityCriterion>>(`/api/v1/systematicreview/${id}/criteria`, payload)),

  updateCriterion: async (id: string, criterionId: string, payload: Omit<CriterionPayload, 'type'>): Promise<EligibilityCriterion> =>
    unwrap(await client.put<Wrap<EligibilityCriterion>>(`/api/v1/systematicreview/${id}/criteria/${criterionId}`, payload)),

  deleteCriterion: async (id: string, criterionId: string, amendmentReason?: string | null): Promise<void> => {
    await client.delete(`/api/v1/systematicreview/${id}/criteria/${criterionId}`, {
      params: amendmentReason ? { amendmentReason } : undefined,
    })
  },

  updateProtocol: async (id: string, payload: ProtocolUpdatePayload): Promise<ReviewProtocol> =>
    unwrap(await client.put<Wrap<ReviewProtocol>>(`/api/v1/systematicreview/${id}/protocol`, payload)),

  /** Fixes the criteria and search strings; later edits need a reason and are logged as amendments. */
  lockProtocol: async (id: string): Promise<ReviewProtocol> =>
    unwrap(await client.post<Wrap<ReviewProtocol>>(`/api/v1/systematicreview/${id}/protocol/lock`)),

  /** Which databases this deployment can search (Scopus needs an institutional key). */
  getSourceAvailability: async (): Promise<SourceAvailability[]> =>
    unwrap(await client.get<Wrap<SourceAvailability[]>>('/api/v1/systematicreview/sources')),

  suggestCriteria: async (id: string, description: string): Promise<SuggestedCriterion[]> => {
    const res = unwrap(await client.post<Wrap<{ suggestions: SuggestedCriterion[] }>>(
      `/api/v1/systematicreview/${id}/suggest-criteria`, { description },
    ))
    return res.suggestions
  },

  getProtocolAmendments: async (id: string): Promise<ProtocolAmendment[]> =>
    unwrap(await client.get<Wrap<ProtocolAmendment[]>>(`/api/v1/systematicreview/${id}/protocol/amendments`)),

  // ── Form Search Strings step ─────────────────────────────────────────────
  // Search strings are independent, user-manageable query blocks — not bound to a source.

  listSearchStrings: async (id: string): Promise<SearchStringItem[]> =>
    unwrap(await client.get<Wrap<SearchStringItem[]>>(`/api/v1/systematicreview/${id}/search-strings`)),

  /**
   * AI-generates a fresh set of search strings from criteria, replacing all existing ones. usedFallback: the AI draft failed and
   * the server returned a basic query from criteria names (sent in the X-Search-Fallback header, so older clients are unaffected).
   */
  generateSearchStrings: async (id: string, amendmentReason?: string | null): Promise<{ strings: SearchStringItem[]; usedFallback: boolean }> => {
    const res = await client.post<Wrap<SearchStringItem[]>>(`/api/v1/systematicreview/${id}/search-strings/generate`, undefined, {
      params: amendmentReason ? { amendmentReason } : undefined,
    })
    return { strings: unwrap(res), usedFallback: String(res.headers?.['x-search-fallback'] ?? '') === 'true' }
  },

  createSearchString: async (id: string, amendmentReason?: string | null): Promise<SearchStringItem> =>
    unwrap(await client.post<Wrap<SearchStringItem>>(`/api/v1/systematicreview/${id}/search-strings`, undefined, {
      params: amendmentReason ? { amendmentReason } : undefined,
    })),

  deleteSearchString: async (id: string, stringId: string, amendmentReason?: string | null): Promise<void> => {
    await client.delete(`/api/v1/systematicreview/${id}/search-strings/${stringId}`, {
      params: amendmentReason ? { amendmentReason } : undefined,
    })
  },

  updateSearchString: async (id: string, stringId: string, queryText: string, amendmentReason?: string | null): Promise<SearchStringItem> =>
    unwrap(await client.put<Wrap<SearchStringItem>>(`/api/v1/systematicreview/${id}/search-strings/${stringId}`, { queryText, amendmentReason })),

  /** Records OpenAlex and PubMed report for this search before fetching. No AI call. */
  previewSearchCount: async (id: string, stringId: string): Promise<import('../types/systematicReview').SearchCount[]> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').SearchCount[]>>(
      `/api/v1/systematicreview/${id}/search-strings/${stringId}/preview-count`,
    )),

  addSearchTerm: async (id: string, stringId: string, term: string): Promise<SearchStringItem> =>
    unwrap(await client.post<Wrap<SearchStringItem>>(`/api/v1/systematicreview/${id}/search-strings/${stringId}/terms`, { term })),

  removeSearchTerm: async (id: string, stringId: string, termIndex: number): Promise<SearchStringItem> =>
    unwrap(await client.delete<Wrap<SearchStringItem>>(`/api/v1/systematicreview/${id}/search-strings/${stringId}/terms/${termIndex}`)),

  clearSearchString: async (id: string, stringId: string): Promise<SearchStringItem> =>
    unwrap(await client.post<Wrap<SearchStringItem>>(`/api/v1/systematicreview/${id}/search-strings/${stringId}/clear`)),

  validateSearchString: async (id: string, stringId: string, queryText: string): Promise<{ isValid: boolean; errors: string[] }> =>
    unwrap(await client.post<Wrap<{ isValid: boolean; errors: string[] }>>(
      `/api/v1/systematicreview/${id}/search-strings/${stringId}/validate`, { queryText },
    )),

  getSearchStringHistory: async (id: string): Promise<import('../types/systematicReview').SearchStringHistoryItem[]> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').SearchStringHistoryItem[]>>(
      `/api/v1/systematicreview/${id}/search-strings/history`,
    )),

  markCheckpointReviewed: async (id: string, stepId: string): Promise<Record<string, string>> =>
    unwrap(await client.post<Wrap<Record<string, string>>>(`/api/v1/systematicreview/${id}/checkpoints/${stepId}`)),

  // ── Fetch Papers step ────────────────────────────────────────────────────
  
  fetchPapers: async (id: string): Promise<{ jobId: string }> =>
    unwrap(await client.post<Wrap<{ jobId: string }>>(`/api/v1/systematicreview/${id}/fetch-papers`)),

  getFetchStatus: async (id: string): Promise<import('../types/systematicReview').FetchStatus> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').FetchStatus>>(`/api/v1/systematicreview/${id}/fetch-status`)),

  getPapers: async (
    id: string,
    params?: { queryId?: string; search?: string; filter?: import('../types/systematicReview').PaperListFilter; source?: string; page?: number; pageSize?: number }
  ): Promise<import('../types/systematicReview').PaginatedPapers> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').PaginatedPapers>>(`/api/v1/systematicreview/${id}/papers`, { params })),

  // ── Deduplication & mechanical filters step ──────────────────────────────
  // Filter fields are edited via updateProtocol above (shared with Eligibility Criteria) —
  // these two calls only run and read back the dedup/exclusion computation.

  runDedupeAndFilter: async (id: string): Promise<import('../types/systematicReview').DedupeRun> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').DedupeRun>>(`/api/v1/systematicreview/${id}/dedupe-and-filter`)),

  /** "Not a duplicate" for a title-matched record (or undo). Deduplication re-runs; the new run is returned. */
  setKeepSeparate: async (id: string, paperId: string, keepSeparate: boolean): Promise<import('../types/systematicReview').DedupeRun> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').DedupeRun>>(
      `/api/v1/systematicreview/${id}/papers/${paperId}/keep-separate`, { keepSeparate },
    )),

  getLatestDedupeRun: async (id: string): Promise<import('../types/systematicReview').DedupeRun | null> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').DedupeRun | null>>(`/api/v1/systematicreview/${id}/dedupe-and-filter/latest`)),

  // ── Title & abstract screening step ───────────────────────────────────────

  getScreeningRecords: async (
    id: string,
    params?: { search?: string; source?: string; status?: string; page?: number; pageSize?: number }
  ): Promise<import('../types/systematicReview').PaginatedScreening> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').PaginatedScreening>>(
      `/api/v1/systematicreview/${id}/screening/title-abstract`, { params },
    )),

  runAiScreening: async (id: string): Promise<{ jobId: string }> =>
    unwrap(await client.post<Wrap<{ jobId: string }>>(`/api/v1/systematicreview/${id}/screening/title-abstract/run-ai`)),

  /** Stops a running title/abstract AI screening after the batch in flight; false when none is running. */
  cancelAiScreening: async (id: string): Promise<boolean> =>
    unwrap(await client.post<Wrap<boolean>>(`/api/v1/systematicreview/${id}/screening/title-abstract/cancel-ai`)),

  getScreeningRunStatus: async (id: string): Promise<import('../types/systematicReview').ScreeningRunStatus> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').ScreeningRunStatus>>(
      `/api/v1/systematicreview/${id}/screening/title-abstract/run-status`,
    )),

  updateScreeningDecision: async (
    id: string, decisionId: string, verdict: import('../types/systematicReview').ScreeningVerdict
  ): Promise<import('../types/systematicReview').ScreeningDecision> =>
    unwrap(await client.put<Wrap<import('../types/systematicReview').ScreeningDecision>>(
      `/api/v1/systematicreview/${id}/screening/decisions/${decisionId}`, { verdict },
    )),

  // ── Screening agreement check (dual-reviewer QA overlay) ─────────────────

  runScreeningAgreementCheck: async (id: string): Promise<{ jobId: string }> =>
    unwrap(await client.post<Wrap<{ jobId: string }>>(`/api/v1/systematicreview/${id}/screening/title-abstract/agreement-check/run`)),

  getScreeningAgreementRunStatus: async (id: string): Promise<import('../types/systematicReview').ScreeningAgreementRunStatus> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').ScreeningAgreementRunStatus>>(
      `/api/v1/systematicreview/${id}/screening/title-abstract/agreement-check/run-status`,
    )),

  getScreeningAgreementSummary: async (id: string): Promise<import('../types/systematicReview').ScreeningAgreementSummary> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').ScreeningAgreementSummary>>(
      `/api/v1/systematicreview/${id}/screening/title-abstract/agreement-check/summary`,
    )),

  // ── Full text screening step ──────────────────────────────────────────────

  getFullTextScreeningRecords: async (
    id: string,
    params?: { search?: string; source?: string; filter?: import('../types/systematicReview').FullTextScreeningFilter; page?: number; pageSize?: number }
  ): Promise<import('../types/systematicReview').PaginatedFullTextScreening> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').PaginatedFullTextScreening>>(
      `/api/v1/systematicreview/${id}/screening/full-text`, { params },
    )),

  uploadPdf: async (
    id: string, paperId: string, file: File
  ): Promise<import('../types/systematicReview').FullTextScreeningRecord> => {
    const form = new FormData()
    form.append('file', file)
    return unwrap(await client.post<Wrap<import('../types/systematicReview').FullTextScreeningRecord>>(
      `/api/v1/systematicreview/${id}/papers/${paperId}/pdf`, form,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    ))
  },

  useAbstractFallback: async (
    id: string, paperId: string
  ): Promise<import('../types/systematicReview').FullTextScreeningRecord> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').FullTextScreeningRecord>>(
      `/api/v1/systematicreview/${id}/papers/${paperId}/use-abstract-fallback`,
    )),

  findOpenAccess: async (id: string): Promise<{ jobId: string }> =>
    unwrap(await client.post<Wrap<{ jobId: string }>>(`/api/v1/systematicreview/${id}/screening/full-text/find-open-access`)),

  getOpenAccessLookupStatus: async (id: string): Promise<{ isRunning: boolean; stillWithoutFullText: number; foundAutomatically: number }> =>
    unwrap(await client.get<Wrap<{ isRunning: boolean; stillWithoutFullText: number; foundAutomatically: number }>>(
      `/api/v1/systematicreview/${id}/screening/full-text/find-open-access/status`,
    )),

  useAbstractFallbackForAll: async (id: string): Promise<{ affectedCount: number }> =>
    unwrap(await client.post<Wrap<{ affectedCount: number }>>(
      `/api/v1/systematicreview/${id}/screening/full-text/use-abstract-for-all`,
    )),

  recoverAbstracts: async (id: string): Promise<import('../types/systematicReview').RecoverAbstractsResult> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').RecoverAbstractsResult>>(
      `/api/v1/systematicreview/${id}/recover-abstracts`,
    )),

  runFullTextScreening: async (id: string): Promise<{ jobId: string }> =>
    unwrap(await client.post<Wrap<{ jobId: string }>>(`/api/v1/systematicreview/${id}/screening/full-text/run`)),

  getFullTextScreeningRunStatus: async (id: string): Promise<import('../types/systematicReview').FullTextScreeningRunStatus> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').FullTextScreeningRunStatus>>(
      `/api/v1/systematicreview/${id}/screening/full-text/run-status`,
    )),

  /** Lazily fetched only when a reviewer toggles a row to "Full text" — not part of the paginated list response. */
  getPaperFullText: async (id: string, paperId: string): Promise<{ fullTextContent: string | null }> =>
    unwrap(await client.get<Wrap<{ fullTextContent: string | null }>>(
      `/api/v1/systematicreview/${id}/papers/${paperId}/full-text`,
    )),

  // ── Shared review-wide summary bar ────────────────────────────────────────

  getReviewSummary: async (id: string): Promise<import('../types/systematicReview').ReviewSummary> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').ReviewSummary>>(`/api/v1/systematicreview/${id}/summary`)),

  // ── Data Extraction step ──────────────────────────────────────────────────

  listExtractionVariables: async (id: string): Promise<import('../types/systematicReview').ExtractionVariable[]> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').ExtractionVariable[]>>(`/api/v1/systematicreview/${id}/extraction-variables`)),

  addExtractionVariable: async (
    id: string, name: string, isAiSuggested = false, isOutcome = false
  ): Promise<import('../types/systematicReview').ExtractionVariable> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').ExtractionVariable>>(
      `/api/v1/systematicreview/${id}/extraction-variables`, { name, isAiSuggested, isOutcome },
    )),

  // Suggestions now carry isOutcome. Evidence Grading rates certainty per OUTCOME, so before this
  // every review reached that step with nothing to grade unless someone knew to go back to Data
  // Extraction and tick a variable by hand.
  suggestExtractionVariables: async (
    id: string,
  ): Promise<import('../types/systematicReview').SuggestedExtractionVariable[]> => {
    const res = unwrap(await client.post<Wrap<{
      suggestions: import('../types/systematicReview').SuggestedExtractionVariable[]
    }>>(
      `/api/v1/systematicreview/${id}/extraction-variables/suggest`,
    ))
    return res.suggestions
  },

  // For reviews created before variable suggestions carried the outcome flag: asks which of the
  // EXISTING variables are outcomes and flags them. Only ever sets the flag.
  suggestOutcomeFlags: async (id: string): Promise<number> =>
    unwrap(await client.post<Wrap<number>>(
      `/api/v1/systematicreview/${id}/extraction-variables/suggest-outcomes`,
    )),

  addExtractionVariables: async (
    id: string, variables: import('../types/systematicReview').ExtractionVariableDraft[]
  ): Promise<import('../types/systematicReview').ExtractionVariable[]> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').ExtractionVariable[]>>(
      `/api/v1/systematicreview/${id}/extraction-variables/batch`, { variables },
    )),

  updateExtractionVariable: async (
    id: string, variableId: string, patch: { name?: string; description?: string; isOutcome?: boolean }
  ): Promise<import('../types/systematicReview').ExtractionVariable> =>
    unwrap(await client.put<Wrap<import('../types/systematicReview').ExtractionVariable>>(
      `/api/v1/systematicreview/${id}/extraction-variables/${variableId}`, patch,
    )),

  reorderExtractionVariables: async (id: string, variableIds: string[]): Promise<import('../types/systematicReview').ExtractionVariable[]> =>
    unwrap(await client.put<Wrap<import('../types/systematicReview').ExtractionVariable[]>>(
      `/api/v1/systematicreview/${id}/extraction-variables/order`, { variableIds },
    )),

  getExtractionVariableImpact: async (id: string, variableId: string): Promise<import('../types/systematicReview').ExtractionVariableImpact> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').ExtractionVariableImpact>>(
      `/api/v1/systematicreview/${id}/extraction-variables/${variableId}/impact`,
    )),

  deleteExtractionVariable: async (id: string, variableId: string): Promise<void> => {
    await client.delete(`/api/v1/systematicreview/${id}/extraction-variables/${variableId}`)
  },

  setExtractionVariableOutcome: async (
    id: string, variableId: string, isOutcome: boolean
  ): Promise<import('../types/systematicReview').ExtractionVariable> =>
    unwrap(await client.put<Wrap<import('../types/systematicReview').ExtractionVariable>>(
      `/api/v1/systematicreview/${id}/extraction-variables/${variableId}/outcome`, { isOutcome },
    )),

  clearExtractionVariables: async (id: string): Promise<{ removedVariableCount: number; removedValueCount: number }> =>
    unwrap(await client.post<Wrap<{ removedVariableCount: number; removedValueCount: number }>>(
      `/api/v1/systematicreview/${id}/extraction-variables/clear`,
    )),

  getExtractionRecords: async (
    id: string,
    params?: { search?: string; source?: string; filter?: import('../types/systematicReview').ExtractionFilter; page?: number; pageSize?: number }
  ): Promise<import('../types/systematicReview').PaginatedExtraction> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').PaginatedExtraction>>(
      `/api/v1/systematicreview/${id}/extraction`, { params },
    )),

  runExtraction: async (id: string): Promise<{ jobId: string }> =>
    unwrap(await client.post<Wrap<{ jobId: string }>>(`/api/v1/systematicreview/${id}/extraction/run`)),

  getExtractionRunStatus: async (id: string): Promise<import('../types/systematicReview').ExtractionRunStatus> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').ExtractionRunStatus>>(
      `/api/v1/systematicreview/${id}/extraction/run-status`,
    )),

  stopExtraction: async (id: string): Promise<void> => {
    await client.post(`/api/v1/systematicreview/${id}/extraction/stop`)
  },

  rerunExtractionForPaper: async (id: string, paperId: string, keepEdits = true): Promise<import('../types/systematicReview').ExtractionRecord> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').ExtractionRecord>>(
      `/api/v1/systematicreview/${id}/papers/${paperId}/extraction/rerun`, { keepEdits },
    )),

  updateExtractedValue: async (
    id: string, valueId: string, update: string | null | import('../types/systematicReview').ExtractedValueUpdate
  ): Promise<import('../types/systematicReview').ExtractedValueItem> =>
    unwrap(await client.put<Wrap<import('../types/systematicReview').ExtractedValueItem>>(
      `/api/v1/systematicreview/${id}/extraction/values/${valueId}`,
      update !== null && typeof update === 'object' ? update : { value: update },
    )),

  skipExtraction: async (id: string): Promise<void> => {
    await client.post(`/api/v1/systematicreview/${id}/extraction/skip`)
  },

  setExtractionSkipped: async (id: string, skipped: boolean): Promise<void> => {
    await client.put(`/api/v1/systematicreview/${id}/extraction/skip`, { skipped })
  },

  // ── Risk of Bias Assessment step ─────────────────────────────────────────────

  getRiskOfBiasRecords: async (
    id: string,
    params?: { search?: string; source?: string; filter?: import('../types/systematicReview').RiskOfBiasFilter; page?: number; pageSize?: number }
  ): Promise<import('../types/systematicReview').PaginatedRiskOfBias> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').PaginatedRiskOfBias>>(
      `/api/v1/systematicreview/${id}/risk-of-bias`, { params },
    )),

  runRiskOfBiasAssessment: async (id: string): Promise<{ jobId: string }> =>
    unwrap(await client.post<Wrap<{ jobId: string }>>(`/api/v1/systematicreview/${id}/risk-of-bias/run`)),

  getRiskOfBiasRunStatus: async (id: string): Promise<import('../types/systematicReview').RiskOfBiasRunStatus> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').RiskOfBiasRunStatus>>(
      `/api/v1/systematicreview/${id}/risk-of-bias/run-status`,
    )),

  rerunRiskOfBiasForPaper: async (id: string, paperId: string): Promise<import('../types/systematicReview').RiskOfBiasRecord> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').RiskOfBiasRecord>>(
      `/api/v1/systematicreview/${id}/papers/${paperId}/risk-of-bias/rerun`,
    )),

  updateRiskOfBiasRating: async (
    id: string, ratingId: string, rating: import('../types/systematicReview').RiskOfBiasRating
  ): Promise<import('../types/systematicReview').RiskOfBiasDomainRating> =>
    unwrap(await client.put<Wrap<import('../types/systematicReview').RiskOfBiasDomainRating>>(
      `/api/v1/systematicreview/${id}/risk-of-bias/ratings/${ratingId}`, { rating },
    )),

  // ── Risk of bias, both tools (one set of endpoints; the review's tool says which) ──

  getAppraisalRecords: async (
    id: string, params?: { search?: string; filter?: 'all' | 'toCheck' | 'pending'; page?: number; pageSize?: number }
  ): Promise<import('../types/systematicReview').PaginatedAppraisal> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').PaginatedAppraisal>>(`/api/v1/systematicreview/${id}/appraisal/records`, { params })),

  runAppraisal: async (id: string): Promise<{ jobId: string }> =>
    unwrap(await client.post<Wrap<{ jobId: string }>>(`/api/v1/systematicreview/${id}/appraisal/run`)),

  getAppraisalStatus: async (id: string): Promise<import('../types/systematicReview').AppraisalRunStatus> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').AppraisalRunStatus>>(`/api/v1/systematicreview/${id}/appraisal/status`)),

  stopAppraisal: async (id: string): Promise<void> => {
    await client.post(`/api/v1/systematicreview/${id}/appraisal/stop`)
  },

  rerunAppraisalForPaper: async (id: string, paperId: string, keepEdits = true): Promise<import('../types/systematicReview').AppraisalRecord> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').AppraisalRecord>>(
      `/api/v1/systematicreview/${id}/appraisal/papers/${paperId}/rerun`, { keepEdits })),

  updateAppraisalRating: async (
    id: string, ratingId: string, update: import('../types/systematicReview').AppraisalRatingUpdate
  ): Promise<import('../types/systematicReview').AppraisalRating> =>
    unwrap(await client.put<Wrap<import('../types/systematicReview').AppraisalRating>>(`/api/v1/systematicreview/${id}/appraisal/ratings/${ratingId}`, update)),

  setAppraisalSkipped: async (id: string, skipped: boolean): Promise<void> => {
    await client.put(`/api/v1/systematicreview/${id}/appraisal/skip`, { skipped })
  },

  getAppraisalClearImpact: async (id: string): Promise<import('../types/systematicReview').AppraisalClearImpact> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').AppraisalClearImpact>>(`/api/v1/systematicreview/${id}/appraisal/clear-impact`)),

  clearAppraisal: async (id: string): Promise<import('../types/systematicReview').AppraisalClearImpact> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').AppraisalClearImpact>>(`/api/v1/systematicreview/${id}/appraisal/clear`)),

  // ── Evidence grading (one set of endpoints for domains and upgrade factors) ──

  getGradingRecords: async (id: string): Promise<import('../types/systematicReview').GradingRecordsResponse> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').GradingRecordsResponse>>(`/api/v1/systematicreview/${id}/grading/records`)),

  runGrading: async (id: string): Promise<{ jobId: string }> =>
    unwrap(await client.post<Wrap<{ jobId: string }>>(`/api/v1/systematicreview/${id}/grading/run`)),

  getGradingStatus: async (id: string): Promise<import('../types/systematicReview').GradingRunStatus> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').GradingRunStatus>>(`/api/v1/systematicreview/${id}/grading/status`)),

  stopGrading: async (id: string): Promise<void> => {
    await client.post(`/api/v1/systematicreview/${id}/grading/stop`)
  },

  rerunGradingOutcome: async (id: string, outcomeId: string, keepEdits = true): Promise<import('../types/systematicReview').GradingRecord> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').GradingRecord>>(
      `/api/v1/systematicreview/${id}/grading/outcomes/${outcomeId}/rerun`, { keepEdits })),

  updateGradingRating: async (
    id: string, ratingId: string, update: import('../types/systematicReview').GradingRatingUpdate
  ): Promise<import('../types/systematicReview').GradingRating> =>
    unwrap(await client.put<Wrap<import('../types/systematicReview').GradingRating>>(`/api/v1/systematicreview/${id}/grading/ratings/${ratingId}`, update)),

  setGradingSkipped: async (id: string, skipped: boolean): Promise<void> => {
    await client.put(`/api/v1/systematicreview/${id}/grading/skip`, { skipped })
  },

  skipRiskOfBias: async (id: string): Promise<void> => {
    await client.post(`/api/v1/systematicreview/${id}/risk-of-bias/skip`)
  },

  setRiskOfBiasTool: async (id: string, tool: import('../types/systematicReview').RiskOfBiasTool): Promise<import('../types/systematicReview').RiskOfBiasTool> =>
    unwrap(await client.put<Wrap<import('../types/systematicReview').RiskOfBiasTool>>(
      `/api/v1/systematicreview/${id}/risk-of-bias-tool`, { tool },
    )),

  // ── ROBINS-I (Risk of Bias Assessment step, alternative tool) ────────────────

  getRobinsIRecords: async (
    id: string,
    params?: { search?: string; source?: string; filter?: import('../types/systematicReview').RiskOfBiasFilter; page?: number; pageSize?: number }
  ): Promise<import('../types/systematicReview').PaginatedRobinsI> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').PaginatedRobinsI>>(
      `/api/v1/systematicreview/${id}/robins-i`, { params },
    )),

  runRobinsIAssessment: async (id: string): Promise<{ jobId: string }> =>
    unwrap(await client.post<Wrap<{ jobId: string }>>(`/api/v1/systematicreview/${id}/robins-i/run`)),

  getRobinsIRunStatus: async (id: string): Promise<import('../types/systematicReview').RobinsIRunStatus> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').RobinsIRunStatus>>(
      `/api/v1/systematicreview/${id}/robins-i/run-status`,
    )),

  rerunRobinsIForPaper: async (id: string, paperId: string): Promise<import('../types/systematicReview').RobinsIRecord> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').RobinsIRecord>>(
      `/api/v1/systematicreview/${id}/papers/${paperId}/robins-i/rerun`,
    )),

  updateRobinsIRating: async (
    id: string, ratingId: string, rating: import('../types/systematicReview').RobinsIRatingValue
  ): Promise<import('../types/systematicReview').RobinsIDomainRating> =>
    unwrap(await client.put<Wrap<import('../types/systematicReview').RobinsIDomainRating>>(
      `/api/v1/systematicreview/${id}/robins-i/ratings/${ratingId}`, { rating },
    )),

  // ── Evidence Grading step ────────────────────────────────────────────────────

  getEvidenceGradingRecords: async (id: string): Promise<import('../types/systematicReview').EvidenceGradingRecordsResponse> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').EvidenceGradingRecordsResponse>>(
      `/api/v1/systematicreview/${id}/evidence-grading`,
    )),

  runEvidenceGrading: async (id: string): Promise<{ jobId: string }> =>
    unwrap(await client.post<Wrap<{ jobId: string }>>(`/api/v1/systematicreview/${id}/evidence-grading/run`)),

  getEvidenceGradingRunStatus: async (id: string): Promise<import('../types/systematicReview').EvidenceGradingRunStatus> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').EvidenceGradingRunStatus>>(
      `/api/v1/systematicreview/${id}/evidence-grading/run-status`,
    )),

  updateGradeRating: async (
    id: string, ratingId: string, rating: import('../types/systematicReview').GradeRating
  ): Promise<import('../types/systematicReview').GradeDomainRating> =>
    unwrap(await client.put<Wrap<import('../types/systematicReview').GradeDomainRating>>(
      `/api/v1/systematicreview/${id}/evidence-grading/ratings/${ratingId}`, { rating },
    )),

  updateGradeUpgradeRating: async (
    id: string, ratingId: string, rating: import('../types/systematicReview').GradeUpgradeRating
  ): Promise<import('../types/systematicReview').GradeUpgradeRatingRecord> =>
    unwrap(await client.put<Wrap<import('../types/systematicReview').GradeUpgradeRatingRecord>>(
      `/api/v1/systematicreview/${id}/evidence-grading/upgrade-ratings/${ratingId}`, { rating },
    )),

  skipEvidenceGrading: async (id: string): Promise<void> => {
    await client.post(`/api/v1/systematicreview/${id}/evidence-grading/skip`)
  },

  // ── Write SLR step ────────────────────────────────────────────────────────

  getManuscript: async (id: string): Promise<import('../types/systematicReview').Manuscript | null> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').Manuscript | null>>(`/api/v1/systematicreview/${id}/write-slr`)),

  /**
   * Generates every section from scratch and fixes a fresh citation numbering snapshot — can take a
   * while (one Claude call per section).
   *
   * Rejects with a MANUSCRIPT_NOT_READY ApiError (409) when screening has not finished: records
   * still unscreened, or flagged for manual review and never adjudicated. Pass
   * `acknowledgeIncomplete` to write it up anyway, in which case the manuscript is required to
   * disclose the incompleteness in its Abstract, Methods and Results.
   */
  generateManuscript: async (
    id: string, acknowledgeIncomplete = false,
  ): Promise<import('../types/systematicReview').Manuscript> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').Manuscript>>(
      `/api/v1/systematicreview/${id}/write-slr/generate`, null,
      { timeout: 240_000, params: { acknowledgeIncomplete } },
    )),

  /** Writes the whole manuscript in the background; poll getManuscriptStatus. Same gates as generateManuscript (409 when not ready). */
  startManuscript: async (id: string, acknowledgeIncomplete = false): Promise<{ jobId: string }> =>
    unwrap(await client.post<Wrap<{ jobId: string }>>(`/api/v1/systematicreview/${id}/write-slr/start`, null, { params: { acknowledgeIncomplete } })),

  getManuscriptStatus: async (id: string): Promise<import('../types/systematicReview').ManuscriptStatus> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').ManuscriptStatus>>(`/api/v1/systematicreview/${id}/write-slr/status`)),

  /** Rebuilds the sections made from the review's data (free), against the manuscript's own citation numbering. */
  refreshManuscriptTables: async (id: string): Promise<import('../types/systematicReview').Manuscript> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').Manuscript>>(`/api/v1/systematicreview/${id}/write-slr/refresh-tables`)),

  restoreManuscriptSection: async (
    id: string, sectionKey: import('../types/systematicReview').ManuscriptSectionKey, which: 'written' | 'previous'
  ): Promise<import('../types/systematicReview').ManuscriptSection> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').ManuscriptSection>>(
      `/api/v1/systematicreview/${id}/write-slr/sections/${sectionKey}/restore`, { which })),

  getManuscriptChecks: async (id: string): Promise<import('../types/systematicReview').ManuscriptChecks> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').ManuscriptChecks>>(`/api/v1/systematicreview/${id}/write-slr/checks`)),

  regenerateManuscriptSection: async (
    id: string, sectionKey: import('../types/systematicReview').ManuscriptSectionKey
  ): Promise<import('../types/systematicReview').ManuscriptSection> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').ManuscriptSection>>(
      `/api/v1/systematicreview/${id}/write-slr/sections/${sectionKey}/regenerate`, null, { timeout: 120_000 },
    )),

  updateManuscriptSection: async (
    id: string, sectionKey: import('../types/systematicReview').ManuscriptSectionKey, content: string
  ): Promise<import('../types/systematicReview').ManuscriptSection> =>
    unwrap(await client.put<Wrap<import('../types/systematicReview').ManuscriptSection>>(
      `/api/v1/systematicreview/${id}/write-slr/sections/${sectionKey}`, { content },
    )),

  exportManuscript: async (id: string, acknowledgeConflicts = false): Promise<Blob> =>
    (await client.get<Blob>(
      `/api/v1/systematicreview/${id}/write-slr/export`,
      { responseType: 'blob', params: acknowledgeConflicts ? { acknowledgeConflicts: true } : undefined },
    )).data,

  // ── Export step ───────────────────────────────────────────────────────────

  exportPapersCsv: async (id: string): Promise<Blob> =>
    (await client.get<Blob>(`/api/v1/systematicreview/${id}/export/papers`, { responseType: 'blob' })).data,

  exportPapersRis: async (id: string): Promise<Blob> =>
    (await client.get<Blob>(`/api/v1/systematicreview/${id}/export/papers-ris`, { responseType: 'blob' })).data,

  exportScreeningCsv: async (id: string): Promise<Blob> =>
    (await client.get<Blob>(`/api/v1/systematicreview/${id}/export/screening`, { responseType: 'blob' })).data,

  exportExtractionCsv: async (id: string): Promise<Blob> =>
    (await client.get<Blob>(`/api/v1/systematicreview/${id}/export/extraction`, { responseType: 'blob' })).data,

  exportRiskOfBiasCsv: async (id: string): Promise<Blob> =>
    (await client.get<Blob>(`/api/v1/systematicreview/${id}/export/risk-of-bias`, { responseType: 'blob' })).data,

  exportEvidenceGradingCsv: async (id: string): Promise<Blob> =>
    (await client.get<Blob>(`/api/v1/systematicreview/${id}/export/evidence-grading`, { responseType: 'blob' })).data,

  exportExcludedStudiesCsv: async (id: string): Promise<Blob> =>
    (await client.get<Blob>(`/api/v1/systematicreview/${id}/export/excluded-studies`, { responseType: 'blob' })).data,

  exportAmendmentsCsv: async (id: string): Promise<Blob> =>
    (await client.get<Blob>(`/api/v1/systematicreview/${id}/export/amendments`, { responseType: 'blob' })).data,

  getPrismaFlow: async (id: string): Promise<import('../types/systematicReview').PrismaFlow> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').PrismaFlow>>(`/api/v1/systematicreview/${id}/export/prisma`)),

  // ── Citation Chaining (Snowballing) step ─────────────────────────────────────
  // Runs as a background job (2026-09-05): start it, then poll status. It used to run inline on
  // the request, which is the only reason its per-paper reference caps were low enough to sample
  // rather than cover a reference list.
  // No request: every searchable study not yet searched, in both directions.
  runSnowballSearch: async (id: string, request?: import('../types/systematicReview').SnowballRunRequest): Promise<import('../types/systematicReview').SnowballStatus> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').SnowballStatus>>(
      `/api/v1/systematicreview/${id}/snowball/run`, request ?? null,
    )),

  getSnowballStatus: async (id: string): Promise<import('../types/systematicReview').SnowballStatus> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').SnowballStatus>>(
      `/api/v1/systematicreview/${id}/snowball/status`,
    )),

  /** Asks a run in flight to stop after the studies it is on. What it found is kept. */
  stopSnowballSearch: async (id: string): Promise<import('../types/systematicReview').SnowballStatus> =>
    unwrap(await client.post<Wrap<import('../types/systematicReview').SnowballStatus>>(`/api/v1/systematicreview/${id}/snowball/stop`, null)),

  setSnowballSkipped: async (id: string, skipped: boolean): Promise<void> => {
    await client.put(`/api/v1/systematicreview/${id}/snowball/skip`, { skipped })
  },

  getSnowballSeeds: async (id: string): Promise<import('../types/systematicReview').SnowballSeed[]> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').SnowballSeed[]>>(`/api/v1/systematicreview/${id}/snowball/seeds`)),

  getSnowballRecords: async (
    id: string, params: { direction?: 'backward' | 'forward'; status?: 'ready' | 'removed' | 'duplicate'; skip?: number; take?: number } = {},
  ): Promise<import('../types/systematicReview').SnowballRecordsPage> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').SnowballRecordsPage>>(`/api/v1/systematicreview/${id}/snowball/records`, { params })),

  getSnowballRuns: async (id: string): Promise<import('../types/systematicReview').SnowballRun[]> =>
    unwrap(await client.get<Wrap<import('../types/systematicReview').SnowballRun[]>>(`/api/v1/systematicreview/${id}/snowball/runs`)),
}
