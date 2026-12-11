// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ConstructCheck as Estimate, ReviewRun } from '../../lib/literatureReview'

const estimate = (over: Partial<Estimate> = {}): Estimate => ({
  available: true, reason: null, studiesToCheck: 7, studiesRecorded: 14, creditsPerStudy: 1, totalCredits: 7, outcome: 'burnout', outcomeSource: 'question', ...over,
})
const run = (over: Partial<ReviewRun> = {}): ReviewRun => ({
  id: 'run1', kind: 'Constructs', status: 'Running', stage: 'Reading constructs', done: 2, total: 7, errorCode: null, errorMessage: null,
  creditsCharged: 0, startedAt: '2026-12-11T00:00:00Z', finishedAt: null, ...over,
})

let current: Estimate = estimate()
let latest: ReviewRun | null = null
const api = {
  constructCheckEstimate: vi.fn(async () => current),
  startConstructCheck: vi.fn(async () => run()),
  latestRun: vi.fn(async () => latest),
}
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
const { ConstructCheck } = await import('./ConstructCheck')

describe('ConstructCheck', () => {
  beforeEach(() => { current = estimate(); latest = null; vi.clearAllMocks() })
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it('shows nothing when every source has a recorded construct', async () => {
    current = estimate({ studiesToCheck: 0, totalCredits: 0 })
    render(<ConstructCheck reviewId="r1" onFinished={() => {}} />)
    await waitFor(() => expect(api.constructCheckEstimate).toHaveBeenCalled())
    await waitFor(() => expect(api.latestRun).toHaveBeenCalledWith('r1', 'Constructs'))
    expect(screen.queryByTestId('construct-check')).toBeNull()
  })

  it('shows the estimate, asks before charging, and starts with the expected count', async () => {
    render(<ConstructCheck reviewId="r1" onFinished={() => {}} />)
    const button = await screen.findByRole('button', { name: /Check constructs for 7 sources – about 7 credits/ })
    expect(screen.getByText(/whether their figures measure burnout/)).toBeTruthy()
    fireEvent.click(button)
    expect(api.startConstructCheck).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Run the check' }))
    await waitFor(() => expect(api.startConstructCheck).toHaveBeenCalledWith('r1', 7))
    expect(await screen.findByText(/Checking constructs: Reading constructs \(2 of 7\)/)).toBeTruthy()
  })

  it('cancel goes back without charging', async () => {
    render(<ConstructCheck reviewId="r1" onFinished={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: /Check constructs for 7 sources/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.startConstructCheck).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Check constructs for 7 sources/ })).toBeTruthy()
  })

  it('a finished run reports the credits used and reloads the issues', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    latest = run()
    const onFinished = vi.fn()
    render(<ConstructCheck reviewId="r1" onFinished={onFinished} />)
    await screen.findByText(/Checking constructs/)
    latest = run({ status: 'Succeeded', stage: 'Constructs recorded for 7 sources.', done: 7, creditsCharged: 7, finishedAt: '2026-12-11T00:01:00Z' })
    current = estimate({ studiesToCheck: 0, totalCredits: 0 })
    await vi.advanceTimersByTimeAsync(3100)
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1))
    expect(await screen.findByText(/Constructs recorded for 7 sources\. 7 credits used\./)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Check constructs for/ })).toBeNull()
  })

  it('a check that cannot run says why and cannot be started', async () => {
    current = estimate({ available: false, reason: 'Extraction is still running.' })
    render(<ConstructCheck reviewId="r1" onFinished={() => {}} />)
    const button = await screen.findByRole('button', { name: /Check constructs for 7 sources/ })
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Extraction is still running.')).toBeTruthy()
  })
})
