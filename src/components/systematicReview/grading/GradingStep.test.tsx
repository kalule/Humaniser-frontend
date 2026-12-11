// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import toast, { Toaster } from 'react-hot-toast'
import type {
  GradingRating, GradingRecord, GradingRecordsResponse, GradingRunStatus, GradingSummary, RiskOfBiasTool, SystematicReviewDetail,
} from '../../../types/systematicReview'
import { makeCriterion, makeDetail } from '../testFixtures'

const sr = vi.hoisted(() => ({
  getGradingRecords: vi.fn(), getGradingStatus: vi.fn(), runGrading: vi.fn(), stopGrading: vi.fn(), rerunGradingOutcome: vi.fn(),
  updateGradingRating: vi.fn(), setGradingSkipped: vi.fn(), updateExtractionVariable: vi.fn(), suggestOutcomeFlags: vi.fn(), exportEvidenceGradingCsv: vi.fn(),
}))
vi.mock('../../../api/systematicReview', () => ({ systematicReviewApi: sr }))
vi.mock('../../../hooks/useCreditGate', () => ({ useCreditGate: () => () => true }))
vi.mock('../../app/MetaAnalysisPanel', () => ({ default: () => <div>Meta-analysis panel</div> }))

import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { GradingStep } from './GradingStep'

const LABELS = ['Risk of bias', 'Inconsistency', 'Indirectness', 'Imprecision', 'Publication bias']
const rating = (i: number, over: Partial<GradingRating> = {}): GradingRating => ({
  id: `r${i}`, kind: 'Domain', key: `D${i}`, label: LABELS[i], index: i, rating: i === 3 ? 'Serious' : 'NotSerious', aiRating: null,
  aiRationale: 'Because.', source: 'Model', isManualOverride: false, checkedAt: null, ...over,
})
const record = (over: Partial<GradingRecord> = {}): GradingRecord => ({
  outcomeVariableId: 'o1', outcomeName: 'Exacerbations', studyCount: 4, overall: 'Moderate', starting: 'High',
  certaintyReason: 'Started High (randomised evidence). −1 Imprecision (serious). Result: Moderate.', stale: false, noEvidence: false,
  ratings: LABELS.map((_, i) => rating(i)), upgradeRatings: [], ...over,
})
const summary = (over: Partial<GradingSummary> = {}): GradingSummary => ({
  tool: 'RobTwo', observational: false, totalOutcomes: 2, pending: 0, veryLow: 0, low: 0, moderate: 2, high: 0, noEvidence: 0, stale: 0, readyToRun: 0,
  calculated: 1, byModel: 8, setByYou: 1, checked: 3, ratingsTotal: 10, aiModel: 'model-x', ...over,
})
const pageOf = (items: GradingRecord[], s: GradingSummary = summary()): GradingRecordsResponse => ({ items, summary: s })
const status = (over: Partial<GradingRunStatus> = {}): GradingRunStatus => ({ isRunning: false, done: 0, total: 0, result: null, error: null, ...over })

const loadDetail = vi.fn()
const onGoToStep = vi.fn()
const variables = [
  { id: 'v1', name: 'Exacerbations', isAiSuggested: false, isOutcome: true, sortOrder: 0, createdAt: '', description: null },
  { id: 'v2', name: 'Sample size', isAiSuggested: false, isOutcome: false, sortOrder: 1, createdAt: '', description: null },
]
const detail = (tool: RiskOfBiasTool = 'RobTwo', over: Partial<SystematicReviewDetail> = {}) => makeDetail({
  criteria: [makeCriterion()], riskOfBiasTool: tool, extractionVariables: variables,
  fullTextScreeningSummary: { total: 3, included: 3, excluded: 0, needsManualReview: 0, pending: 0 } as never, ...over,
})

function setup(d: SystematicReviewDetail = detail()) {
  useSystematicReviewStore.setState({ details: { [d.id]: d }, loadDetail })
  return render(<><GradingStep detail={d} onGoToStep={onGoToStep} /><Toaster /></>)
}
const purple = () => screen.getAllByRole('button').filter(b => b.className.split(/\s+/).includes('bg-purple-accent'))

beforeEach(() => {
  vi.clearAllMocks()
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
  sr.getGradingRecords.mockResolvedValue(pageOf([record()]))
  sr.getGradingStatus.mockResolvedValue(status())
  sr.runGrading.mockResolvedValue({ jobId: 'j' })
  sr.stopGrading.mockResolvedValue(undefined)
  sr.updateGradingRating.mockResolvedValue(rating(0))
  sr.setGradingSkipped.mockResolvedValue(undefined)
  sr.updateExtractionVariable.mockResolvedValue(variables[0])
  loadDetail.mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); toast.remove() })

describe('the table', () => {
  it('shows each domain as a word and a symbol, with the certainty and why', async () => {
    setup()
    const table = await screen.findByRole('table')
    expect(within(table).getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Outcome', 'Studies', ...LABELS, 'Certainty'])
    expect(within(table).getByText('Serious')).toBeTruthy()
    expect(within(table).getAllByText('Not serious')).toHaveLength(4)
    expect(within(table).getByText(/Started High \(randomised evidence\)\. −1 Imprecision \(serious\)\. Result: Moderate\./)).toBeTruthy()
  })

  it('shows the three upgrade factors for non-randomised evidence', async () => {
    const ups: GradingRating[] = ['Large effect', 'Dose-response gradient', 'Opposing plausible confounding'].map((l, i) =>
      rating(i, { id: `u${i}`, kind: 'Upgrade', key: `U${i}`, label: l, rating: i === 0 ? 'Present' : 'Absent' }))
    sr.getGradingRecords.mockResolvedValue(pageOf([record({ starting: 'Low', upgradeRatings: ups })], summary({ tool: 'RobinsI', observational: true })))
    setup(detail('RobinsI'))
    const table = await screen.findByRole('table')
    expect(within(table).getAllByRole('columnheader').map(h => h.textContent)).toEqual(
      ['Outcome', 'Studies', ...LABELS, 'Large effect', 'Dose-response gradient', 'Opposing plausible confounding', 'Certainty'])
    expect(within(table).getByText('Present')).toBeTruthy()
  })

  it('says why an outcome nobody reported cannot be graded, and offers the way out', async () => {
    sr.getGradingRecords.mockResolvedValue(pageOf([record(), record({ outcomeVariableId: 'o2', outcomeName: 'Mortality', noEvidence: true, overall: 'Pending', studyCount: 0 })],
      summary({ noEvidence: 1, pending: 1 })))
    setup()
    expect(await screen.findByText(/No included study reported a value for this outcome/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Go to data extraction' }))
    expect(onGoToStep).toHaveBeenCalledWith('extraction')
  })

  it('flags an outcome graded before its inputs changed, and makes grading it again the one purple action', async () => {
    sr.getGradingRecords.mockResolvedValue(pageOf([record({ stale: true })], summary({ stale: 1, readyToRun: 2 })))
    setup()
    await screen.findByRole('table')
    expect(screen.getAllByText(/A study value or risk-of-bias rating changed after this was graded/).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Grade 2 outcomes' }).className).not.toContain('bg-purple-accent')
  })

  it('H5: marks an outcome the protocol does not name, in the table and the panel', async () => {
    sr.getGradingRecords.mockResolvedValue(pageOf([record({ inProtocol: false })]))
    setup()
    await screen.findByRole('table')
    expect(screen.getByText('Not in the protocol')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Exacerbations' }))
    const panel = await screen.findByRole('dialog', { name: /Ratings for Exacerbations/ })
    expect(within(panel).getByText(/The protocol's outcomes do not name it/)).toBeTruthy()
  })

  it('H3: says why an outcome needs grading again when the server gives a reason', async () => {
    const reason = 'Inconsistency and imprecision were rated before the model was told how to judge an outcome with no pooled estimate. Grade it again to bring it up to date.'
    sr.getGradingRecords.mockResolvedValue(pageOf([record({ stale: true, staleReason: reason })], summary({ stale: 1, readyToRun: 2 })))
    setup()
    await screen.findByRole('table')
    expect(screen.getAllByText(reason).length).toBeGreaterThan(0)
    expect(screen.queryByText(/A study value or risk-of-bias rating changed/)).toBeNull()
  })
})

describe('grading the outcomes', () => {
  it('offers one primary action with the cost, and starts a run', async () => {
    sr.getGradingRecords.mockResolvedValue(pageOf([record()], summary({ readyToRun: 2 })))
    setup()
    const run = await screen.findByRole('button', { name: 'Grade 2 outcomes' })
    expect(screen.getByText('2 outcomes to grade. 8 credits per run.')).toBeTruthy()
    expect(purple()).toHaveLength(1)
    fireEvent.click(run)
    await waitFor(() => expect(sr.runGrading).toHaveBeenCalledWith('r1'))
  })

  it('cannot be started when there is nothing left to grade', async () => {
    setup()
    const button = await screen.findByRole('button', { name: 'Nothing to grade' })
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Every outcome with evidence has been graded.')).toBeTruthy()
  })

  it('shows progress with a stop', async () => {
    sr.getGradingStatus.mockResolvedValue(status({ isRunning: true, done: 1, total: 3 }))
    sr.getGradingRecords.mockResolvedValue(pageOf([record()], summary({ readyToRun: 2 })))
    setup()
    expect(await screen.findByText('Grading outcome 2 of 3')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Stop after the current outcomes' }))
    await waitFor(() => expect(sr.stopGrading).toHaveBeenCalledWith('r1'))
  })

  it('names the outcomes that failed and why, and shows a failed run as an error', async () => {
    sr.getGradingStatus.mockResolvedValue(status({
      error: 'The model could not grade any outcome. Nothing was charged. Try again in a moment.',
      result: { attempted: 3, graded: 2, failed: [{ outcomeId: 'o9', name: 'Mortality', reason: 'The model could not be reached.' }], noEvidence: 0, cancelled: false, ranAt: null },
    }))
    setup()
    expect(await screen.findByText('Graded 2 outcomes of 3. 1 could not be graded.')).toBeTruthy()
    expect(screen.getByText(/Mortality: The model could not be reached\./)).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toMatch(/could not grade any outcome/)
  })
})

describe('choosing the outcomes', () => {
  it('ticks and unticks the same flag as data extraction, with a labelled checkbox', async () => {
    setup()
    fireEvent.click(await screen.findByRole('checkbox', { name: /Sample size/ }))
    await waitFor(() => expect(sr.updateExtractionVariable).toHaveBeenCalledWith('r1', 'v2', { isOutcome: true }))
  })

  it('points to data extraction when there is nothing to choose from', async () => {
    setup(detail('RobTwo', { extractionVariables: [] }))
    fireEvent.click(await screen.findByRole('button', { name: 'Go to data extraction' }))
    expect(onGoToStep).toHaveBeenCalledWith('extraction')
  })
})

describe('checking an outcome', () => {
  it('opens the outcome and sets a rating by choosing it, saying where each rating came from', async () => {
    sr.getGradingRecords.mockResolvedValue(pageOf([record({ ratings: LABELS.map((_, i) => rating(i, i === 1 ? { source: 'Calculated' } : {})) })]))
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Exacerbations' }))
    const panel = await screen.findByRole('dialog', { name: /Ratings for Exacerbations/ })
    expect(within(panel).getByText('Calculated from the study data')).toBeTruthy()
    const group = within(panel).getByRole('group', { name: 'Imprecision' })
    fireEvent.click(within(group).getByRole('radio', { name: /Very serious/ }))
    await waitFor(() => expect(sr.updateGradingRating).toHaveBeenCalledWith('r1', 'r3', { rating: 'VerySerious' }))
  })

  it('H2: offers Unclear for publication bias only, and still shows an Unclear an earlier run gave', async () => {
    const keys = ['RiskOfBias', 'Inconsistency', 'Indirectness', 'Imprecision', 'PublicationBias']
    sr.getGradingRecords.mockResolvedValue(pageOf([record({ ratings: LABELS.map((_, i) => rating(i, { key: keys[i], rating: i === 2 ? 'Unclear' : 'NotSerious' })) })]))
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Exacerbations' }))
    const panel = await screen.findByRole('dialog', { name: /Ratings for Exacerbations/ })
    expect(within(within(panel).getByRole('group', { name: 'Imprecision' })).queryByRole('radio', { name: /Unclear/ })).toBeNull()
    expect(within(within(panel).getByRole('group', { name: 'Publication bias' })).getByRole('radio', { name: /Unclear/ })).toBeTruthy()
    const old = within(within(panel).getByRole('group', { name: 'Indirectness' })).getByRole('radio', { name: /Unclear/ }) as HTMLInputElement
    expect(old.checked).toBe(true)
  })

  it('confirms a rating as read, and puts the original back', async () => {
    sr.getGradingRecords.mockResolvedValue(pageOf([record({ ratings: LABELS.map((_, i) => rating(i, i === 0 ? { isManualOverride: true, source: 'You', rating: 'Serious', aiRating: 'NotSerious' } : {})) })]))
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Exacerbations' }))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByText('Before you changed it: Not serious')).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: 'Put back the original rating' }))
    await waitFor(() => expect(sr.updateGradingRating).toHaveBeenCalledWith('r1', 'r0', { restoreAi: true }))
    fireEvent.click(within(panel).getAllByRole('button', { name: 'Looks right' })[0])
    await waitFor(() => expect(sr.updateGradingRating).toHaveBeenCalledWith('r1', 'r1', { confirm: true }))
  })

  it('asks before replacing ratings the reviewer set, and keeps them if told to', async () => {
    sr.getGradingRecords.mockResolvedValue(pageOf([record({ ratings: LABELS.map((_, i) => rating(i, i === 0 ? { isManualOverride: true, source: 'You' } : {})) })]))
    sr.rerunGradingOutcome.mockResolvedValue(record())
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Exacerbations' }))
    const panel = await screen.findByRole('dialog')
    fireEvent.click(within(panel).getByRole('button', { name: 'Grade this outcome again' }))
    expect(within(panel).getByText(/You set 1 rating for this outcome\. Keep it/)).toBeTruthy()
    expect(sr.rerunGradingOutcome).not.toHaveBeenCalled()
    fireEvent.click(within(panel).getByRole('button', { name: 'Keep my ratings' }))
    await waitFor(() => expect(sr.rerunGradingOutcome).toHaveBeenCalledWith('r1', 'o1', true))
  })

  it('grades an outcome with no set ratings straight away', async () => {
    sr.rerunGradingOutcome.mockResolvedValue(record())
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Exacerbations' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Grade this outcome again' }))
    await waitFor(() => expect(sr.rerunGradingOutcome).toHaveBeenCalledWith('r1', 'o1', true))
  })
})

describe('skipping and the empty state', () => {
  it('skips and un-skips', async () => {
    const { rerender } = setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Skip it' }))
    await waitFor(() => expect(sr.setGradingSkipped).toHaveBeenCalledWith('r1', true))

    rerender(<><GradingStep detail={detail('RobTwo', { evidenceGradingSkipped: true })} onGoToStep={onGoToStep} /><Toaster /></>)
    expect(await screen.findByText('You chose to skip evidence grading')).toBeTruthy()
    expect(screen.queryByText('Outcomes to grade')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Grade the evidence after all' }))
    await waitFor(() => expect(sr.setGradingSkipped).toHaveBeenCalledWith('r1', false))
  })

  it('points to full text screening when nothing is included yet', async () => {
    setup(detail('RobTwo', { fullTextScreeningSummary: null }))
    fireEvent.click(await screen.findByRole('button', { name: 'Go to full text screening' }))
    expect(onGoToStep).toHaveBeenCalledWith('screening-ft')
  })
})

describe('the Summary of findings', () => {
  it('lists each graded outcome with its certainty and why, and a methods sentence', async () => {
    setup()
    fireEvent.click(await screen.findByText('Summary of findings and methods sentence'))
    expect(screen.getByText(/Outcome \| Studies \| Certainty \| Why/)).toBeTruthy()
    expect(screen.getByText(/Exacerbations \| 4 \| Moderate \| Started High/)).toBeTruthy()
    expect(screen.getByText(/rated with the GRADE approach, starting High for randomised evidence/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Download the ratings/ })).toBeTruthy()
  })
})
