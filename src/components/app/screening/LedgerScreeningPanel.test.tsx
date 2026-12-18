// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import LedgerScreeningPanel from './LedgerScreeningPanel'
import type { ScreeningQueue, ScreeningQueueItem } from '../../../types/screeningLedger'

const api = vi.hoisted(() => ({
  getQueue: vi.fn(),
  getProgress: vi.fn(),
  getRankingStatus: vi.fn(),
  recordDecision: vi.fn(),
}))

vi.mock('../../../api/screeningLedger', () => ({
  screeningLedgerApi: api,
  ledgerErrorMessage: (_err: unknown, fallback: string) => fallback,
}))

const item = (n: number): ScreeningQueueItem => ({
  paperId: `p${n}`,
  title: `Paper ${n}`,
  authors: 'Smith, J.',
  publicationDate: '2024',
  journal: 'J Test',
  source: 'OpenAlex',
  doi: null,
  sourceUrl: null,
  abstract: `Abstract ${n}`,
  hasAbstract: true,
  fullTextAvailable: false,
  state: 'AwaitingTitleAbstract',
  resolution: 'None',
  needsReassessment: false,
  linkedDuplicates: 0,
  studyGroupId: null,
  evidenceRole: 'Direct',
  rankPosition: n,
  rankingRunId: null,
  currentLabel: null,
  otherReviewerCount: 0,
  aiSuggestion: null,
})

const makeQueue = (over: Partial<ScreeningQueue> = {}): ScreeningQueue => ({
  stage: 'TitleAbstract',
  view: 'next',
  items: [item(1), item(2)],
  progress: {
    stage: 'TitleAbstract',
    uniqueRecords: 50,
    screened: 25,
    unscreened: 25,
    unresolved: 2,
    relevantIdentified: 0,
    needsReassessment: 0,
    recentWindow: 25,
    recentRelevant: 0,
    recordsSinceLastRelevant: 25,
    stateCounts: {},
    includedReports: 0,
    includedStudies: 0,
    latestStop: null,
    conflicts: 0,
    awaitingOtherReviewers: 0,
    myDecisions: 25,
    myIncluded: 0,
    myExcluded: 25,
    withoutAbstract: 0,
    requiredReviewers: 1,
    agreement: null,
  },
  ranking: {
    state: 'failed',
    runId: null,
    rankedAt: null,
    relevantLabels: 0,
    irrelevantLabels: 25,
    canTrain: false,
    message: null,
    modelName: null,
    asReviewVersion: null,
    seed: null,
    trainedOnLabels: null,
    serviceAvailable: false,
  },
  criteria: [],
  access: 'owner',
  mode: 'ReviewerLedger',
  requiredReviewers: 1,
  nextCursor: 'p2',
  hasMore: true,
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  api.recordDecision.mockResolvedValue({})
})
afterEach(cleanup)

describe('LedgerScreeningPanel Step 5 UX', () => {
  it('requests 25 items per page, shows keyword ranking banner instead of error, and shows & dismisses 25-consecutive-excludes banner', async () => {
    const q = makeQueue()
    api.getQueue.mockResolvedValue(q)
    api.getProgress.mockResolvedValue(q.progress)
    api.getRankingStatus.mockResolvedValue(q.ranking)

    render(<LedgerScreeningPanel reviewId="r1" stage="TitleAbstract" />)

    expect(await screen.findByText(/^Using keyword ranking/)).toBeTruthy()
    expect(screen.queryByText(/Prioritising unavailable/)).toBeNull()
    expect(api.getQueue).toHaveBeenCalledWith('r1', 'TitleAbstract', 'next', 25, 0, undefined)

    // 25 consecutive excludes banner is shown and dismissible
    expect(screen.getByText(/excluded 25 consecutive records/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(screen.queryByText(/excluded 25 consecutive records/i)).toBeNull())
  })

  it('never reorders already-loaded items on screen after a decision and advances to the next item', async () => {
    const q = makeQueue({ progress: { ...makeQueue().progress, recordsSinceLastRelevant: 0 } })
    api.getQueue.mockResolvedValue(q)
    api.getProgress.mockResolvedValue(q.progress)
    api.getRankingStatus.mockResolvedValue(q.ranking)

    render(<LedgerScreeningPanel reviewId="r1" stage="TitleAbstract" />)
    expect(await screen.findByText('Paper 1')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /^Include\b/i }))
    await waitFor(() => expect(screen.getByText('Paper 2')).toBeTruthy())
    // getQueue was only called once (no re-fetch/reorder of on-screen items)
    expect(api.getQueue).toHaveBeenCalledTimes(1)
  })
})
