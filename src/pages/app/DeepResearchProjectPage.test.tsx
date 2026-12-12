// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { EvidenceMatrix, EvidenceMatrixRow, EvidencePlan, EvidenceProject, EvidenceReport, EvidenceSearchLog } from '../../api/evidenceEngine'

// Every paper and DOI here is synthetic.

const counts = { identified: 77, afterDeduplication: 7, unresolvable: 2, retracted: 1, overCap: 0, screened: 6, included: 5, excluded: 1, fullTextObtained: 1, abstractOnly: 4, extracted: 5, evidenceRecords: 5 }

const project = (patch: Partial<EvidenceProject> = {}): EvidenceProject => ({
  id: 'e1', topic: 'A synthetic topic used only for tests', reportType: 'InvestigationReport', academicLevel: 'Masters', citationStyle: 'APA7',
  status: 'AwaitingMatrixApproval', currentStage: 'Extraction', activity: 'Waiting for you to review the evidence matrix', resumeStatus: null,
  autoApprovePlan: false, error: null, createdAt: '2026-12-09T08:00:00Z', startedAt: '2026-12-09T08:00:01Z', updatedAt: '2026-12-09T08:06:00Z',
  elapsedSeconds: 360, budget: { budgetTokens: 1_500_000, spentTokens: 210_000, budgetCostUsd: 1.5, spentCostUsd: 0.31 },
  stages: (['Plan', 'Strategy', 'Retrieval', 'Resolve', 'Screening', 'FullText', 'Extraction'] as const).map(stage => ({
    stage, status: 'Completed', attempt: 1, startedAt: null, endedAt: null, elapsedSeconds: 30, estimatedRemainingSeconds: null,
    itemsTotal: stage === 'Retrieval' ? 14 : 5, itemsDone: stage === 'Retrieval' ? 14 : 5, cacheHits: 0, tokensIn: 0, tokensOut: 0, costUsd: 0.04, error: null,
  })),
  counts, ...patch,
})

const row = (patch: Partial<EvidenceMatrixRow> & { paperId: string; title: string }): EvidenceMatrixRow => ({
  publicationId: `pub-${patch.paperId}`, rank: 1, authors: ['Ada Fixture'], year: 2020, venue: 'Journal of Synthetic Fixtures',
  doi: `10.5555/synthetic.${patch.paperId}`, publicationType: 'JournalArticle', isPeerReviewed: true, venueIndexed: 'DOAJ', publishedVersionPreferred: false,
  originalDoi: null, decision: 'HighlyRelevant', justification: 'Matches the synthetic plan.', directness: 'Direct', verificationStatus: 'FullTextVerified',
  fullTextHeld: true, licence: 'cc-by', design: 'Cross-sectional survey', population: null, sample: '120 synthetic participants.', keyFinding: null,
  statistic: 'n = 120', limitation: null, riskOfBias: 'Not yet appraised', addedByUser: false, excludedByUser: false, extracted: true,
  evidence: [{ id: `ev-${patch.paperId}`, fieldType: 'Sample', text: '120 synthetic participants.', excerpt: 'The synthetic sample comprised 120 participants.', location: 'Methods', verificationStatus: 'FullTextVerified', statistics: [] }],
  ...patch,
})

const MATRIX: EvidenceMatrix = {
  status: 'AwaitingMatrixApproval', canApprove: true, counts,
  rows: [
    row({ paperId: 'a', title: 'Synthetic Study A' }),
    row({ paperId: 'p', title: 'Synthetic Study P', riskOfBias: 'Some concerns (CASP qualitative checklist (adapted); abstract only)',
      appraisal: { design: 'Qualitative', tool: 'CASP qualitative checklist (adapted)', overall: 'SomeConcerns', overallReason: 'Some concerns overall: Researcher reflexivity rated some concerns.', basis: 'Abstract',
        domains: [{ label: 'Researcher reflexivity', rating: 'SomeConcerns', rationale: 'The abstract does not say.', quote: null, quoteVerified: null, note: 'Rated Low without a supporting sentence, so recorded as SomeConcerns.' }] },
      publishedVersionPreferred: true, originalDoi: '10.5555/synthetic.p.preprint', verificationStatus: 'AbstractVerified', directness: 'Indirect', design: 'Semi-structured interviews' }),
  ],
}

const PLAN: EvidencePlan = {
  id: 'pl1', version: 1, author: 'model', approvedAt: null, createdAt: '2026-12-09T08:00:30Z',
  content: {
    problem: 'A synthetic research problem used only by automated tests of the page.', discipline: 'Testing',
    constructs: [{ name: 'Synthetic construct', definition: 'Exists only in this fixture.' }], variables: [],
    questions: ['What does the synthetic fixture show?'], objectives: ['To exercise the page.'],
    scope: { population: 'Synthetic participants', geography: 'Nowhere', timeframe: '2015-2025' },
    theories: [], approachRecommendation: 'MixedMethods', ambiguities: [], clarifyingQuestions: ['Which synthetic setting do you mean?'],
  },
}

const LOG: EvidenceSearchLog = {
  strategy: { conceptBlocks: [], queryFamilies: [], dateRange: { fromYear: 2015, toYear: 2025 }, inclusionCriteria: ['Synthetic studies'], exclusionCriteria: ['Off-topic fixtures'] },
  executions: [
    { id: 'x1', source: 'OpenAlex', queryFamily: 'core', queryText: 'synthetic fixture core', filters: null, isGapTest: false, executedAt: '2026-12-09T08:01:00Z', resultCount: null, returnedCount: 6, durationMs: 900, error: null },
    { id: 'x2', source: 'PubMed', queryFamily: 'core', queryText: 'synthetic fixture core', filters: null, isGapTest: false, executedAt: '2026-12-09T08:01:01Z', resultCount: null, returnedCount: 0, durationMs: 300, error: '429 Too Many Requests' },
  ],
  counts, exclusionReasons: { 'Off topic': 1 },
}

const api = vi.hoisted(() => ({
  create: vi.fn(), list: vi.fn(), get: vi.fn(), plan: vi.fn(), approvePlan: vi.fn(), matrix: vi.fn(), setExcluded: vi.fn(), addPaper: vi.fn(),
  approveMatrix: vi.fn(), searchLog: vi.fn(), pause: vi.fn(), resume: vi.fn(), cancel: vi.fn(), report: vi.fn(), reportDocx: vi.fn(),
}))
vi.mock('../../api/evidenceEngine', () => ({ evidenceEngineApi: api }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const { default: DeepResearchProjectPage } = await import('./DeepResearchProjectPage')

const open = (path = '/app/deep-research/projects/e1') => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/app/deep-research/projects" element={<DeepResearchProjectPage />} />
      <Route path="/app/deep-research/projects/:id" element={<DeepResearchProjectPage />} />
    </Routes>
  </MemoryRouter>)

beforeEach(() => {
  api.get.mockResolvedValue(project())
  api.matrix.mockResolvedValue(MATRIX)
  api.plan.mockResolvedValue(PLAN)
  api.searchLog.mockResolvedValue(LOG)
  api.list.mockResolvedValue([])
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

const block = (patch: Partial<EvidenceReport['document']['blocks'][number]>) => ({ type: 'paragraph' as const, text: null, level: 0, items: null, columns: null, rows: null, ...patch })

const REPORT: EvidenceReport = {
  status: 'ReportReady', publishable: true, wordCount: 5200, generatedAt: '2026-12-09T08:20:00Z',
  document: {
    title: 'A synthetic topic used only for tests', wordCount: 5200, publishable: true, generatedAt: '2026-12-09T08:20:00Z',
    blocks: [
      block({ type: 'title', text: 'A synthetic topic used only for tests' }),
      block({ type: 'heading', level: 1, text: '1 Research problem and context' }),
      block({ text: 'A synthetic sample of 120 participants was reported (Fixture, 2020a).' }),
      block({ type: 'table', columns: ['Study', 'Evidence read'], rows: [['Fixture (2020a)', 'Full text']] }),
      block({ type: 'heading', level: 1, text: '13 References' }),
      block({ type: 'reference', text: 'Fixture, A. (2020a). Synthetic Study A. *Journal of Synthetic Fixtures*. https://doi.org/10.5555/synthetic.a' }),
    ],
  },
  validation: {
    findings: [{ rule: 'V4', severity: 'Warning', section: 's6.2', message: 'A paragraph of claims carries no citation.', quote: 'A synthetic paragraph.' }],
    hardStops: 0, warnings: 1, wordCount: 5200, citedPublications: 5, citedEvidenceRecords: 12, citedSentenceShare: 0.5, peerReviewedShare: 1,
    missingInputs: ['A foundational source for the synthetic theory'], notYetBuilt: ['No risk-of-bias rating.'],
    claimChecks: { pairs: 2, judged: 2, notJudged: 0, supported: 2, partiallySupported: 0, notSupported: 0, contradicted: 0, cannotVerify: 0, limit: null, retractionsChecked: 5, retractionsFailed: 0 },
    qualityReview: { score: 82, rawScore: 82, capped: false, reviews: 2, repairPasses: 1, repairedSections: ['s6.2'], majorIssues: 0, minorIssues: 1,
      areas: [{ area: 'CriticalAppraisal', label: 'Critical appraisal', points: 12, max: 15, reason: 'Risk of bias is weighed in most themes.' }],
      summary: 'A synthetic summary.', model: 'fake-review', sameModelAsWriter: false, failed: false, outcome: 'No major issue was found.' },
  },
}

const reportStages = (['Synthesis', 'Outline', 'Writing', 'Validation'] as const).map(stage => ({
  stage, status: 'Completed', attempt: 1, startedAt: null, endedAt: null, elapsedSeconds: 20, estimatedRemainingSeconds: null,
  itemsTotal: stage === 'Writing' ? 15 : 1, itemsDone: stage === 'Writing' ? 15 : 1, cacheHits: 0, tokensIn: 0, tokensOut: 0, costUsd: 0.01, error: null,
}))

describe('Deep Research project page', () => {
  it('opens a finished project on its report, with the checks and a Word download', async () => {
    const base = project()
    api.get.mockResolvedValue(project({ status: 'ReportReady', stages: [...base.stages, ...reportStages] }))
    api.report.mockResolvedValue(REPORT)
    api.reportDocx.mockResolvedValue(new Blob(['synthetic']))
    const createUrl = vi.fn(() => 'blob:synthetic'); const revokeUrl = vi.fn()
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl })
    open('/app/deep-research/projects/e1')

    expect(await screen.findByRole('heading', { name: '1 Research problem and context' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Report' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText(/5,200 words · 5 sources cited · 50% of sentences/)).toBeTruthy()
    expect(screen.getByText('A synthetic sample of 120 participants was reported (Fixture, 2020a).')).toBeTruthy()
    expect(screen.getByText('Journal of Synthetic Fixtures').tagName).toBe('EM')          // italics in a reference are rendered, not shown as asterisks
    expect(screen.getByText(/no failed checks, 1 note to read/)).toBeTruthy()
    expect(screen.getByText('Section 6.2.')).toBeTruthy()
    expect(screen.getByText('No risk-of-bias rating.')).toBeTruthy()
    expect(screen.getByText(/2 of 2 sentence–evidence pairs judged \(2 supported\)/)).toBeTruthy()
    expect(screen.getByText(/Marked 82 \/ 100 against the rubric/)).toBeTruthy()
    expect(screen.getByText('12 / 15')).toBeTruthy()
    expect(screen.getByText('Risk of bias is weighed in most themes.')).toBeTruthy()
    expect(within(screen.getByRole('navigation', { name: 'Report contents' })).getByText('13 References')).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: /Download Word file/ }))
    await waitFor(() => expect(api.reportDocx).toHaveBeenCalledWith('e1'))
    expect(createUrl).toHaveBeenCalled()
  })

  it('says plainly when the report is a review copy', async () => {
    const base = project()
    api.get.mockResolvedValue(project({ status: 'ReportBlocked', stages: [...base.stages, ...reportStages] }))
    api.report.mockResolvedValue({ ...REPORT, status: 'ReportBlocked', publishable: false, validation: { ...REPORT.validation!, hardStops: 1,
      findings: [{ rule: 'V6', severity: 'HardStop', section: 's1', message: 'The figure 87.5 does not appear in the source this sentence cites.', quote: null }] } })
    open('/app/deep-research/projects/e1')
    expect(await screen.findByText(/This is a review copy: 1 check failed/)).toBeTruthy()
    expect(screen.getByText(/The figure 87.5 does not appear/)).toBeTruthy()
  })

  it('keeps following a project while its report is being written', async () => {
    const base = project()
    api.get.mockResolvedValue(project({ status: 'Writing', activity: 'Writing sections 4/15', stages: [...base.stages, ...reportStages.slice(0, 2), { ...reportStages[2], status: 'Running', itemsDone: 4 }] }))
    open('/app/deep-research/projects/e1')
    expect(await screen.findByText(/Write the sections/)).toBeTruthy()
    expect(screen.getByText('4 of 15 sections')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Report' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('button', { name: /Pause/ })).toBeTruthy()
  })

  it('opens on the evidence matrix when the project is waiting for review, and says what each paper rests on', async () => {
    open()
    const a = (await screen.findByText('Synthetic Study A')).closest('tr')!
    expect(within(a).getByText('Full text')).toBeTruthy()
    const p = screen.getByText('Synthetic Study P').closest('tr')!
    expect(within(p).getByText('Abstract only')).toBeTruthy()
    expect(within(p).getByText('Published version used')).toBeTruthy()
    expect(within(p).getByText('Some concerns')).toBeTruthy()                            // the appraisal, with its tool
    expect(within(p).getByText('CASP qualitative checklist (adapted)')).toBeTruthy()
    expect(within(a).getByText('Not yet appraised')).toBeTruthy()
    expect(screen.getByText('2 papers · 1 read in full · 1 from the abstract only')).toBeTruthy()
  })

  it('filters the matrix and shows the excerpt behind a paper', async () => {
    const user = userEvent.setup()
    open()
    await screen.findByText('Synthetic Study A')
    await user.selectOptions(screen.getByLabelText('Design'), 'Qualitative')
    expect(screen.queryByText('Synthetic Study A')).toBeNull()
    expect(screen.getByText('Synthetic Study P')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Show evidence' }))
    expect(screen.getByText('“The synthetic sample comprised 120 participants.”')).toBeTruthy()
    expect(screen.getByText(/Appraised with CASP qualitative checklist \(adapted\), for a qualitative study; read from the abstract only/)).toBeTruthy()
    expect(screen.getByText('Rated Low without a supporting sentence, so recorded as SomeConcerns.')).toBeTruthy()
    expect(screen.getByText(/Found in: Methods/)).toBeTruthy()
  })

  it('removes a paper and approves the matrix', async () => {
    const user = userEvent.setup()
    api.setExcluded.mockResolvedValue({ ...MATRIX, rows: [{ ...MATRIX.rows[0], excludedByUser: true }, MATRIX.rows[1]] })
    api.approveMatrix.mockResolvedValue(project({ status: 'MatrixApproved' }))
    open()
    await screen.findByText('Synthetic Study A')

    await user.click(screen.getAllByRole('button', { name: 'Remove' })[0])
    expect(api.setExcluded).toHaveBeenCalledWith('e1', 'a', true)
    expect(await screen.findByRole('button', { name: 'Put back' })).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Approve this evidence' }))
    expect(api.approveMatrix).toHaveBeenCalledWith('e1')
    expect(await screen.findByText('Evidence approved')).toBeTruthy()
  })

  it('shows the plan for approval and sends an edit as a new version', async () => {
    const user = userEvent.setup()
    api.get.mockResolvedValue(project({ status: 'AwaitingPlanApproval', stages: project().stages.slice(0, 1) }))
    api.approvePlan.mockResolvedValue(project({ status: 'Searching', stages: project().stages.slice(0, 1) }))
    open()

    expect(await screen.findByText('Which synthetic setting do you mean?')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Approve and start the search' })).toBeTruthy()
    const place = screen.getByLabelText('Place')
    await user.clear(place)
    await user.type(place, 'A synthetic district')
    await user.click(screen.getByRole('button', { name: 'Save changes and start the search' }))

    expect(api.approvePlan).toHaveBeenCalledWith('e1', expect.objectContaining({ scope: { population: 'Synthetic participants', geography: 'A synthetic district', timeframe: '2015-2025' } }))
  })

  it('shows the stage timeline with counts, and offers Pause only while working', async () => {
    const user = userEvent.setup()
    const stages = project().stages.map(s => s.stage === 'Extraction'
      ? { ...s, status: 'Running', itemsDone: 2, estimatedRemainingSeconds: 150 } : s)
    api.get.mockResolvedValue(project({ status: 'Extracting', stages, activity: 'Extracting evidence 2/5' }))
    api.pause.mockResolvedValue(project({ status: 'Paused', resumeStatus: 'Extracting', stages }))
    open()

    expect(await screen.findByText('8. Extract evidence')).toBeTruthy()
    expect(screen.getByText('2 of 5 papers')).toBeTruthy()
    expect(screen.getByText(/about 3 min left/)).toBeTruthy()
    expect(screen.getByText('14 of 14 searches')).toBeTruthy()
    expect(screen.getByText('Found by the searches').nextElementSibling?.textContent).toBe('77')

    await user.click(screen.getByRole('button', { name: 'Pause' }))
    expect(await screen.findByRole('button', { name: 'Resume' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
  })

  it('says why the project paused when the Research Points ran short, and how to go on', async () => {
    api.get.mockResolvedValue(project({ status: 'Paused', resumeStatus: 'Searching', activity: 'Paused: not enough Research Points',
      error: 'This needs up to 100 Research Points and you have 20 available.' }))
    open()

    expect(await screen.findByText(/This needs up to 100 Research Points and you have 20 available\./)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Get more Research Points' }).getAttribute('href')).toBe('/pricing')
    expect(screen.getByRole('button', { name: 'Resume' })).toBeTruthy()
    expect(screen.queryByText(/Nothing is running/)).toBeNull()
  })

  it('lists every search in the log and says plainly when some failed', async () => {
    const user = userEvent.setup()
    open()
    await screen.findByText('Synthetic Study A')
    await user.click(screen.getByRole('tab', { name: 'Search log' }))

    expect(await screen.findByText(/1 of 2 searches failed and returned nothing/)).toBeTruthy()
    expect(screen.getByText('Failed: 429 Too Many Requests')).toBeTruthy()
    expect(screen.getByText('Off topic')).toBeTruthy()
  })

  it('starts a project from a topic', async () => {
    const user = userEvent.setup()
    api.create.mockResolvedValue(project({ status: 'Created', stages: [] }))
    open('/app/deep-research/projects')

    const start = await screen.findByRole('button', { name: 'Start project' })
    expect((start as HTMLButtonElement).disabled).toBe(true)
    await user.type(screen.getByLabelText('Topic'), 'A synthetic topic used only for tests')
    await user.click(start)

    await waitFor(() => expect(api.create).toHaveBeenCalledWith({
      topic: 'A synthetic topic used only for tests', reportType: 'InvestigationReport', academicLevel: 'Masters', autoApprovePlan: false,
    }))
  })

  it('says why a failed project stopped and offers to continue', async () => {
    api.get.mockResolvedValue(project({ status: 'Failed', resumeStatus: 'Searching', error: 'Every database search failed, so there is nothing to screen.' }))
    open()
    expect(await screen.findByText(/Every database search failed/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})
