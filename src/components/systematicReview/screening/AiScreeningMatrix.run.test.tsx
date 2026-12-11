// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { makeCriterion, makeDetail } from '../testFixtures'

const sr = vi.hoisted(() => ({
  getFetchStatus: vi.fn(), getScreeningRecords: vi.fn(), getScreeningRunStatus: vi.fn(), runAiScreening: vi.fn(), getDetail: vi.fn(),
  getScreeningAgreementSummary: vi.fn(), getScreeningAgreementRunStatus: vi.fn(), runScreeningAgreementCheck: vi.fn(),
}))
vi.mock('../../../api/systematicReview', () => ({ systematicReviewApi: sr }))
vi.mock('../../../hooks/useCreditGate', () => ({ useCreditGate: () => () => true }))

import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { AiScreeningMatrix } from './AiScreeningMatrix'

const detail = makeDetail({
  criteria: [makeCriterion()],
  screeningSummary: { total: 120, pending: 120, included: 0, excluded: 0, needsManualReview: 0, manual: 0 },
})
const runButton = () => screen.getAllByRole('button').find(b => /Run AI screening|Working/.test(b.textContent ?? ''))!
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

beforeEach(() => {
  vi.clearAllMocks()
  useSystematicReviewStore.setState({ details: { [detail.id]: detail } })
  sr.getFetchStatus.mockResolvedValue({ isFetching: false, fetchedQueries: [], sourceCounts: {}, totalFetched: 120, truncatedSources: [] })
  sr.getScreeningRecords.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50, summary: detail.screeningSummary })
  sr.getScreeningAgreementSummary.mockResolvedValue(null)
  sr.getScreeningAgreementRunStatus.mockResolvedValue({ isRunning: false, done: 0, total: 0 })
  // The queued job has not picked the run up yet: the status still says "not running".
  sr.getScreeningRunStatus.mockResolvedValue({ isRunning: false, done: 0, total: 120 })
  sr.runAiScreening.mockResolvedValue({ jobId: '1' })
  sr.getDetail.mockResolvedValue(detail)
})
afterEach(() => cleanup())

describe('C1: AI screening start', () => {
  it('a "not running" status right after the start keeps the button disabled, so a second click cannot start a second paid run', async () => {
    render(<MemoryRouter><AiScreeningMatrix reviewId={detail.id} detail={detail} onSaved={() => {}} mode="AiAssisted" /></MemoryRouter>)
    await waitFor(() => expect((runButton() as HTMLButtonElement).disabled).toBe(false))

    fireEvent.click(runButton())
    await waitFor(() => expect(sr.runAiScreening).toHaveBeenCalledTimes(1))
    await sleep(400) // the first polls after the start answer "not running"
    expect((runButton() as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(runButton())
    await sleep(50)
    expect(sr.runAiScreening).toHaveBeenCalledTimes(1)
  })

  it('shows the progress of this run\'s batch when the server reports it', async () => {
    sr.getScreeningRunStatus.mockResolvedValue({ isRunning: true, done: 40, total: 120, runDone: 5, runTotal: 20 })
    render(<MemoryRouter><AiScreeningMatrix reviewId={detail.id} detail={detail} onSaved={() => {}} mode="ReviewerLedger" /></MemoryRouter>)
    expect(await screen.findByText(/Working… 5\/20/)).toBeTruthy()
  })

  it('C2: says how many records the last run could not screen, instead of leaving them Pending silently', async () => {
    sr.getScreeningRunStatus.mockResolvedValue({ isRunning: false, done: 15, total: 20, lastRunNotScreened: 5 })
    render(<MemoryRouter><AiScreeningMatrix reviewId={detail.id} detail={detail} onSaved={() => {}} mode="AiAssisted" /></MemoryRouter>)
    expect(await screen.findByText(/5 records could not be screened in the last run/)).toBeTruthy()
  })
})
