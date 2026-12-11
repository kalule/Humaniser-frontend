// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import type { Review } from '../../lib/literatureReview'
import type { Matrix, MatrixStudy } from '../../lib/literatureMatrix'
import { useAuthStore } from '../../store/authStore'

const study = (id: string, material: MatrixStudy['material'] = 'Abstract', extractionState: MatrixStudy['extractionState'] = 'NotExtracted'): MatrixStudy => ({
  id, documentId: `d-${id}`, title: `Study ${id}`, authors: ['Smith'], year: 2020, journal: null, doi: `10.1/${id}`, docType: 'Journal Article', sourceDeleted: false, material,
  uploadedFileName: null, possibleDuplicateOfId: null, possibleDuplicateReason: null, design: null, notes: null, extractionState,
  provenance: [], addedAt: '', extractionError: null, cells: [], themes: [],
})
const matrix = { id: 'm1', name: 'Review: q', researchQuestion: 'q', columns: [], creditsPerStudy: 3, consentAccepted: true, extractionAvailable: true } as unknown as Matrix
const base = { matrixId: 'm1', matrixAvailable: true, poolSize: 3, inMatrix: 3, extracted: 0, notLinked: 0, consentAccepted: true, creditsPerStudy: 3, run: null, hiddenStudyIds: [], maxStudiesPerRun: 500, studiesLeftToday: 300 }

const api = { screening: vi.fn(), reasons: vi.fn(), extraction: vi.fn(), sourceCheck: vi.fn(), sources: vi.fn(), startExtraction: vi.fn() }
const matrixApi = { get: vi.fn(), studies: vi.fn(), latestRun: vi.fn(), findFullText: vi.fn(), attachFullText: vi.fn(), cancelExtraction: vi.fn(), revokeConsent: vi.fn() }
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
vi.mock('../../api/literatureMatrix', () => ({ literatureMatrixApi: matrixApi }))
vi.mock('../../api/research', () => ({ researchApi: {} }))
const { ScreenStep } = await import('./ScreenStep')

const Where = () => { const l = useLocation(); return <output data-testid="where">{l.search}</output> }
const open = () => {
  const review = { id: 'r1', researchProjectId: 'p1', sourceCount: 3, revision: 1 } as unknown as Review
  return render(<MemoryRouter initialEntries={['/app/literature-review/r1?step=screen&sub=extract']}><ScreenStep review={review} onChanged={() => {}} onNext={() => {}} /><Where /></MemoryRouter>)
}
const footer = () => screen.getByTestId('step-footer')
// The footer exists once the step has loaded its status.
const footerEl = async () => within(await screen.findByTestId('step-footer'))
const user = (extra: Record<string, unknown> = {}) => ({ plan: 'Free', creditsLimit: 1000, creditsUsed: 100, bonusCredits: 0, ...extra }) as never

beforeEach(() => {
  api.screening.mockResolvedValue({ items: [], totalCount: 0, page: 1, pageSize: 25, stateCounts: {}, overallCounts: {}, screeningStatus: 'Completed', screeningProgressPct: 100, canApprove: true, databases: [], bulkScreening: false, matchingIds: null, partialInReview: 0 })
  api.reasons.mockResolvedValue([]); api.sourceCheck.mockResolvedValue({ enabled: false }); api.sources.mockResolvedValue([])
  api.extraction.mockResolvedValue(base)
  api.startExtraction.mockResolvedValue(base)
  matrixApi.get.mockResolvedValue(matrix)
  matrixApi.studies.mockResolvedValue({ items: [study('a'), study('b'), study('c')], total: 3, page: 1, pageSize: 50 })
  matrixApi.latestRun.mockResolvedValue(null)
  matrixApi.cancelExtraction.mockResolvedValue(null)
  matrixApi.revokeConsent.mockResolvedValue(undefined)
  useAuthStore.setState({ user: user() })
})
afterEach(() => { cleanup(); vi.clearAllMocks(); useAuthStore.setState({ user: null }) })

describe('counts and what the sources are made of', () => {
  it('says why "in the review" and "can be extracted" differ, and offers a way to look', async () => {
    api.extraction.mockResolvedValue({ ...base, poolSize: 62, inMatrix: 61, notLinked: 1 })
    open()
    expect(await screen.findByText('62 in the review · 61 can be extracted · 0 extracted')).toBeTruthy()
    expect(screen.getByText(/1 source has no identifier \(such as a DOI\) to link it to a record, so it cannot be extracted\./)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Review the sources' }))
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('?step=screen&state=Included%2CAwaitingFullText'))   // back on Screen, on the papers in the review
  })

  it('shows how many sources are abstract only and how many have full text', async () => {
    matrixApi.studies.mockResolvedValue({ items: [study('a'), study('b'), study('c', 'FullText')], total: 3, page: 1, pageSize: 50 })
    open()
    expect(await screen.findByText('2 abstract only · 1 full text')).toBeTruthy()
  })
})

describe('what it costs', () => {
  it('explains the credit figure, with what is left, and says an Unlimited plan covers words, not credits', async () => {
    useAuthStore.setState({ user: user({ plan: 'Unlimited', creditsLimit: 1000, creditsUsed: 100 }) })
    open()
    expect(await screen.findByText('3 credits per source. This run: up to 9 credits. You have 900 credits left this month. Your Professional plan covers words, not credits.')).toBeTruthy()
  })

  it('warns, without blocking, when the run could cost more than is left', async () => {
    useAuthStore.setState({ user: user({ creditsLimit: 100, creditsUsed: 95 }) })
    open()
    expect(await screen.findByText(/That is more than you have left\. The run stops when credits run out/)).toBeTruthy()
    const button = within(footer()).getByRole('button', { name: 'Extract 3 sources · up to 9 credits' }) as HTMLButtonElement
    expect(button.disabled).toBe(false)   // a warning, not a block
  })
})

describe('one run\'s limits', () => {
  it('says what runs now and what waits, and sends only the sources that will run', async () => {
    api.extraction.mockResolvedValue({ ...base, studiesLeftToday: 2 })
    open()
    const button = await (await footerEl()).findByRole('button', { name: 'Extract 2 of 3 sources now · up to 6 credits' })
    expect(screen.getByText('Extracting 2 now, 1 in the next batch. Your daily limit leaves room for 2 more sources today.')).toBeTruthy()
    fireEvent.click(button)
    await waitFor(() => expect(api.startExtraction).toHaveBeenCalledWith('r1', true, false, ['a', 'b'], 2))
  })

  it('cannot start once today\'s allowance is used up, and says why', async () => {
    api.extraction.mockResolvedValue({ ...base, studiesLeftToday: 0 })
    open()
    const button = await (await footerEl()).findByRole('button', { name: /^Extract/ }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(within(footer()).getByText(/used today's allowance of sources/)).toBeTruthy()
  })

  it('says nothing when everything fits', async () => {
    open()
    await (await footerEl()).findByRole('button', { name: 'Extract 3 sources · up to 9 credits' })
    expect(screen.queryByText(/in the next batch/)).toBeNull()
  })
})

describe('the relevance gate', () => {
  it('asks whether to review partial matches first, links to them, and never blocks extraction', async () => {
    api.screening.mockResolvedValue({ ...(await api.screening()), partialInReview: 7 })
    open()
    expect(await screen.findByText(/7 included papers were only partial matches\. Review them first\?/)).toBeTruthy()
    expect((within(footer()).getByRole('button', { name: /^Extract 3 sources/ }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Review them' }))
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('?step=screen&state=Included%2CAwaitingFullText&strength=Partial'))
  })

  it('is absent when no included paper was a partial match', async () => {
    open()
    await (await footerEl()).findByRole('button', { name: /^Extract/ })
    expect(screen.queryByText(/partial match/)).toBeNull()
  })
})

describe('agreement to send text to an AI service', () => {
  it('is asked once, and can be withdrawn, after which it is asked again', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw agreement' }))
    api.extraction.mockResolvedValue({ ...base, consentAccepted: false })
    await waitFor(() => expect(matrixApi.revokeConsent).toHaveBeenCalledWith('m1'))
    expect(await screen.findByText(/Your agreement is withdrawn/)).toBeTruthy()
    expect(await screen.findByLabelText(/I agree that the text of these sources is sent to an AI service/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Withdraw agreement' })).toBeNull()
  })

  it('shows no checkbox at all once it was given', async () => {
    open()
    await screen.findByRole('button', { name: 'Withdraw agreement' })
    expect(screen.queryByLabelText(/I agree that the text of these sources/)).toBeNull()
  })
})

describe('a run in progress', () => {
  const running = { ...base, run: { id: 'run1', status: 'Running', studiesTotal: 61, studiesDone: 12, studiesSkipped: 0, studiesFailed: 0, message: null, creditsPerStudy: 3 } }

  it('is shown on arrival (so leaving the page does not lose it), with progress and a Stop button', async () => {
    api.extraction.mockResolvedValue(running)
    open()
    expect(await screen.findByText(/Extracting… 12 of 61 done\./)).toBeTruthy()
    const bar = screen.getByRole('progressbar', { name: 'Extraction progress' }) as HTMLProgressElement
    expect([bar.value, bar.max]).toEqual([12, 61])
    expect(screen.getByText(/You can leave this page: the run continues/)).toBeTruthy()
    const primary = within(footer()).getByRole('button', { name: 'Extracting…' }) as HTMLButtonElement
    expect(primary.disabled).toBe(true)
    expect(within(footer()).getByText('An extraction is running.')).toBeTruthy()
  })

  it('stops on Stop, says what was kept, and leaves the run closed', async () => {
    api.extraction.mockResolvedValue(running)
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }))
    api.extraction.mockResolvedValue({ ...base, extracted: 12, run: { ...running.run, status: 'Cancelled' } })
    await waitFor(() => expect(matrixApi.cancelExtraction).toHaveBeenCalledWith('m1'))
    expect(await screen.findByText('Stopped. Sources already read are kept; the rest were not read and not charged.')).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull())
    expect(screen.getByText(/Last run: cancelled, 12 done/)).toBeTruthy()
  })
})

describe('reading sources again for new evidence fields', () => {
  const stale = { ...base, extracted: 3, rereadStudyIds: ['a', 'b'] }

  it('offers the re-read with its cost, and sends exactly those rows, without Force', async () => {
    api.extraction.mockResolvedValue(stale)
    open()
    expect(await screen.findByText(/2 sources already extracted were read before new evidence fields existed/)).toBeTruthy()
    expect(screen.getByText(/keeps what you edited yourself/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Read 2 sources again · up to 6 credits' }))
    await waitFor(() => expect(api.startExtraction).toHaveBeenCalledWith('r1', true, false, ['a', 'b']))
  })

  it('says nothing when no source predates a field', async () => {
    api.extraction.mockResolvedValue({ ...base, extracted: 3, rereadStudyIds: [] })
    open()
    await screen.findByTestId('step-footer')
    expect(screen.queryByRole('region', { name: 'Read sources again' })).toBeNull()
  })

  it('needs the AI-service agreement first, like any extraction', async () => {
    api.extraction.mockResolvedValue({ ...stale, consentAccepted: false })
    open()
    const button = await screen.findByRole('button', { name: 'Read 2 sources again · up to 6 credits' })
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Agree to the AI-service notice above first.')).toBeTruthy()
  })
})
