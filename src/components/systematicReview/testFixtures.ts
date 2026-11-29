import type { EligibilityCriterion, SystematicReviewDetail } from '../../types/systematicReview'

/** Test-only builders for Systematic Review detail objects. */

let seq = 0
export function makeCriterion(over: Partial<EligibilityCriterion> = {}): EligibilityCriterion {
  seq += 1
  return {
    id: `c${seq}`, type: 'Population', name: 'Population', description: 'Higher-education students in Africa',
    include: 'Undergraduate students', exclude: 'School pupils', searchStringUse: 'DatabaseFilter', sortOrder: seq,
    createdAt: '2026-11-01T00:00:00Z', ...over,
  }
}

export function makeDetail(over: Partial<SystematicReviewDetail> = {}): SystematicReviewDetail {
  return {
    id: 'r1',
    researchQuestion: 'Among higher-education students in Africa, do learning-management-system or mobile-learning interventions improve engagement?',
    title: null,
    status: 'Draft',
    creationPath: 'DatabaseSearch',
    paperCount: 0,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    protocol: { databasesSearched: ['OpenAlex'], dateRangeStart: null, dateRangeEnd: null, minCitations: 0, abstractRequired: false, lockedAt: null },
    criteria: [],
    searchStrings: [],
    latestDedupeRun: null,
    screeningSummary: null,
    fullTextScreeningSummary: null,
    extractionVariables: [],
    extractionSummary: null,
    extractionSkipped: false,
    riskOfBiasSummary: null,
    riskOfBiasSkipped: false,
    evidenceGradingSummary: null,
    evidenceGradingSkipped: false,
    manuscript: null,
    checkpoints: {},
    riskOfBiasTool: 'RobTwo',
    ...over,
  }
}
