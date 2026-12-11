// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import toast, { Toaster } from 'react-hot-toast'
import type {
  AppraisalRating, AppraisalRecord, AppraisalRunStatus, AppraisalSummary, PaginatedAppraisal, RiskOfBiasTool, SystematicReviewDetail,
} from '../../../types/systematicReview'
import { makeCriterion, makeDetail } from '../testFixtures'

const sr = vi.hoisted(() => ({
  getAppraisalRecords: vi.fn(), getAppraisalStatus: vi.fn(), runAppraisal: vi.fn(), stopAppraisal: vi.fn(), rerunAppraisalForPaper: vi.fn(),
  updateAppraisalRating: vi.fn(), setAppraisalSkipped: vi.fn(), getAppraisalClearImpact: vi.fn(), clearAppraisal: vi.fn(), setRiskOfBiasTool: vi.fn(),
  getPaperFullText: vi.fn(), exportRiskOfBiasCsv: vi.fn(), getExtractionRecords: vi.fn(), recoverAbstracts: vi.fn(), uploadPdf: vi.fn(),
  useAbstractFallback: vi.fn(), useAbstractFallbackForAll: vi.fn(), setStudyAppraisalTool: vi.fn(),
}))
vi.mock('../../../api/systematicReview', () => ({ systematicReviewApi: sr }))
vi.mock('../../../hooks/useCreditGate', () => ({ useCreditGate: () => () => true }))

import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { AppraisalStep } from './AppraisalStep'

const ROB2 = ['Randomisation process', 'Deviations from intended interventions', 'Missing outcome data', 'Measurement of the outcome', 'Selection of the reported result']
const ROBINS = ['Confounding', 'Selection of participants', 'Classification of interventions', 'Deviations from intended interventions', 'Missing data', 'Measurement of outcomes', 'Selection of the reported result']

const rating = (i: number, over: Partial<AppraisalRating> = {}): AppraisalRating => ({
  id: `r${i}`, domain: `D${i}`, domainLabel: ROB2[i], domainIndex: i, rating: 'Low', aiRating: null, aiRationale: 'Randomised.',
  supportingQuote: 'We randomised 120 adults to tablets.', quoteVerified: true, isManualOverride: false, checkedAt: null, readFromFullText: false,
  aiModel: 'model-x', promptVersion: 'rob-v2', ...over,
})
const record = (over: Partial<AppraisalRecord> = {}, ratings?: AppraisalRating[]): AppraisalRecord => ({
  paperId: 'p1', title: 'Tablets and engagement', authors: 'Okello, J.', publicationDate: '2020', journal: 'Computers & Education', doi: '10.1/a', source: 'PubMed',
  typeBadge: 'Online source', citations: 3, abstract: 'We randomised 120 adults to tablets or none.', fullTextStatus: 'PdfUnavailable', useAbstractFallback: true,
  overall: 'Low', overallReason: 'Low: all 5 domains rated Low.', overallAdvice: null, ratings: ratings ?? ROB2.map((_, i) => rating(i)), ...over,
})
const summary = (over: Partial<AppraisalSummary> = {}): AppraisalSummary => ({
  tool: 'RobTwo', total: 2, pending: 0, assessed: 2, levels: { Pending: 0, Low: 2 }, needsPdf: 0, abstractOnly: 2, noUsableText: 0, readyToRun: 0, toCheck: 0, checked: 0,
  edited: 0, ratingsTotal: 10, fromFullText: 0, fromAbstract: 2, aiModel: 'model-x', ...over,
})
const pageOf = (items: AppraisalRecord[], s: AppraisalSummary = summary(), warning: string | null = null): PaginatedAppraisal =>
  ({ items, total: items.length, page: 1, pageSize: 20, summary: s, toolDesignMismatchWarning: warning })
const status = (over: Partial<AppraisalRunStatus> = {}): AppraisalRunStatus => ({ isRunning: false, done: 0, total: 0, skipped: 0, result: null, error: null, ...over })

const loadDetail = vi.fn()
const onGoToStep = vi.fn()
const detail = (tool: RiskOfBiasTool = 'RobTwo', over: Partial<SystematicReviewDetail> = {}) => makeDetail({
  criteria: [makeCriterion()], riskOfBiasTool: tool,
  fullTextScreeningSummary: { total: 2, included: 2, excluded: 0, needsManualReview: 0, pending: 0 } as never, ...over,
})

function setup(d: SystematicReviewDetail = detail()) {
  useSystematicReviewStore.setState({ details: { [d.id]: d }, loadDetail })
  return render(<><AppraisalStep detail={d} onGoToStep={onGoToStep} /><Toaster /></>)
}
const purple = () => screen.getAllByRole('button').filter(b => b.className.split(/\s+/).includes('bg-purple-accent'))

beforeEach(() => {
  vi.clearAllMocks()
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
  sr.getAppraisalRecords.mockResolvedValue(pageOf([record(), record({ paperId: 'p2', title: 'Second study' }, ROB2.map((_, i) => rating(i, { id: `s${i}` })))]))
  sr.getAppraisalStatus.mockResolvedValue(status())
  sr.runAppraisal.mockResolvedValue({ jobId: 'j' })
  sr.stopAppraisal.mockResolvedValue(undefined)
  sr.updateAppraisalRating.mockResolvedValue(rating(0))
  sr.setAppraisalSkipped.mockResolvedValue(undefined)
  sr.setRiskOfBiasTool.mockResolvedValue('RobinsI')
  sr.getPaperFullText.mockResolvedValue({ fullTextContent: null })
  sr.getExtractionRecords.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 100, summary: {} })
  loadDetail.mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); toast.remove() })

describe('the table', () => {
  it('shows each domain as a word and a symbol, with the overall and why', async () => {
    sr.getAppraisalRecords.mockResolvedValue(pageOf([
      record({ overall: 'High', overallReason: 'High: Randomisation process rated High.' }, ROB2.map((_, i) => rating(i, i === 0 ? { rating: 'High' } : {}))),
    ]))
    setup()
    const table = await screen.findByRole('table')
    expect(within(table).getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Study', ...ROB2, 'Overall'])
    expect(within(table).getAllByText(/Low/).length).toBeGreaterThan(3)
    expect(within(table).getByText('High: Randomisation process rated High.')).toBeTruthy()
    expect(within(table).getByText('From the abstract')).toBeTruthy()
  })

  it('marks ratings that need a look, in words', async () => {
    sr.getAppraisalRecords.mockResolvedValue(pageOf([
      record({}, ROB2.map((_, i) => rating(i, i === 0 ? { quoteVerified: false } : i === 1 ? { isManualOverride: true, rating: 'High', aiRating: 'Low' } : {}))),
    ], summary({ toCheck: 1, checked: 1, edited: 1, ratingsTotal: 5 })))
    setup()
    const table = await screen.findByRole('table')
    expect(within(table).getByText('Check')).toBeTruthy()
    expect(within(table).getByText('Set by you')).toBeTruthy()
    expect(await screen.findByText(/1 rating has no supporting quote in the text/)).toBeTruthy()
    expect(screen.getByText('1 of 5 ratings checked by you · 1 with no supporting quote in the text')).toBeTruthy()
  })

  it('shows the seven ROBINS-I domains through the same component', async () => {
    sr.getAppraisalRecords.mockResolvedValue(pageOf([
      record({ overall: 'Serious', overallReason: 'Serious: Missing data with no information (counted as Serious).' },
        ROBINS.map((l, i) => rating(i, { domainLabel: l, rating: i === 4 ? 'NoInformation' : 'Low' }))),
    ], summary({ tool: 'RobinsI', ratingsTotal: 7 })))
    setup(detail('RobinsI'))
    const table = await screen.findByRole('table')
    expect(within(table).getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Study', ...ROBINS, 'Overall'])
    expect(within(table).getAllByText(/No information/).length).toBeGreaterThan(0)
  })
})

describe('assessing the studies', () => {
  it('offers one primary action with the cost, and starts a run', async () => {
    sr.getAppraisalRecords.mockResolvedValue(pageOf([record()], summary({ readyToRun: 3 })))
    setup()
    const run = await screen.findByRole('button', { name: 'Assess 3 studies' })
    expect(screen.getByText('3 studies to assess. 8 credits per run.')).toBeTruthy()
    expect(purple()).toHaveLength(1)
    fireEvent.click(run)
    await waitFor(() => expect(sr.runAppraisal).toHaveBeenCalledWith('r1'))
  })

  it('shows progress with a stop, and a run in flight survives a reload', async () => {
    sr.getAppraisalStatus.mockResolvedValue(status({ isRunning: true, done: 2, total: 5 }))
    sr.getAppraisalRecords.mockResolvedValue(pageOf([record()], summary({ readyToRun: 3 })))
    setup()
    expect(await screen.findByText('Assessing study 3 of 5')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Stop after the current studies' }))
    await waitFor(() => expect(sr.stopAppraisal).toHaveBeenCalledWith('r1'))
    expect(screen.queryByRole('button', { name: /^Assess \d+ stud/ })).toBeNull()
  })

  it('names the studies that failed and why, and shows a failed run as an error', async () => {
    sr.getAppraisalStatus.mockResolvedValue(status({
      error: 'The model could not assess any study. Nothing was charged. Try again in a moment.',
      result: { attempted: 3, assessed: 2, failed: [{ paperId: 'p9', title: 'Third study', reason: 'The model could not be reached.' }], noText: 0, cancelled: false, ranAt: null, truncated: 0 },
    }))
    setup()
    expect(await screen.findByText('Assessed 2 studies of 3. 1 could not be assessed.')).toBeTruthy()
    expect(screen.getByText(/Third study: The model could not be reached\./)).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toMatch(/could not assess any study/)
  })

  it('makes checking the one purple action while ratings need a look', async () => {
    sr.getAppraisalRecords.mockResolvedValue(pageOf([record()], summary({ readyToRun: 2, toCheck: 1 })))
    setup()
    await screen.findByRole('table')
    expect(screen.getByRole('button', { name: 'Assess 2 studies' }).className).not.toContain('bg-purple-accent')
  })
})

describe('the tool', () => {
  it('changes freely before any rating exists', async () => {
    sr.getAppraisalRecords.mockResolvedValue(pageOf([record({ overall: 'Pending' }, ROB2.map((_, i) => rating(i, { rating: 'Pending' })))], summary({ ratingsTotal: 0, assessed: 0, pending: 2, readyToRun: 2 })))
    setup()
    fireEvent.click(await screen.findByRole('radio', { name: /ROBINS-I/ }))
    await waitFor(() => expect(sr.setRiskOfBiasTool).toHaveBeenCalledWith('r1', 'RobinsI'))
    expect(sr.clearAppraisal).not.toHaveBeenCalled()
  })

  it('says what changing it deletes once ratings exist, and only then clears and changes', async () => {
    sr.getAppraisalClearImpact.mockResolvedValue({ tool: 'RobTwo', ratings: 10, edited: 2, studies: 2, gradeAssessments: 1 })
    sr.clearAppraisal.mockResolvedValue({ tool: 'RobTwo', ratings: 10, edited: 2, studies: 2, gradeAssessments: 1 })
    setup()
    fireEvent.click(await screen.findByRole('radio', { name: /ROBINS-I/ }))
    expect(await screen.findByText(/This deletes 10 ratings for 2 studies \(2 you set yourself\)\. Evidence Grading's 1 risk of bias rating/)).toBeTruthy()
    expect(sr.clearAppraisal).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete ratings and change tool' }))
    await waitFor(() => expect(sr.setRiskOfBiasTool).toHaveBeenCalledWith('r1', 'RobinsI'))
    expect(sr.clearAppraisal).toHaveBeenCalledWith('r1')
  })

  it("shows the studies' designs advice beside the choice", async () => {
    sr.getAppraisalRecords.mockResolvedValue(pageOf([record()], summary(), 'This review uses RoB 2, but 3 of 4 studies describe themselves as non-randomised.'))
    setup(detail('RobTwo', { riskOfBiasToolNote: 'RoB 2 was chosen automatically from the included studies\' designs.' }))
    expect(await screen.findByText(/3 of 4 studies describe themselves as non-randomised/)).toBeTruthy()
    expect(screen.getByText(/chosen automatically/)).toBeTruthy()
  })
})

describe('checking a study', () => {
  it('opens the study and sets a rating by choosing it, not by clicking round a cycle', async () => {
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Tablets and engagement' }))
    const panel = await screen.findByRole('dialog', { name: /Ratings for Tablets and engagement/ })
    expect(within(panel).getByText(/We randomised 120 adults to tablets or none/)).toBeTruthy()
    const group = within(panel).getByRole('group', { name: 'Randomisation process' })
    fireEvent.click(within(group).getByRole('radio', { name: /High/ }))
    await waitFor(() => expect(sr.updateAppraisalRating).toHaveBeenCalledWith('r1', 'r0', { rating: 'High' }))
  })

  it('confirms a rating as read and puts back the model\'s rating', async () => {
    sr.getAppraisalRecords.mockResolvedValue(pageOf([record({}, ROB2.map((_, i) => rating(i, i === 0 ? { isManualOverride: true, rating: 'High', aiRating: 'Low' } : {})))]))
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Tablets and engagement' }))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByText('The model rated: Low')).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: "Put back the model's rating" }))
    await waitFor(() => expect(sr.updateAppraisalRating).toHaveBeenCalledWith('r1', 'r0', { restoreAi: true }))
    fireEvent.click(within(panel).getAllByRole('button', { name: 'Looks right' })[0])
    await waitFor(() => expect(sr.updateAppraisalRating).toHaveBeenCalledWith('r1', 'r1', { confirm: true }))
  })

  it('asks before replacing ratings the reviewer set, and keeps them if told to', async () => {
    sr.getAppraisalRecords.mockResolvedValue(pageOf([record({}, ROB2.map((_, i) => rating(i, i === 0 ? { isManualOverride: true, rating: 'High', aiRating: 'Low' } : {})))]))
    sr.rerunAppraisalForPaper.mockResolvedValue(record())
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Tablets and engagement' }))
    const panel = await screen.findByRole('dialog')
    fireEvent.click(within(panel).getByRole('button', { name: 'Assess this study again' }))
    expect(within(panel).getByText(/You set 1 rating for this study\. Keep it/)).toBeTruthy()
    expect(sr.rerunAppraisalForPaper).not.toHaveBeenCalled()
    fireEvent.click(within(panel).getByRole('button', { name: 'Keep my ratings' }))
    await waitFor(() => expect(sr.rerunAppraisalForPaper).toHaveBeenCalledWith('r1', 'p1', true))
  })

  it('assesses a study with no set ratings straight away', async () => {
    sr.rerunAppraisalForPaper.mockResolvedValue(record())
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Tablets and engagement' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Assess this study again' }))
    await waitFor(() => expect(sr.rerunAppraisalForPaper).toHaveBeenCalledWith('r1', 'p1', true))
  })
})

describe('F2: each study in the tool its design needs', () => {
  it('shows one tab per tool when studies use different tools, each listing its own studies', async () => {
    const robins = record({ paperId: 'p9', title: 'A non-randomised study', tool: 'RobinsI', toolSetForStudy: true, overall: 'NoInformation', overallReason: 'No information.' },
      ROBINS.map((l, i) => rating(i, { id: `n${i}`, domainLabel: l, rating: 'NoInformation' })))
    sr.getAppraisalRecords.mockImplementation(async (_id: string, params: { tool?: string }) =>
      params?.tool === 'RobinsI' ? pageOf([robins], summary({ tools: { RobTwo: 1, RobinsI: 1 } }))
        : pageOf([record({ tool: 'RobTwo' })], summary({ tools: { RobTwo: 1, RobinsI: 1 } })))
    setup()
    await screen.findByRole('table')
    expect(sr.getAppraisalRecords).toHaveBeenLastCalledWith('r1', expect.objectContaining({ tool: 'RobTwo' }))
    fireEvent.click(screen.getByRole('tab', { name: /ROBINS-I · 1 study/ }))
    await waitFor(() => expect(sr.getAppraisalRecords).toHaveBeenLastCalledWith('r1', expect.objectContaining({ tool: 'RobinsI', page: 1 })))
    const table = await screen.findByRole('table')
    await waitFor(() => expect(within(table).getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Study', ...ROBINS, 'Overall']))
  })

  it('shows the tool a misfit study\'s design points to, and asks before deleting its ratings to switch', async () => {
    sr.getAppraisalRecords.mockResolvedValue(pageOf([record({ tool: 'RobTwo', suggestedTool: 'RobinsI', designEvidence: 'abstract: "non-randomised"' })]))
    sr.setStudyAppraisalTool.mockResolvedValue(record({ tool: 'RobinsI', toolSetForStudy: true }))
    setup()
    const table = await screen.findByRole('table')
    expect(within(table).getByText('Design fits ROBINS-I')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tablets and engagement' }))
    const panel = await screen.findByRole('dialog', { name: /Ratings for/ })
    expect(within(panel).getByText(/Its own words point to ROBINS-I \(abstract: "non-randomised"\)/)).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: 'Use ROBINS-I for this study' }))
    expect(sr.setStudyAppraisalTool).not.toHaveBeenCalled()
    const confirm = within(panel).getByRole('group', { name: /Rate this study with ROBINS-I\?/ })
    expect(within(confirm).getByText(/deletes this study's 5 RoB 2 ratings/)).toBeTruthy()
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete its ratings and change' }))
    await waitFor(() => expect(sr.setStudyAppraisalTool).toHaveBeenCalledWith('r1', 'p1', 'RobinsI', true))
  })

  it('switches a study with no ratings straight away, and can put it back on the review\'s tool', async () => {
    const unrated = record({ tool: 'RobinsI', toolSetForStudy: true, overall: 'Pending' }, ROBINS.map((l, i) => rating(i, { domainLabel: l, rating: 'Pending' })))
    sr.getAppraisalRecords.mockResolvedValue(pageOf([unrated]))
    sr.setStudyAppraisalTool.mockResolvedValue(record({ tool: 'RobTwo' }))
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Tablets and engagement' }))
    const panel = await screen.findByRole('dialog', { name: /Ratings for/ })
    fireEvent.click(within(panel).getByRole('button', { name: "Use the review's tool (RoB 2)" }))
    await waitFor(() => expect(sr.setStudyAppraisalTool).toHaveBeenCalledWith('r1', 'p1', null, false))
  })
})

describe('skipping and the empty state', () => {
  it('skips and un-skips', async () => {
    const { rerender } = setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Skip it' }))
    await waitFor(() => expect(sr.setAppraisalSkipped).toHaveBeenCalledWith('r1', true))

    rerender(<><AppraisalStep detail={detail('RobTwo', { riskOfBiasSkipped: true })} onGoToStep={onGoToStep} /><Toaster /></>)
    expect(await screen.findByText('You chose to skip risk of bias')).toBeTruthy()
    expect(screen.queryByText('Appraisal tool')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Assess risk of bias after all' }))
    await waitFor(() => expect(sr.setAppraisalSkipped).toHaveBeenCalledWith('r1', false))
  })

  it('points to full text screening when nothing is included yet', async () => {
    setup(detail('RobTwo', { fullTextScreeningSummary: null }))
    fireEvent.click(await screen.findByRole('button', { name: 'Go to full text screening' }))
    expect(onGoToStep).toHaveBeenCalledWith('screening-ft')
  })
})

describe('the methods sentence', () => {
  it('is written from what happened and can be downloaded as CSV', async () => {
    sr.getAppraisalRecords.mockResolvedValue(pageOf([record()], summary({ ratingsTotal: 10, checked: 4, edited: 1, fromAbstract: 2 })))
    setup()
    fireEvent.click(await screen.findByText('Risk of bias record for your methods section'))
    expect(screen.getByText(/Risk of bias was assessed with RoB 2 \(5 domains\) by an AI model \(model-x\), reading the abstract of 2 studies\. The reviewer confirmed or set 4 of 10 domain ratings; 1 \(10%\) were changed by hand\./)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Download the ratings/ })).toBeTruthy()
  })
})
