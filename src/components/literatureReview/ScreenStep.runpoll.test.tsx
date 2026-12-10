// @vitest-environment jsdom
// G1/G2/G3 (review 398a5e8f): the strong-suggestion count comes from the server; while an extraction runs only the run is polled and the
// parent is told once, when it ends; the finished run says what it charged and the balance is reloaded; the estimate skips free sources.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Review } from '../../lib/literatureReview'
import type { Matrix, MatrixStudy } from '../../lib/literatureMatrix'

const counts = { NotScreened: 0, Included: 4, AwaitingFullText: 0, PotentiallyRelevant: 0, NotRelevant: 0, Excluded: 0, UnableToAssess: 0, Suggested: 0 }
const list = {
  items: [], totalCount: 0, page: 1, pageSize: 25, stateCounts: counts, overallCounts: counts,
  screeningStatus: 'Completed', screeningProgressPct: 100, canApprove: true, databases: [], bulkScreening: false, matchingIds: null,
}
const study = (id: string, material: MatrixStudy['material'] = 'Abstract'): MatrixStudy => ({
  id, documentId: `d-${id}`, title: `Study ${id}`, authors: ['Smith'], year: 2020, journal: null, doi: null, docType: 'Journal Article',
  sourceDeleted: false, material, uploadedFileName: null, possibleDuplicateOfId: null, possibleDuplicateReason: null,
  design: null, notes: null, extractionState: 'NotExtracted', provenance: [], addedAt: '2026-01-01T00:00:00Z', extractionError: null, cells: [], themes: [],
})
const matrix = { id: 'm1', name: 'Review: q', researchQuestion: 'q', columns: [], creditsPerStudy: 3, consentAccepted: true, extractionAvailable: true } as unknown as Matrix
const extraction = { matrixId: 'm1', matrixAvailable: true, poolSize: 3, inMatrix: 3, extracted: 0, notLinked: 0, consentAccepted: true, creditsPerStudy: 3, run: null, hiddenStudyIds: [] }
const run = (status: string, done: number, creditsCharged?: number) =>
  ({ id: 'run1', status, studiesTotal: 3, studiesDone: done, studiesSkipped: 0, studiesFailed: 0, message: null, creditsPerStudy: 3, creditsCharged })

const api = {
  screening: vi.fn(), reasons: vi.fn(), extraction: vi.fn(), sourceCheck: vi.fn(), sources: vi.fn(), startExtraction: vi.fn(),
  approve: vi.fn(), decide: vi.fn(), exclusions: vi.fn(), bulkDecide: vi.fn(), undoBulk: vi.fn(), acceptSuggestions: vi.fn(),
}
const matrixApi = { get: vi.fn(), studies: vi.fn(), latestRun: vi.fn(), startExtraction: vi.fn() }
const refreshCredits = vi.fn().mockResolvedValue(undefined)
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
vi.mock('../../api/literatureMatrix', () => ({ literatureMatrixApi: matrixApi }))
vi.mock('../../api/research', () => ({ researchApi: {} }))
vi.mock('../../lib/refreshCredits', () => ({ refreshCredits }))

const { ScreenStep } = await import('./ScreenStep')
const review = { id: 'r1', researchProjectId: 'p1', sourceCount: 3 } as unknown as Review

beforeEach(() => {
  api.screening.mockResolvedValue(list)
  api.reasons.mockResolvedValue([])
  api.sourceCheck.mockResolvedValue({ enabled: false })
  api.sources.mockResolvedValue([])
  api.extraction.mockResolvedValue(extraction)
  matrixApi.get.mockResolvedValue(matrix)
  matrixApi.studies.mockResolvedValue({ items: [study('a'), study('b'), study('c')], total: 3, page: 1, pageSize: 50 })
  matrixApi.latestRun.mockResolvedValue(null)
})
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers() })

const open = (onChanged = vi.fn(), url = '/app/literature-review/r1?step=screen&sub=extract') =>
  render(<MemoryRouter initialEntries={[url]}><ScreenStep review={review} onChanged={onChanged} onNext={() => {}} /></MemoryRouter>)
const tick = async (ms = 3000) => { await act(async () => { vi.advanceTimersByTime(ms); await Promise.resolve() }) }

describe('G2: while a run is going only the run is polled', () => {
  it('does not tell the parent on running ticks, tells it once when the run ends, and the table does not poll the run itself', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    api.extraction.mockResolvedValue({ ...extraction, run: run('Running', 0) })
    const onChanged = vi.fn()
    open(onChanged)
    await screen.findByText(/0 of 3|Extracting|running/i, undefined, { timeout: 2000 }).catch(() => undefined)
    await act(async () => { await Promise.resolve() })
    const matrixLoads = matrixApi.get.mock.calls.length
    const rowLoads = matrixApi.studies.mock.calls.length
    const runLoads = matrixApi.latestRun.mock.calls.length

    api.extraction.mockResolvedValue({ ...extraction, run: run('Running', 1) })
    await tick(); await tick()
    expect(onChanged).not.toHaveBeenCalled()
    expect(matrixApi.get.mock.calls.length).toBe(matrixLoads)          // the matrix and its rows are not reloaded every tick
    expect(matrixApi.studies.mock.calls.length).toBe(rowLoads)
    expect(matrixApi.latestRun.mock.calls.length).toBe(runLoads)        // the embedded table leaves polling the run to this panel

    api.extraction.mockResolvedValue({ ...extraction, extracted: 3, run: run('Completed', 3, 9) })
    await tick()
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(refreshCredits).toHaveBeenCalledTimes(1)
    expect(await screen.findByText(/9 credits charged\./)).toBeTruthy()

    await tick(); await tick()
    expect(onChanged).toHaveBeenCalledTimes(1)                             // once, not on every later tick
  })
})

describe('G3: the estimate counts only sources that will be charged', () => {
  it('prices the two sources with text and says the details-only one is skipped free', async () => {
    matrixApi.studies.mockResolvedValue({ items: [study('a'), study('b'), study('c', 'Metadata')], total: 3, page: 1, pageSize: 50 })
    open()
    expect(await screen.findByRole('button', { name: 'Extract 3 sources · up to 6 credits' })).toBeTruthy()
    expect(screen.getByText(/1 source has only bibliographic details: nothing is sent for it, so it is skipped free/)).toBeTruthy()
  })

  it('says nothing was charged when a finished run charged nothing', async () => {
    api.extraction.mockResolvedValue({ ...extraction, run: run('Completed', 0, 0) })
    open()
    expect(await screen.findByText(/Nothing was charged\./)).toBeTruthy()
  })
})

describe('G1: the strong count is the server figure', () => {
  const suggested = (strong: number) => {
    const c = { ...counts, Included: 0, Suggested: 2 }
    return {
      ...list, aiSuggestions: true, strongSuggestions: strong, stateCounts: c, overallCounts: c, totalCount: 2,
      // Only one strong row on this page, but the server counts strong suggestions across the whole review.
      items: [
        { candidateId: 'c1', title: 'Paper 1', authors: 'A', year: '2023', journal: 'J', doi: '', abstract: '', foundVia: ['openalex'], state: 'Suggested', strength: 'Strong',
          reasonCode: null, reasonLabel: null, explanation: 'Why.', studentNote: null, relevanceScore: 90, topicMatchScore: 40, evidenceLevel: 'AbstractOnly', hasFullText: false,
          inPool: false, source: 'openalex', citations: 0, aiVerdict: 'Relevant', aiReason: 'Why.', removedFromReview: false },
        { candidateId: 'c2', title: 'Paper 2', authors: 'A', year: '2023', journal: 'J', doi: '', abstract: '', foundVia: ['openalex'], state: 'Suggested', strength: 'Partial',
          reasonCode: null, reasonLabel: null, explanation: 'Why.', studentNote: null, relevanceScore: 60, topicMatchScore: 40, evidenceLevel: 'AbstractOnly', hasFullText: false,
          inPool: false, source: 'openalex', citations: 0, aiVerdict: 'Relevant', aiReason: 'Why.', removedFromReview: false },
      ],
    }
  }

  it('offers no strong-only include when the server says none is left', async () => {
    api.screening.mockResolvedValue(suggested(0))
    open(vi.fn(), '/app/literature-review/r1?step=screen')
    expect(await screen.findByText(/The AI suggests 2 papers/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /strong suggestion/ })).toBeNull()
  })

  it('shows the server strong count, not a figure capped by what the page holds', async () => {
    api.screening.mockResolvedValue(suggested(1))
    open(vi.fn(), '/app/literature-review/r1?step=screen')
    expect(await screen.findByRole('button', { name: 'Include 1 strong suggestion' })).toBeTruthy()
  })
})
