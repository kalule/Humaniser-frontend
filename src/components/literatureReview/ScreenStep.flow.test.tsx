// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import type { Review, ScreeningList } from '../../lib/literatureReview'
import type { Matrix, MatrixStudy } from '../../lib/literatureMatrix'

const overall = { NotScreened: 0, Included: 62, AwaitingFullText: 0, PotentiallyRelevant: 2, NotRelevant: 329, Excluded: 0, UnableToAssess: 4, Suggested: 0 }
const screeningList = (extra: Partial<ScreeningList> = {}): ScreeningList => ({
  items: [], totalCount: 397, page: 1, pageSize: 25, stateCounts: overall, overallCounts: overall,
  screeningStatus: 'Completed', screeningProgressPct: 100, canApprove: true, databases: [], bulkScreening: false, matchingIds: null, pendingInclusions: 0, ...extra,
})
const study = (id: string): MatrixStudy => ({
  id, documentId: `d-${id}`, title: `Study ${id}`, authors: ['Smith'], year: 2020, journal: null, doi: null, docType: 'Journal Article',
  sourceDeleted: false, material: 'Abstract', uploadedFileName: null, possibleDuplicateOfId: null, possibleDuplicateReason: null,
  design: null, notes: null, extractionState: 'NotExtracted', provenance: [], addedAt: '2026-01-01T00:00:00Z', extractionError: null, cells: [], themes: [],
})
const matrix = { id: 'm1', name: 'Review: q', researchQuestion: 'q', columns: [], creditsPerStudy: 3, consentAccepted: true, extractionAvailable: true } as unknown as Matrix
const extraction = (extracted: number) => ({ matrixId: 'm1', matrixAvailable: true, poolSize: 62, inMatrix: 61, extracted, notLinked: 1, consentAccepted: true, creditsPerStudy: 3, run: null, hiddenStudyIds: [] })

const api = {
  screening: vi.fn(), reasons: vi.fn(), extraction: vi.fn(), sourceCheck: vi.fn(), sources: vi.fn(), startExtraction: vi.fn(), approve: vi.fn(),
  decide: vi.fn(), exclusions: vi.fn(), bulkDecide: vi.fn(), undoBulk: vi.fn(), acceptSuggestions: vi.fn(),
}
const matrixApi = { get: vi.fn(), studies: vi.fn(), latestRun: vi.fn(), startExtraction: vi.fn() }
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
vi.mock('../../api/literatureMatrix', () => ({ literatureMatrixApi: matrixApi }))
vi.mock('../../api/research', () => ({ researchApi: {} }))
const { ScreenStep } = await import('./ScreenStep')

beforeEach(() => {
  api.screening.mockResolvedValue(screeningList())
  api.reasons.mockResolvedValue([])
  api.sourceCheck.mockResolvedValue({ enabled: false })
  api.sources.mockResolvedValue([])
  api.extraction.mockResolvedValue(extraction(0))
  api.approve.mockResolvedValue({ addedToPool: 3, excludedForDateRange: 0, poolSize: 3, status: 'Extracting' })
  matrixApi.get.mockResolvedValue(matrix)
  matrixApi.studies.mockResolvedValue({ items: [study('a'), study('b')], total: 2, page: 1, pageSize: 50 })
  matrixApi.latestRun.mockResolvedValue(null)
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

const Where = () => { const l = useLocation(); return <output data-testid="where">{l.search}</output> }
const open = (url: string, props: { sourceCount?: number; onNext?: () => void; onBack?: () => void } = {}) => {
  const review = { id: 'r1', researchProjectId: 'p1', sourceCount: props.sourceCount ?? 62 } as unknown as Review
  return render(<MemoryRouter initialEntries={[url]}><ScreenStep review={review} onChanged={() => {}} onNext={props.onNext ?? (() => {})} onBack={props.onBack ?? (() => {})} /><Where /></MemoryRouter>)
}
const nav = () => screen.getByRole('navigation', { name: 'Screen and extract sections' })
const footer = () => screen.getByTestId('step-footer')
const where = () => screen.getByTestId('where').textContent
const primaryButtons = () => Array.from(document.querySelectorAll("button")).filter(b => b.className.includes('bg-purple-accent'))

describe('sub-navigation', () => {
  it('has Screen, Extract and Review evidence, opens on Screen, and marks the current one', async () => {
    open('/app/literature-review/r1?step=screen')
    expect(within(nav()).getAllByRole('button')).toHaveLength(3)
    expect(within(nav()).getByRole('button', { name: /Screen/ }).getAttribute('aria-current')).toBe('step')
    expect(within(nav()).getByRole('button', { name: /Extract/ }).getAttribute('aria-current')).toBeNull()
    expect(within(nav()).getByRole('button', { name: /Review evidence/ })).toBeTruthy()
    expect(await screen.findByRole('heading', { name: 'Screen what the search found' })).toBeTruthy()
  })

  it('deep-links each sub-step', async () => {
    open('/app/literature-review/r1?step=screen&sub=extract')
    expect(await screen.findByRole('heading', { name: 'Extract the evidence' })).toBeTruthy()
    cleanup()
    api.extraction.mockResolvedValue(extraction(5))
    open('/app/literature-review/r1?step=screen&sub=evidence')
    expect(await screen.findByRole('heading', { name: 'Review the evidence' })).toBeTruthy()
  })

  it('moves between sub-steps on a click, keeping the step and the screening filters in the URL', async () => {
    open('/app/literature-review/r1?step=screen&state=Included&from=2020')
    await screen.findByRole('heading', { name: 'Screen what the search found' })
    fireEvent.click(within(nav()).getByRole('button', { name: /Extract/ }))
    expect(await screen.findByRole('heading', { name: 'Extract the evidence' })).toBeTruthy()
    expect(where()).toBe('?step=screen&state=Included&from=2020&sub=extract')
    fireEvent.click(within(nav()).getByRole('button', { name: /Screen/ }))
    expect(await screen.findByRole('heading', { name: 'Screen what the search found' })).toBeTruthy()
    expect(where()).toBe('?step=screen&state=Included&from=2020')
  })
})

describe('exactly one primary button per sub-step', () => {
  it.each([
    ['screen', 'Screen what the search found'],
    ['extract', 'Extract the evidence'],
    ['evidence', 'Review the evidence'],
  ])('%s', async (sub, heading) => {
    api.extraction.mockResolvedValue(extraction(sub === 'evidence' ? 5 : 0))
    open(`/app/literature-review/r1?step=screen&sub=${sub}`)
    await screen.findByRole('heading', { name: heading })
    await waitFor(() => expect(within(footer()).getAllByRole('button')).toHaveLength(2))   // Back and the one primary
    expect(primaryButtons()).toHaveLength(1)
    expect(footer().contains(primaryButtons()[0])).toBe(true)
  })
})

describe('Screen footer', () => {
  it('adds the included papers on the first commit, then moves on to Extract', async () => {
    api.screening.mockResolvedValue(screeningList({ pendingInclusions: 3 }))
    open('/app/literature-review/r1?step=screen', { sourceCount: 0 })
    fireEvent.click(await screen.findByRole('button', { name: 'Add 3 papers and continue' }))
    await waitFor(() => expect(api.approve).toHaveBeenCalledWith('r1', false, false))
    await waitFor(() => expect(where()).toContain('sub=extract'))
    // The note about what approval did survives the move.
    expect(await screen.findByText(/3 papers added to the review/)).toBeTruthy()
  })

  it('is a plain continue once the review is up to date: no second commit, and the done state is shown', async () => {
    api.screening.mockResolvedValue(screeningList({ pendingInclusions: 0 }))
    open('/app/literature-review/r1?step=screen', { sourceCount: 62 })
    expect(await screen.findByText('62 papers in the review')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Continue to extract' }))
    await waitFor(() => expect(where()).toContain('sub=extract'))
    expect(api.approve).not.toHaveBeenCalled()
  })

  it('switches to "Update review" when decisions change later', async () => {
    api.screening.mockResolvedValue(screeningList({ pendingInclusions: 2 }))
    open('/app/literature-review/r1?step=screen', { sourceCount: 62 })
    expect(await screen.findByRole('button', { name: 'Update review and continue' })).toBeTruthy()
  })

  it('is disabled with its reason while screening is still running', async () => {
    api.screening.mockResolvedValue(screeningList({ canApprove: false, screeningStatus: 'Running', pendingInclusions: 2 }))
    open('/app/literature-review/r1?step=screen', { sourceCount: 0 })
    const primary = await screen.findByRole('button', { name: 'Add papers and continue' })
    expect((primary as HTMLButtonElement).disabled).toBe(true)
    expect(within(footer()).getByText('Finish screening first.')).toBeTruthy()
  })

  it('Back goes to the previous step of the review', async () => {
    const onBack = vi.fn()
    open('/app/literature-review/r1?step=screen', { onBack })
    await screen.findByRole('heading', { name: 'Screen what the search found' })
    fireEvent.click(within(footer()).getByRole('button', { name: /Back/ }))
    expect(onBack).toHaveBeenCalled()
  })
})

describe('footer summary', () => {
  it('shows in review, extracted and need a decision once both are known, and keeps them across sub-steps', async () => {
    api.extraction.mockResolvedValue(extraction(61))
    open('/app/literature-review/r1?step=screen&sub=extract', { sourceCount: 62 })
    await waitFor(() => expect(within(footer()).getByText('62 in review · 61 extracted')).toBeTruthy())
    fireEvent.click(within(nav()).getByRole('button', { name: /Screen/ }))
    await waitFor(() => expect(within(footer()).getByText('62 in review · 61 extracted · 6 need a decision')).toBeTruthy())
  })
})

describe('Extract and Review evidence footers', () => {
  it('Extract: with nothing left to extract the button moves on to the evidence, and Back returns', async () => {
    api.extraction.mockResolvedValue({ ...extraction(61), inMatrix: 61 })
    open('/app/literature-review/r1?step=screen&sub=extract')
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to review evidence' }))
    await waitFor(() => expect(where()).toContain('sub=evidence'))
    fireEvent.click(within(footer()).getByRole('button', { name: /Back/ }))
    await waitFor(() => expect(where()).toContain('sub=extract'))
  })

  it('Review evidence: no table and a pointer to Extract before anything is extracted; Continue to themes is disabled with its reason', async () => {
    const onNext = vi.fn()
    open('/app/literature-review/r1?step=screen&sub=evidence', { onNext })
    expect(await screen.findByText(/Nothing has been extracted yet/)).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
    const primary = screen.getByRole('button', { name: 'Continue to themes' }) as HTMLButtonElement
    expect(primary.disabled).toBe(true)
    expect(within(footer()).getByText('Extract evidence for at least one source first.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Go to Extract' }))
    await waitFor(() => expect(where()).toContain('sub=extract'))
    expect(onNext).not.toHaveBeenCalled()
  })

  it('Review evidence: shows the table and continues to the themes once something is extracted', async () => {
    const onNext = vi.fn()
    api.extraction.mockResolvedValue(extraction(5))
    open('/app/literature-review/r1?step=screen&sub=evidence', { onNext })
    expect(await screen.findByRole('table')).toBeTruthy()
    const primary = await screen.findByRole('button', { name: 'Continue to themes' }) as HTMLButtonElement
    await waitFor(() => expect(primary.disabled).toBe(false))
    fireEvent.click(primary)
    expect(onNext).toHaveBeenCalledTimes(1)
  })
})
