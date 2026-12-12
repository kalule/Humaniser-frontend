import { describe, expect, it } from 'vitest'
import type { EvidenceMatrixRow, EvidenceProject, EvidenceStage, ResearchPlanContent } from '../api/evidenceEngine'
import {
  NO_FILTERS, appraisalBasis, authorShort, budgetShare, claimCheckLine, designGroup, qualityReviewLine, ratingLabel, ratingTone, filterOptions, filterRows, formatDuration, formatRemaining, formatUsd, hasMatrix,
  isWorking, linesOf, matrixSummary, pausedForPoints, planChanged, planProblems, stageProgress, statusLabel, timeline,
} from './evidenceEngineView'

// Every paper here is synthetic.

const stage = (over: Partial<EvidenceStage>): EvidenceStage => ({
  stage: 'Retrieval', status: 'Completed', attempt: 1, startedAt: null, endedAt: null, elapsedSeconds: 10, estimatedRemainingSeconds: null,
  itemsTotal: 14, itemsDone: 14, cacheHits: 0, tokensIn: 0, tokensOut: 0, costUsd: 0, error: null, ...over,
})

const row = (over: Partial<EvidenceMatrixRow>): EvidenceMatrixRow => ({
  paperId: 'p1', publicationId: 'pub1', rank: 1, title: 'Synthetic Study A', authors: ['Ada Fixture'], year: 2020, venue: 'Journal of Synthetic Fixtures',
  doi: '10.5555/synthetic.a', publicationType: 'JournalArticle', isPeerReviewed: true, venueIndexed: 'Unknown', publishedVersionPreferred: false, originalDoi: null,
  decision: 'HighlyRelevant', justification: null, directness: 'Direct', verificationStatus: 'FullTextVerified', fullTextHeld: true, licence: 'cc-by',
  design: 'Cross-sectional survey', population: null, sample: null, keyFinding: null, statistic: null, limitation: null, riskOfBias: 'Not yet appraised',
  addedByUser: false, excludedByUser: false, extracted: true, evidence: [], ...over,
})

const plan = (over: Partial<ResearchPlanContent> = {}): ResearchPlanContent => ({
  problem: 'A synthetic research problem used only by automated tests.', discipline: 'Testing', constructs: [], variables: [],
  questions: ['What does the synthetic fixture show?'], objectives: ['To exercise the page helpers.'],
  scope: { population: 'Synthetic participants', geography: 'Nowhere', timeframe: '2015-2025' }, theories: [],
  approachRecommendation: 'MixedMethods', ambiguities: [], clarifyingQuestions: [], ...over,
})

describe('timeline', () => {
  it('lists every stage in pipeline order, with stages not reached yet as waiting', () => {
    const t = timeline([stage({ stage: 'Plan', itemsTotal: 1, itemsDone: 1 }), stage({ stage: 'Strategy', status: 'Running', itemsTotal: 1, itemsDone: 0 })])
    expect(t.map(s => s.stage)).toEqual(['Plan', 'Strategy', 'Retrieval', 'Resolve', 'Screening', 'Expansion', 'FullText', 'Extraction', 'Appraisal'])
    expect(t.map(s => s.state)).toEqual(['done', 'running', 'waiting', 'waiting', 'waiting', 'waiting', 'waiting', 'waiting', 'waiting'])
  })

  it('gives the round after the search was widened lines of its own, not "continued"', () => {
    const t = timeline([
      stage({ stage: 'Resolve', itemsTotal: 400, itemsDone: 400 }), stage({ stage: 'Screening', itemsTotal: 380, itemsDone: 380, costUsd: 0.04 }),
      stage({ stage: 'Expansion', itemsTotal: 10, itemsDone: 10 }),
      stage({ stage: 'Resolve', attempt: 2, itemsTotal: 90, itemsDone: 90 }), stage({ stage: 'Screening', attempt: 2, status: 'Running', itemsTotal: 85, itemsDone: 30, costUsd: 0.01 }),
    ])
    expect(t.map(s => s.key)).toEqual(['Plan', 'Strategy', 'Retrieval', 'Resolve', 'Screening', 'Expansion', 'Resolve#2', 'Screening#2', 'FullText', 'Extraction', 'Appraisal'])
    const first = t.find(s => s.key === 'Screening')!, second = t.find(s => s.key === 'Screening#2')!
    expect(first).toMatchObject({ state: 'done', attempts: 1, itemsTotal: 380 })
    expect(first.costUsd).toBeCloseTo(0.04)
    expect(second).toMatchObject({ label: 'Screen the new records', state: 'running', attempts: 1, itemsDone: 30, itemsTotal: 85 })
    expect(t.find(s => s.key === 'Resolve#2')!.label).toBe('Check the new records')
  })

  it('shows no second round when the widened search found nothing new', () => {
    const t = timeline([stage({ stage: 'Screening' }), stage({ stage: 'Expansion', itemsTotal: 1, itemsDone: 1 }), stage({ stage: 'FullText', status: 'Running' })])
    expect(t.map(s => s.key)).not.toContain('Screening#2')
    expect(t.find(s => s.key === 'Expansion')!.state).toBe('done')
  })

  it('takes state and counts from the last run of a stage and sums time, cost and reuse over all runs', () => {
    const t = timeline([
      stage({ stage: 'Extraction', status: 'Interrupted', elapsedSeconds: 30, itemsTotal: 5, itemsDone: 2, costUsd: 0.02 }),
      stage({ stage: 'Extraction', status: 'Running', attempt: 2, elapsedSeconds: 12, itemsTotal: 5, itemsDone: 4, cacheHits: 2, costUsd: 0.01, estimatedRemainingSeconds: 3 }),
    ]).find(s => s.stage === 'Extraction')!
    expect(t).toMatchObject({ state: 'running', elapsedSeconds: 42, itemsDone: 4, itemsTotal: 5, cacheHits: 2, attempts: 2, remainingSeconds: 3 })
    expect(t.costUsd).toBeCloseTo(0.03)
    expect(stageProgress(t)).toBe('4 of 5 papers')
  })

  it('shows an error only for a failed stage, and a paused one as stopped', () => {
    const failed = timeline([stage({ status: 'Failed', error: 'Every database search failed.' })]).find(s => s.stage === 'Retrieval')!
    expect(failed).toMatchObject({ state: 'failed', error: 'Every database search failed.' })
    const paused = timeline([stage({ status: 'Interrupted', error: 'Pause' })]).find(s => s.stage === 'Retrieval')!
    expect(paused).toMatchObject({ state: 'stopped', error: null })
  })

  it('shows the gap test between the themes and the outline, and drops it when the server skipped it', () => {
    const testing = timeline([stage({ stage: 'Synthesis', itemsTotal: 1, itemsDone: 1 }), stage({ stage: 'GapTest', status: 'Running', itemsTotal: 3, itemsDone: 1 })])
    const report = testing.slice(testing.findIndex(s => s.stage === 'Synthesis'))
    expect(report.map(s => [s.stage, s.state])).toEqual([['Synthesis', 'done'], ['GapTest', 'running'], ['Outline', 'waiting'], ['Writing', 'waiting'], ['Validation', 'waiting'], ['QualityReview', 'waiting']])
    expect(stageProgress(report[1])).toBe('1 of 3 gaps')
    const skipped = timeline([stage({ stage: 'Synthesis', itemsTotal: 1, itemsDone: 1 }), stage({ stage: 'Outline', status: 'Running', itemsTotal: 1, itemsDone: 0 })])
    expect(skipped.some(s => s.stage === 'GapTest')).toBe(false)
    expect(isWorking('TestingGaps')).toBe(true)
    expect(statusLabel('TestingGaps')).toBe('Testing the research gaps')
  })

  it('shows appraisal after extraction and the examiner after the checks, and drops either when it did not run', () => {
    const appraising = timeline([stage({ stage: 'Extraction', itemsTotal: 5, itemsDone: 5 }), stage({ stage: 'Appraisal', status: 'Running', itemsTotal: 5, itemsDone: 2 })])
    expect(appraising.slice(-2).map(s => [s.stage, s.state])).toEqual([['Extraction', 'done'], ['Appraisal', 'running']])
    expect(stageProgress(appraising[appraising.length - 1])).toBe('2 of 5 studies')
    expect(timeline([stage({ stage: 'Extraction', status: 'Running' })]).some(s => s.stage === 'Appraisal')).toBe(true)        // not reached yet: waiting
    expect(timeline([stage({ stage: 'Extraction', itemsTotal: 5, itemsDone: 5 })]).some(s => s.stage === 'Appraisal')).toBe(false)   // off, or a project from before

    const reviewing = timeline([stage({ stage: 'Validation', itemsTotal: 1, itemsDone: 1 }), stage({ stage: 'QualityReview', status: 'Running', itemsTotal: 5, itemsDone: 1 })])
    expect(reviewing[reviewing.length - 1]).toMatchObject({ stage: 'QualityReview', state: 'running', label: 'Mark the report against the rubric and repair it' })
    expect(timeline([stage({ stage: 'Synthesis' }), stage({ stage: 'Validation', itemsTotal: 1, itemsDone: 1 })]).some(s => s.stage === 'QualityReview')).toBe(false)
    expect([isWorking('Appraising'), isWorking('Reviewing')]).toEqual([true, true])
    expect([statusLabel('Appraising'), statusLabel('Reviewing')]).toEqual(['Appraising the studies', 'Marking the report'])
  })

  it('gives no item count for a stage that is one item', () => {
    expect(stageProgress(timeline([stage({ stage: 'Plan', itemsTotal: 1, itemsDone: 1 })])[0])).toBeNull()
  })
})

describe('citation judge summary', () => {
  const c = { pairs: 45, judged: 42, notJudged: 3, supported: 38, partiallySupported: 2, notSupported: 1, contradicted: 0, cannotVerify: 1,
    limit: 'at most 42 pairs are judged for one report', retractionsChecked: 20, retractionsFailed: 0 }
  it('says how much the judge read, what it found and what Crossref was asked', () => {
    expect(claimCheckLine(c)).toBe('Each cited sentence was read against the evidence it cites: 42 of 45 sentence–evidence pairs judged '
      + '(38 supported, 2 partly supported, 1 not supported, 1 could not be judged). 3 not judged: at most 42 pairs are judged for one report. '
      + 'Crossref was asked about retractions for 20 cited publications.')
  })
  it('says nothing when the judge did not run, and names an unanswered Crossref lookup', () => {
    expect(claimCheckLine(null)).toBeNull()
    expect(claimCheckLine(undefined)).toBeNull()
    expect(claimCheckLine({ ...c, pairs: 0, judged: 0, notJudged: 0, supported: 0, partiallySupported: 0, notSupported: 0, cannotVerify: 0, limit: null, retractionsChecked: 1, retractionsFailed: 2 }))
      .toBe('No sentence cites evidence, so the citation judge had nothing to read. Crossref was asked about retractions for 1 cited publication; 2 did not answer.')
  })
})

describe('appraisal and the examiner', () => {
  const q = { score: 78, rawScore: 78, capped: false, reviews: 2, repairPasses: 1, repairedSections: ['s6.1', 's8'], majorIssues: 1, minorIssues: 2,
    areas: [], summary: 'A synthetic summary.', model: 'fake-review', sameModelAsWriter: false, failed: false, outcome: null }
  it('says what the examiner marked, what it had repaired and what is still open', () => {
    expect(qualityReviewLine(q)).toBe('Marked 78 / 100 against the rubric by an examiner who had not seen the writing. '
      + '1 repair pass rewrote 2 sections for the issues it raised, and the report was checked and marked again. 1 major issue is still open (listed below).')
    expect(qualityReviewLine({ ...q, score: 49, rawScore: 81, capped: true, repairPasses: 0, majorIssues: 0, sameModelAsWriter: true }))
      .toBe('Marked 49 / 100 against the rubric by an examiner who had not seen the writing (capped at 49 because a check that blocks publication failed; 81 before the cap). The examiner was the same model as the writer.')
    expect(qualityReviewLine({ ...q, failed: true })).toMatch(/gave no usable reply/)
    expect(qualityReviewLine(null)).toBeNull()
  })
  it('names ratings as a reader says them and colours them by concern', () => {
    expect(['Low', 'SomeConcerns', 'Serious', 'NoInformation'].map(ratingLabel)).toEqual(['Low risk', 'Some concerns', 'Serious risk', 'No information'])
    expect(['Low', 'SomeConcerns', 'Moderate', 'High', 'Critical', undefined].map(ratingTone)).toEqual(['good', 'warn', 'warn', 'bad', 'bad', 'none'])
    expect(appraisalBasis({ design: 'RandomisedTrial', tool: 'RoB 2', overall: 'Low', overallReason: '', basis: 'FullText', domains: [] })).toBe('RoB 2, for a randomised trial')
    expect(appraisalBasis({ design: 'Cohort', tool: 'JBI cohort checklist (adapted)', overall: 'High', overallReason: '', basis: 'Abstract', domains: [] }))
      .toBe('JBI cohort checklist (adapted), for a cohort or case-control study; read from the abstract only, which rarely reports enough for a low rating')
  })
})

describe('times, money and status', () => {
  it('tells a pause for missing Research Points from a pause the user asked for', () => {
    const points = { status: 'Paused' as const, activity: 'Paused: not enough Research Points', error: 'This needs up to 100 Research Points and you have 20 available.' }
    expect(pausedForPoints(points)).toBe(true)
    expect(pausedForPoints({ ...points, activity: 'Paused', error: null })).toBe(false)
    expect(pausedForPoints({ ...points, status: 'Failed' as const })).toBe(false)
  })
  it('formats durations', () => {
    expect([0, 42, 60, 95, 3600, 3720].map(formatDuration)).toEqual(['0 s', '42 s', '1 min', '1 min 35 s', '1 h', '1 h 2 min'])
  })
  it('rounds an estimate and gives none when there is none', () => {
    expect(formatRemaining(null)).toBeNull()
    expect(formatRemaining(20)).toBe('under a minute left')
    expect(formatRemaining(200)).toBe('about 3 min left')
  })
  it('formats cost without showing a small spend as zero', () => {
    expect([0, 0.004, 0.126, 1.5].map(formatUsd)).toEqual(['$0.00', '< $0.01', '$0.13', '$1.50'])
  })
  it('knows which states have a worker running and when the matrix exists', () => {
    expect(isWorking('Screening')).toBe(true)
    expect(['AwaitingPlanApproval', 'Paused', 'Failed', 'MatrixApproved'].some(s => isWorking(s as EvidenceProject['status']))).toBe(false)
    const project = { status: 'Paused', stages: [stage({ stage: 'Extraction', status: 'Interrupted' })] } as EvidenceProject
    expect(hasMatrix(project)).toBe(true)
    expect(hasMatrix({ status: 'Screening', stages: [] } as unknown as EvidenceProject)).toBe(false)
    expect(statusLabel('AwaitingMatrixApproval')).toBe('Waiting for you: review the evidence')
  })
  it('measures the budget by whichever limit is closer', () => {
    const budget = (spentCostUsd: number, spentTokens: number) =>
      budgetShare({ budget: { budgetCostUsd: 1.5, spentCostUsd, budgetTokens: 1_000_000, spentTokens } } as EvidenceProject)
    expect(budget(0.75, 100_000)).toBeCloseTo(0.5)
    expect(budget(0.15, 900_000)).toBeCloseTo(0.9)
    expect(budget(3, 0)).toBe(1)
  })
})

describe('evidence matrix', () => {
  it('groups a reported design and never guesses one', () => {
    expect(designGroup(null)).toBe('Not reported')
    expect(designGroup('  ')).toBe('Not reported')
    expect(designGroup('A systematic review and meta-analysis of randomised trials')).toBe('Review or meta-analysis')
    expect(designGroup('Randomised controlled trial')).toBe('Experimental')
    expect(designGroup('Quasi-experimental pretest-posttest design')).toBe('Quasi-experimental')
    expect(designGroup('Convergent mixed-methods design with a survey and interviews')).toBe('Mixed methods')
    expect(designGroup('Three-wave longitudinal panel')).toBe('Longitudinal')
    expect(designGroup('Cross-sectional survey')).toBe('Cross-sectional or survey')
    expect(designGroup('Semi-structured interviews')).toBe('Qualitative')
    expect(designGroup('Secondary data analysis')).toBe('Other')
  })

  const rows = [
    row({ paperId: 'a' }),
    row({ paperId: 'b', design: 'Semi-structured interviews', directness: 'Indirect', verificationStatus: 'AbstractVerified', publicationType: 'Preprint' }),
    row({ paperId: 'c', design: null, directness: 'Contextual', verificationStatus: 'MetadataVerified', excludedByUser: true }),
  ]

  it('filters by design, relevance, what it was checked against, risk of bias and publication type', () => {
    const ids = (f: Partial<typeof NO_FILTERS>) => filterRows(rows, { ...NO_FILTERS, ...f }).map(r => r.paperId)
    expect(ids({})).toEqual(['a', 'b', 'c'])
    expect(ids({ design: 'Qualitative' })).toEqual(['b'])
    expect(ids({ design: 'Not reported' })).toEqual(['c'])
    expect(ids({ directness: 'Direct' })).toEqual(['a'])
    expect(ids({ verification: 'AbstractVerified' })).toEqual(['b'])
    expect(ids({ venueType: 'Preprint' })).toEqual(['b'])
    expect(ids({ riskOfBias: 'Not yet appraised' })).toEqual(['a', 'b', 'c'])
    expect(ids({ showRemoved: false })).toEqual(['a', 'b'])
    expect(ids({ directness: 'Direct', venueType: 'Preprint' })).toEqual([])
  })

  it('offers only filter values that some row has', () => {
    expect(filterOptions(rows)).toEqual({
      design: ['Cross-sectional or survey', 'Not reported', 'Qualitative'],
      directness: ['Direct', 'Indirect', 'Contextual'],
      verification: ['FullTextVerified', 'AbstractVerified', 'MetadataVerified'],
      riskOfBias: ['Not yet appraised'],
      venueType: ['JournalArticle', 'Preprint'],
    })
  })

  it('summarises how much rests on full text, leaving out removed papers', () => {
    expect(matrixSummary(rows)).toBe('2 papers · 1 read in full · 1 from the abstract only')
    expect(matrixSummary([row({ verificationStatus: 'MetadataVerified' })])).toBe('1 paper · 0 read in full · 0 from the abstract only · 1 with nothing extracted')
  })

  it('shortens the author list', () => {
    expect(authorShort([])).toBe('No author listed')
    expect(authorShort(['Ada Fixture'])).toBe('Fixture')
    expect(authorShort(['Fixture, Ada', 'Sam Other'])).toBe('Fixture & Other')
    expect(authorShort(['Ada Fixture', 'Sam Other', 'Pat Third'])).toBe('Fixture et al.')
  })
})

describe('plan editing', () => {
  it('reads one item per non-empty line', () => {
    expect(linesOf(' first question \n\n second question\n')).toEqual(['first question', 'second question'])
  })
  it('knows when the plan was changed', () => {
    expect(planChanged(plan(), plan())).toBe(false)
    expect(planChanged(plan(), plan({ questions: ['A different synthetic question?'] }))).toBe(true)
  })
  it('names what the server would reject', () => {
    expect(planProblems(plan())).toEqual([])
    expect(planProblems(plan({ problem: 'Too short', questions: [], objectives: ['short'], scope: { population: '', geography: 'Nowhere', timeframe: '2020' } }))).toEqual([
      'Describe the research problem in at least 40 characters.',
      'Add at least one research question.',
      'Each objective needs at least 10 characters.',
      'Say who the study population is.',
    ])
    expect(planProblems(plan({ questions: Array.from({ length: 6 }, (_, i) => `Synthetic question number ${i}?`) }))).toEqual(['Keep to five research questions at most.'])
  })
})
