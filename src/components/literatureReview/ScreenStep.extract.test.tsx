// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Review } from '../../lib/literatureReview'
import type { Matrix, MatrixStudy } from '../../lib/literatureMatrix'

const counts = { NotScreened: 0, Included: 4, AwaitingFullText: 0, PotentiallyRelevant: 0, NotRelevant: 0, Excluded: 0, UnableToAssess: 0, Suggested: 0 }
const list = {
  items: [], totalCount: 0, page: 1, pageSize: 25, stateCounts: counts, overallCounts: counts,
  screeningStatus: 'Completed', screeningProgressPct: 100, canApprove: true, databases: [], bulkScreening: false, matchingIds: null,
}

const study = (id: string, extractionState: MatrixStudy['extractionState'] = 'NotExtracted'): MatrixStudy => ({
  id, documentId: `d-${id}`, title: `Study ${id}`, authors: ['Smith'], year: 2020, journal: null, doi: null, docType: 'Journal Article',
  sourceDeleted: false, material: 'Abstract', uploadedFileName: null, possibleDuplicateOfId: null, possibleDuplicateReason: null,
  design: null, notes: null, extractionState, provenance: [], addedAt: '2026-01-01T00:00:00Z', extractionError: null, cells: [], themes: [],
})
const matrix = { id: 'm1', name: 'Review: q', researchQuestion: 'q', columns: [], creditsPerStudy: 3, consentAccepted: true, extractionAvailable: true } as unknown as Matrix

// 4 sources in the review, 1 with no identifier, so 3 rows to extract (3 credits each).
const extraction = { matrixId: 'm1', matrixAvailable: true, poolSize: 4, inMatrix: 3, extracted: 0, notLinked: 1, consentAccepted: true, creditsPerStudy: 3, run: null, hiddenStudyIds: [] }

const api = {
  screening: vi.fn(), reasons: vi.fn(), extraction: vi.fn(), sourceCheck: vi.fn(), sources: vi.fn(),
  startExtraction: vi.fn(), removeFromReview: vi.fn(),
  approve: vi.fn(), decide: vi.fn(), exclusions: vi.fn(), bulkDecide: vi.fn(), undoBulk: vi.fn(), acceptSuggestions: vi.fn(),
}
const matrixApi = { get: vi.fn(), studies: vi.fn(), latestRun: vi.fn(), startExtraction: vi.fn(), removeStudy: vi.fn() }
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
vi.mock('../../api/literatureMatrix', () => ({ literatureMatrixApi: matrixApi }))
vi.mock('../../api/research', () => ({ researchApi: {} }))

const { ScreenStep } = await import('./ScreenStep')
const review = { id: 'r1', researchProjectId: 'p1', sourceCount: 4 } as unknown as Review

beforeEach(() => {
  api.screening.mockResolvedValue(list)
  api.reasons.mockResolvedValue([])
  api.sourceCheck.mockResolvedValue({ enabled: false })
  api.sources.mockResolvedValue([])
  api.extraction.mockResolvedValue(extraction)
  api.startExtraction.mockResolvedValue(extraction)
  matrixApi.get.mockResolvedValue(matrix)
  matrixApi.studies.mockResolvedValue({ items: [study('a'), study('b'), study('c')], total: 3, page: 1, pageSize: 50 })
  matrixApi.latestRun.mockResolvedValue(null)
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

const open = () => render(<MemoryRouter initialEntries={['/app/literature-review/r1?step=screen&sub=extract']}><ScreenStep review={review} onChanged={() => {}} onNext={() => {}} /></MemoryRouter>)

describe('the one Extract button', () => {
  it('is the only extraction trigger, names every source it will read, and prices exactly those', async () => {
    open()
    const button = await screen.findByRole('button', { name: 'Extract 3 sources · up to 9 credits' })
    expect(button).toBeTruthy()
    expect(screen.getByText('All 3 not yet extracted')).toBeTruthy()
    // The matrix's own Extract all / Extract N selected / Add sources / Use in literature review are gone from this step.
    expect(screen.queryByRole('button', { name: /extract all/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /extract \d+ selected/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /add sources/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /use in literature review/i })).toBeNull()
    // The sub-step tab named Extract is navigation; the only button that starts a run is the footer's.
    const triggers = screen.getAllByRole('button', { name: /^extract (all|\d|evidence)/i })
    expect(triggers).toHaveLength(1)
    expect(within(screen.getByTestId('step-footer')).getByRole('button', { name: 'Extract 3 sources · up to 9 credits' })).toBe(triggers[0])
  })

  it('has no rows ticked on load, and says why the source counts differ', async () => {
    open()
    await screen.findByRole('button', { name: /^Extract 3 sources/ })
    await screen.findByRole('table')
    const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[]
    expect(boxes.every(b => !b.checked)).toBe(true)
    expect(screen.queryByRole('group', { name: 'Selected studies' })).toBeNull()
    expect(screen.getByText(/1 source has no identifier \(such as a DOI\) to link it to a record, so it cannot be extracted/)).toBeTruthy()
  })

  it('switches to the ticked rows, shows only Remove and Clear selection before extraction, and sends only those rows', async () => {
    open()
    await screen.findByRole('table')
    const rowBoxes = () => (screen.getAllByRole('checkbox') as HTMLInputElement[]).filter(b => /^Select /.test(b.getAttribute('aria-label') ?? '') && !/all studies/i.test(b.getAttribute('aria-label') ?? ''))
    fireEvent.click(rowBoxes()[0])
    fireEvent.click(rowBoxes()[1])

    const button = await screen.findByRole('button', { name: 'Extract 2 selected · up to 6 credits' })
    expect(screen.getByText(/2 selected/, { selector: 'span[role="status"]' })).toBeTruthy()
    const bar = screen.getByRole('group', { name: 'Selected studies' })
    const names = within(bar).getAllByRole('button').map(b => b.textContent)
    expect(names).toEqual(['Take out of review', 'Clear selection'])   // nothing to verify or compare before extraction

    fireEvent.click(button)
    // The count the button named goes with the request, so the server can refuse a run that would read more.
    await waitFor(() => expect(api.startExtraction).toHaveBeenCalledWith('r1', true, false, ['a', 'b'], 2))
    expect(matrixApi.startExtraction).not.toHaveBeenCalled()   // one path: through the review, never the matrix's own button
  })

  it('sends the count on the button with an extract-all run too', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Extract 3 sources · up to 9 credits' }))
    await waitFor(() => expect(api.startExtraction).toHaveBeenCalledWith('r1', true, false, undefined, 3))
  })

  it('takes ticked sources out of the review itself, never just out of the table', async () => {
    // The server's answer after two sources left the review: 2 in it, 1 row to extract, and the two rows hidden.
    const after = { ...extraction, poolSize: 2, inMatrix: 1, hiddenStudyIds: ['a', 'b'] }
    api.removeFromReview.mockImplementation(async () => { api.extraction.mockResolvedValue(after); return after })
    const onChanged = vi.fn()
    render(<MemoryRouter initialEntries={['/app/literature-review/r1?step=screen&sub=extract']}><ScreenStep review={review} onChanged={onChanged} onNext={() => {}} /></MemoryRouter>)
    await screen.findByRole('table')
    const rowBoxes = () => (screen.getAllByRole('checkbox') as HTMLInputElement[]).filter(b => /^Select /.test(b.getAttribute('aria-label') ?? '') && !/all studies/i.test(b.getAttribute('aria-label') ?? ''))
    fireEvent.click(rowBoxes()[0])
    fireEvent.click(rowBoxes()[1])
    fireEvent.click(within(screen.getByRole('group', { name: 'Selected studies' })).getByRole('button', { name: 'Take out of review' }))

    const dialog = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'))
    expect(within(dialog).getByText('Take 2 sources out of this review?')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Take out of review' }))

    await waitFor(() => expect(api.removeFromReview).toHaveBeenCalledWith('r1', ['a', 'b']))
    expect(matrixApi.removeStudy).not.toHaveBeenCalled()   // deleting table rows is what let the next run bring all of them back
    // The button now names and prices the one source left, and the page was told the review changed (its footer count follows).
    expect(await screen.findByRole('button', { name: 'Extract 1 source · up to 3 credits' })).toBeTruthy()
    expect(onChanged).toHaveBeenCalled()
    await waitFor(() => expect(rowBoxes()).toHaveLength(1))
  })

  it('goes back to all with one click', async () => {
    open()
    await screen.findByRole('table')
    fireEvent.click((screen.getAllByRole('checkbox') as HTMLInputElement[]).find(b => /^Select Smith|^Select /.test(b.getAttribute('aria-label') ?? '') && !/all studies/i.test(b.getAttribute('aria-label') ?? ''))!)
    await screen.findByRole('button', { name: 'Extract 1 selected · up to 3 credits' })
    fireEvent.click(screen.getByRole('button', { name: 'Switch back to all' }))
    expect(await screen.findByRole('button', { name: 'Extract 3 sources · up to 9 credits' })).toBeTruthy()
  })
})
