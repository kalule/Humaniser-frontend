// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import toast, { Toaster } from 'react-hot-toast'
import type {
  ExtractedValueItem, ExtractionRecord, ExtractionRunStatus, ExtractionSummary, ExtractionVariable, PaginatedExtraction, SystematicReviewDetail,
} from '../../../types/systematicReview'
import { makeCriterion, makeDetail } from '../testFixtures'

const sr = vi.hoisted(() => ({
  getExtractionRecords: vi.fn(), getExtractionRunStatus: vi.fn(), runExtraction: vi.fn(), stopExtraction: vi.fn(),
  addExtractionVariables: vi.fn(), updateExtractionVariable: vi.fn(), reorderExtractionVariables: vi.fn(), getExtractionVariableImpact: vi.fn(),
  deleteExtractionVariable: vi.fn(), clearExtractionVariables: vi.fn(), suggestExtractionVariables: vi.fn(),
  updateExtractedValue: vi.fn(), rerunExtractionForPaper: vi.fn(), setExtractionSkipped: vi.fn(), getPaperFullText: vi.fn(),
  recoverAbstracts: vi.fn(), uploadPdf: vi.fn(), useAbstractFallback: vi.fn(), useAbstractFallbackForAll: vi.fn(), exportExtractionCsv: vi.fn(),
}))
vi.mock('../../../api/systematicReview', () => ({ systematicReviewApi: sr }))
vi.mock('../../../hooks/useCreditGate', () => ({ useCreditGate: () => () => true }))

import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { ExtractionStep } from './ExtractionStep'

const variable = (over: Partial<ExtractionVariable> = {}): ExtractionVariable => ({
  id: 'x1', name: 'Sample size', isAiSuggested: true, isOutcome: false, sortOrder: 0, createdAt: '2026-11-30T00:00:00Z', description: null, ...over,
})
const cell = (over: Partial<ExtractedValueItem> = {}): ExtractedValueItem => ({
  id: 'c1', variableId: 'x1', value: '120', sourceExcerpt: 'We randomised 120 adults.', sourceType: 'Abstract', isManualOverride: false,
  attempted: true, quoteVerified: true, notReported: false, checkedAt: null, aiValue: null, ...over,
})
const record = (over: Partial<ExtractionRecord> = {}): ExtractionRecord => ({
  paperId: 'p1', title: 'Tablets and engagement', authors: 'Okello, J.', publicationDate: '2020', journal: 'Computers & Education', doi: '10.1/a',
  source: 'PubMed', typeBadge: 'Online source', citations: 3, abstract: 'We randomised 120 adults to tablets or none.', fullTextStatus: 'PdfUnavailable',
  useAbstractFallback: true, values: [cell()], ...over,
})
const summary = (over: Partial<ExtractionSummary> = {}): ExtractionSummary => ({
  total: 2, extracted: 2, needsPdf: 0, abstractOnly: 2, noUsableText: 0, readyToRun: 0, toCheck: 0, checked: 0, valuesTotal: 2, edited: 0,
  fromFullText: 0, fromAbstract: 2, aiModel: 'model-x', ...over,
})
const pageOf = (records: ExtractionRecord[], s: ExtractionSummary = summary()): PaginatedExtraction => ({ items: records, total: records.length, page: 1, pageSize: 20, summary: s })
const status = (over: Partial<ExtractionRunStatus> = {}): ExtractionRunStatus => ({ isRunning: false, done: 0, total: 0, skipped: 0, result: null, error: null, ...over })

const loadDetail = vi.fn()
const onGoToStep = vi.fn()
const detail = (over: Partial<SystematicReviewDetail> = {}) => makeDetail({
  criteria: [makeCriterion()], extractionVariables: [variable()],
  fullTextScreeningSummary: { total: 2, included: 2, excluded: 0, needsManualReview: 0, pending: 0 } as never, ...over,
})

function setup(d: SystematicReviewDetail = detail()) {
  useSystematicReviewStore.setState({ details: { [d.id]: d }, loadDetail })
  return render(<><ExtractionStep detail={d} onGoToStep={onGoToStep} /><Toaster /></>)
}
const purple = () => screen.getAllByRole('button').filter(b => b.className.split(/\s+/).includes('bg-purple-accent'))

beforeEach(() => {
  vi.clearAllMocks()
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
  sr.getExtractionRecords.mockResolvedValue(pageOf([record(), record({ paperId: 'p2', title: 'Second study', values: [cell({ id: 'c2' })] })]))
  sr.getExtractionRunStatus.mockResolvedValue(status())
  sr.runExtraction.mockResolvedValue({ jobId: 'j' })
  sr.stopExtraction.mockResolvedValue(undefined)
  sr.suggestExtractionVariables.mockResolvedValue([])
  sr.getExtractionVariableImpact.mockResolvedValue({ values: 2, edited: 1, gradeAssessments: 0, effectData: 0 })
  sr.deleteExtractionVariable.mockResolvedValue(undefined)
  sr.updateExtractedValue.mockResolvedValue(cell())
  sr.setExtractionSkipped.mockResolvedValue(undefined)
  sr.getPaperFullText.mockResolvedValue({ fullTextContent: null })
  loadDetail.mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); toast.remove() })

describe('the table', () => {
  it('shows one row per study with the values first, and marks values that need a look', async () => {
    sr.getExtractionRecords.mockResolvedValue(pageOf([
      record({ values: [cell({ quoteVerified: false })] }),
      record({ paperId: 'p2', title: 'Second study', values: [cell({ id: 'c2', isManualOverride: true, value: '118', aiValue: '120' })] }),
    ], summary({ toCheck: 1, valuesTotal: 2, checked: 1, edited: 1 })))
    setup()
    const table = await screen.findByRole('table')
    expect(within(table).getByText('Tablets and engagement')).toBeTruthy()
    expect(within(table).getByText('Check')).toBeTruthy()
    expect(within(table).getByText('Edited')).toBeTruthy()
    expect(await screen.findByText(/1 value has a quote that was not found in the text/)).toBeTruthy()
    expect(screen.getByText('1 of 2 values checked by you · 1 with a quote not found in the text')).toBeTruthy()
  })

  it('tells a value never read from one the model found nothing for', async () => {
    sr.getExtractionRecords.mockResolvedValue(pageOf([
      record({ values: [cell({ attempted: false, value: null })] }),
      record({ paperId: 'p2', title: 'Second study', values: [cell({ id: 'c2', value: null, notReported: true })] }),
    ]))
    setup()
    const table = await screen.findByRole('table')
    expect(within(table).getByText('Not read yet')).toBeTruthy()
    expect(within(table).getByText('Not reported')).toBeTruthy()
  })
})

describe('checking a study', () => {
  it('opens the study with its text and confirms a value as read', async () => {
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Tablets and engagement' }))
    const panel = await screen.findByRole('dialog', { name: /Extracted values for Tablets and engagement/ })
    expect(within(panel).getByText(/We randomised 120 adults to tablets or none/)).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: 'Looks right' }))
    await waitFor(() => expect(sr.updateExtractedValue).toHaveBeenCalledWith('r1', 'c1', { confirm: true }))
  })

  it('edits a value, and puts back the model\'s answer', async () => {
    sr.getExtractionRecords.mockResolvedValue(pageOf([record({ values: [cell({ isManualOverride: true, value: '118', aiValue: '120' })] })]))
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Tablets and engagement' }))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByText('The model read: 120')).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: "Put back the model's answer" }))
    await waitFor(() => expect(sr.updateExtractedValue).toHaveBeenCalledWith('r1', 'c1', { restoreAi: true }))

    fireEvent.click(within(panel).getByRole('button', { name: 'Edit' }))
    fireEvent.change(within(panel).getByLabelText('Value for Sample size'), { target: { value: '121' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(sr.updateExtractedValue).toHaveBeenCalledWith('r1', 'c1', '121'))
  })

  it('asks before replacing edits when a study is read again, and keeps them if told to', async () => {
    sr.getExtractionRecords.mockResolvedValue(pageOf([record({ values: [cell({ isManualOverride: true, value: '118', aiValue: '120' })] })]))
    sr.rerunExtractionForPaper.mockResolvedValue(record())
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Tablets and engagement' }))
    const panel = await screen.findByRole('dialog')
    fireEvent.click(within(panel).getByRole('button', { name: 'Read this study again' }))
    expect(within(panel).getByText(/You edited 1 value for this study\. Keep it/)).toBeTruthy()
    expect(sr.rerunExtractionForPaper).not.toHaveBeenCalled()
    fireEvent.click(within(panel).getByRole('button', { name: 'Keep my edits' }))
    await waitFor(() => expect(sr.rerunExtractionForPaper).toHaveBeenCalledWith('r1', 'p1', true))
  })

  it('reads a study with no edits straight away', async () => {
    sr.rerunExtractionForPaper.mockResolvedValue(record())
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Tablets and engagement' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Read this study again' }))
    await waitFor(() => expect(sr.rerunExtractionForPaper).toHaveBeenCalledWith('r1', 'p1', true))
  })
})

describe('reading the studies', () => {
  it('offers one primary action with the cost, and starts a run', async () => {
    sr.getExtractionRecords.mockResolvedValue(pageOf([record()], summary({ readyToRun: 3 })))
    setup()
    const run = await screen.findByRole('button', { name: 'Read 3 studies' })
    expect(screen.getByText('3 studies to read. 8 credits per run.')).toBeTruthy()
    expect(purple()).toHaveLength(1)
    fireEvent.click(run)
    await waitFor(() => expect(sr.runExtraction).toHaveBeenCalledWith('r1'))
  })

  it('shows progress with a stop, and a run in flight survives a reload', async () => {
    sr.getExtractionRunStatus.mockResolvedValue(status({ isRunning: true, done: 2, total: 5 }))
    sr.getExtractionRecords.mockResolvedValue(pageOf([record()], summary({ readyToRun: 3 })))
    setup()
    expect(await screen.findByText('Reading study 3 of 5')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Stop after the current studies' }))
    await waitFor(() => expect(sr.stopExtraction).toHaveBeenCalledWith('r1'))
    expect(screen.queryByRole('button', { name: /^Read \d+ stud/ })).toBeNull()
  })

  it('names the studies that failed and why', async () => {
    sr.getExtractionRunStatus.mockResolvedValue(status({ result: {
      attempted: 3, extracted: 2, failed: [{ paperId: 'p9', title: 'Third study', reason: 'The model could not be reached.' }], noText: 0, cancelled: false, ranAt: null, truncated: 1,
    } }))
    setup()
    expect(await screen.findByText('Read 2 studies of 3. 1 could not be read.')).toBeTruthy()
    expect(screen.getByText(/Third study: The model could not be reached\./)).toBeTruthy()
    expect(screen.getByText(/1 study is longer than the model reads/)).toBeTruthy()
  })

  it('shows a failed run as an error, not as an idle step', async () => {
    sr.getExtractionRunStatus.mockResolvedValue(status({ error: 'The model could not read any study. Nothing was charged. Try again in a moment.' }))
    setup()
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not read any study/)
  })

  it('makes the check the one purple action while values need a look', async () => {
    sr.getExtractionRecords.mockResolvedValue(pageOf([record({ values: [cell({ quoteVerified: false })] })], summary({ readyToRun: 2, toCheck: 1 })))
    setup()
    await screen.findByRole('table')
    expect(screen.getByRole('button', { name: 'Read 2 studies' }).className).not.toContain('bg-purple-accent')
  })
})

describe('what to extract', () => {
  it('names what removing a variable deletes before doing it', async () => {
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Sample size' }))
    expect(await screen.findByText(/This also deletes 2 extracted values \(1 you edited\)/)).toBeTruthy()
    expect(sr.deleteExtractionVariable).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Remove variable' }))
    await waitFor(() => expect(sr.deleteExtractionVariable).toHaveBeenCalledWith('r1', 'x1'))
  })

  it('adds a variable with a description in one call, and shows the server\'s reason for a duplicate', async () => {
    sr.addExtractionVariables.mockRejectedValueOnce({ response: { data: { error: { message: 'A variable called "Dose" already exists.' } } } })
    setup()
    fireEvent.change(await screen.findByLabelText('Variable'), { target: { value: 'Dose' } })
    fireEvent.change(screen.getByLabelText('Description (optional)', { selector: 'input[placeholder^="e.g. number"]' }), { target: { value: 'mg per day' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add variable' }))
    await waitFor(() => expect(sr.addExtractionVariables).toHaveBeenCalledWith('r1', [{ name: 'Dose', description: 'mg per day' }]))
    expect((await screen.findByRole('alert')).textContent).toMatch(/already exists/)
  })

  it('marks an outcome with a labelled checkbox', async () => {
    sr.updateExtractionVariable.mockResolvedValue(variable({ isOutcome: true }))
    setup()
    fireEvent.click(await screen.findByRole('checkbox', { name: /Outcome/ }))
    await waitFor(() => expect(sr.updateExtractionVariable).toHaveBeenCalledWith('r1', 'x1', { isOutcome: true }))
  })

  it('offers suggestions on a new review and adds them together', async () => {
    sr.suggestExtractionVariables.mockResolvedValue([{ name: 'Follow-up', isOutcome: false }, { name: 'Primary outcome', isOutcome: true }])
    sr.addExtractionVariables.mockResolvedValue([])
    setup(detail({ extractionVariables: [] }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add all 2' }))
    await waitFor(() => expect(sr.addExtractionVariables).toHaveBeenCalledWith('r1', [
      { name: 'Follow-up', isAiSuggested: true, isOutcome: false }, { name: 'Primary outcome', isAiSuggested: true, isOutcome: true },
    ]))
  })
})

describe('skipping and the empty state', () => {
  it('skips and un-skips', async () => {
    const { rerender } = setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Skip it' }))
    await waitFor(() => expect(sr.setExtractionSkipped).toHaveBeenCalledWith('r1', true))

    const skipped = detail({ extractionSkipped: true })
    rerender(<><ExtractionStep detail={skipped} onGoToStep={onGoToStep} /><Toaster /></>)
    expect(await screen.findByText('You chose to skip data extraction')).toBeTruthy()
    expect(screen.queryByText('What to extract')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Do data extraction after all' }))
    await waitFor(() => expect(sr.setExtractionSkipped).toHaveBeenCalledWith('r1', false))
  })

  it('points to full text screening when nothing is included yet', async () => {
    setup(detail({ fullTextScreeningSummary: null }))
    fireEvent.click(await screen.findByRole('button', { name: 'Go to full text screening' }))
    expect(onGoToStep).toHaveBeenCalledWith('screening-ft')
  })
})

describe('studies without text', () => {
  it('lists them with the way to fix each, and reads the abstract only for all', async () => {
    sr.getExtractionRecords.mockImplementation(async (_id: string, params?: { filter?: string }) =>
      params?.filter === 'needsPdf'
        ? pageOf([record({ paperId: 'p7', title: 'No text study', useAbstractFallback: false })], summary({ needsPdf: 1 }))
        : pageOf([record()], summary({ needsPdf: 1 })))
    sr.useAbstractFallbackForAll.mockResolvedValue({ affectedCount: 1 })
    setup()
    expect(await screen.findByText('No text study')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Upload the PDF for No text study' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Read the abstract only, for all 1' }))
    await waitFor(() => expect(sr.useAbstractFallbackForAll).toHaveBeenCalledWith('r1'))
  })
})

describe('the methods sentence', () => {
  it('is written from what happened and can be downloaded as CSV', async () => {
    sr.getExtractionRecords.mockResolvedValue(pageOf([record()], summary({ valuesTotal: 10, checked: 4, edited: 1, fromAbstract: 2 })))
    setup()
    fireEvent.click(await screen.findByText('Extraction record for your methods section'))
    expect(screen.getByText(/by an AI model \(model-x\), reading the abstract of 2 studies\. The reviewer confirmed or corrected 4 of 10 values; 1 \(10%\) were changed by hand\./)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Download the values/ })).toBeTruthy()
  })
})
