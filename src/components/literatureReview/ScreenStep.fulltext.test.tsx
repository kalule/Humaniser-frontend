// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Review } from '../../lib/literatureReview'
import type { Matrix, MatrixStudy } from '../../lib/literatureMatrix'

const study = (id: string, material: MatrixStudy['material'], doi: string | null = `10.1/${id}`): MatrixStudy => ({
  id, documentId: `d-${id}`, title: `Study ${id}`, authors: ['Smith'], year: 2020, journal: null, doi, docType: 'Journal Article', sourceDeleted: false, material,
  uploadedFileName: null, possibleDuplicateOfId: null, possibleDuplicateReason: null, design: null, notes: null, extractionState: 'NotExtracted',
  provenance: [], addedAt: '', extractionError: null, cells: [], themes: [],
})
const matrix = { id: 'm1', name: 'Review: q', researchQuestion: 'q', columns: [], creditsPerStudy: 3, consentAccepted: true, extractionAvailable: true } as unknown as Matrix
const extraction = (consentAccepted = true) => ({ matrixId: 'm1', matrixAvailable: true, poolSize: 4, inMatrix: 4, extracted: 0, notLinked: 0, consentAccepted, creditsPerStudy: 3, run: null, hiddenStudyIds: [] })

const api = { screening: vi.fn(), reasons: vi.fn(), extraction: vi.fn(), sourceCheck: vi.fn(), sources: vi.fn(), startExtraction: vi.fn() }
const matrixApi = { get: vi.fn(), studies: vi.fn(), latestRun: vi.fn(), findFullText: vi.fn(), attachFullText: vi.fn() }
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
vi.mock('../../api/literatureMatrix', () => ({ literatureMatrixApi: matrixApi }))
vi.mock('../../api/research', () => ({ researchApi: {} }))
const { ScreenStep } = await import('./ScreenStep')

const rows = [study('1', 'Abstract'), study('2', 'Abstract'), study('3', 'Metadata', null), study('4', 'FullText')]
const open = (sub = 'extract') => {
  const review = { id: 'r1', researchProjectId: 'p1', sourceCount: 4 } as unknown as Review
  return render(<MemoryRouter initialEntries={[`/app/literature-review/r1?step=screen&sub=${sub}`]}><ScreenStep review={review} onChanged={() => {}} onNext={() => {}} /></MemoryRouter>)
}
const panel = () => screen.findByRole('region', { name: 'Full text' })

beforeEach(() => {
  api.screening.mockResolvedValue({ items: [], totalCount: 0, page: 1, pageSize: 25, stateCounts: {}, overallCounts: {}, screeningStatus: 'Completed', screeningProgressPct: 100, canApprove: true, databases: [], bulkScreening: false, matchingIds: null })
  api.reasons.mockResolvedValue([]); api.sourceCheck.mockResolvedValue({ enabled: false }); api.sources.mockResolvedValue([])
  api.extraction.mockResolvedValue(extraction())
  matrixApi.get.mockResolvedValue(matrix)
  matrixApi.studies.mockResolvedValue({ items: rows, total: 4, page: 1, pageSize: 50 })
  matrixApi.latestRun.mockResolvedValue(null)
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('full text on the Extract sub-step', () => {
  it('states the abstract-only limitation when most sources lack full text, and lists them', async () => {
    open()
    const p = await panel()
    expect(within(p).getByText('Evidence will come from abstracts only for most sources (3 of 4). Add full text for stronger extraction.')).toBeTruthy()
    for (const id of ['1', '2', '3']) expect(within(p).getByText(`Study ${id}`)).toBeTruthy()
    expect(within(p).queryByText('Study 4')).toBeNull()   // already has its full text
    expect(within(p).getByText(/Free: no credits\./)).toBeTruthy()
  })

  it('looks up free copies for the sources that have a DOI only, and says what it found', async () => {
    matrixApi.findFullText.mockImplementation(async (id: string) => id === '1'
      ? { study: study('1', 'FullText'), found: true }
      : { study: study(id, 'Abstract'), found: false })
    open()
    const p = await panel()
    expect(within(p).getByText(/so 1 without a DOI need an upload/)).toBeTruthy()
    fireEvent.click(within(p).getByRole('button', { name: 'Look up free full text for 2' }))
    await waitFor(() => expect(matrixApi.findFullText).toHaveBeenCalledTimes(2))
    expect(matrixApi.findFullText.mock.calls.map(c => c[0]).sort()).toEqual(['1', '2'])   // never the one with no DOI
    expect(await within(p).findByText('1 free copy found, 1 had none. Upload the PDF for any that matter.')).toBeTruthy()
  })

  it('keeps going when one lookup fails, and counts it', async () => {
    matrixApi.findFullText.mockImplementation(async (id: string) => { if (id === '1') throw new Error('Network Error'); return { study: study(id, 'Abstract'), found: false } })
    open()
    fireEvent.click(await within(await panel()).findByRole('button', { name: 'Look up free full text for 2' }))
    expect(await screen.findByText('0 free copies found, 1 had none, 1 could not be checked. Upload the PDF for any that matter.')).toBeTruthy()
  })

  it('stops at the server lookup limit and says the rest were not checked, rather than failed', async () => {
    matrixApi.findFullText.mockImplementation(async (id: string) => {
      if (id === '1') return { study: study('1', 'FullText'), found: true }
      throw Object.assign(new Error('Too many requests'), { response: { status: 429 } })
    })
    open()
    fireEvent.click(await within(await panel()).findByRole('button', { name: 'Look up free full text for 2' }))
    expect(await screen.findByText(/1 free copy found\. The lookup limit was reached, so 1 was not checked\./)).toBeTruthy()
    expect(screen.queryByText(/could not be checked/)).toBeNull()
  })

  it('uploads a PDF for one source and marks it done', async () => {
    matrixApi.attachFullText.mockResolvedValue(study('3', 'FullText', null))
    open()
    const p = await panel()
    const file = new File(['%PDF'], 'paper.pdf', { type: 'application/pdf' })
    fireEvent.change(within(p).getByLabelText('Upload the full text of Study 3'), { target: { files: [file] } })
    await waitFor(() => expect(matrixApi.attachFullText).toHaveBeenCalledWith('3', file, true))
    expect(await within(p).findByText('Full text added to Study 3.')).toBeTruthy()
  })

  it('does not allow an upload until the AI-service agreement is given, and says why', async () => {
    api.extraction.mockResolvedValue(extraction(false))
    open()
    const p = await panel()
    expect((within(p).getByLabelText('Upload the full text of Study 1') as HTMLInputElement).disabled).toBe(true)
    expect(within(p).getByText('Agree to the AI-service notice above before uploading a file.')).toBeTruthy()
  })

  it('is absent when every source already has full text, and on the other sub-steps', async () => {
    matrixApi.studies.mockResolvedValue({ items: [study('1', 'FullText'), study('2', 'FullText')], total: 2, page: 1, pageSize: 50 })
    open()
    await screen.findByRole('table')
    expect(screen.queryByRole('region', { name: 'Full text' })).toBeNull()
    cleanup()
    matrixApi.studies.mockResolvedValue({ items: rows, total: 4, page: 1, pageSize: 50 })
    api.extraction.mockResolvedValue({ ...extraction(), extracted: 2 })
    open('evidence')
    await screen.findByRole('table')
    expect(screen.queryByRole('region', { name: 'Full text' })).toBeNull()
  })
})
