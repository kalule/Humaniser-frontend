// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { FetchStatus, FetchedPaper, SearchStringItem, SystematicReviewDetail } from '../../../types/systematicReview'
import { makeDetail } from '../testFixtures'

const api = vi.hoisted(() => ({
  fetchPapers: vi.fn(),
  getFetchStatus: vi.fn(),
  getPapers: vi.fn(),
  getDetail: vi.fn(),
}))
vi.mock('../../../api/systematicReview', () => ({ systematicReviewApi: api }))

import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { FetchPapersStep } from './FetchPapersStep'

const s = (id: string, queryText = '(a) AND (b)') => ({ id, queryText, terms: [], isUserEdited: false, isValid: true, sortOrder: 0, createdAt: '' }) as SearchStringItem
const status = (over: Partial<FetchStatus> = {}): FetchStatus => ({
  isFetching: false, fetchedQueries: [], sourceCounts: {}, totalFetched: 0, truncatedSources: [],
  stalled: false, lastRun: [], changedSearchIds: [], notYetRunSearchIds: [], lastFetchError: null, ...over,
})
const paper = (over: Partial<FetchedPaper> = {}): FetchedPaper => ({
  id: 'p1', title: 'Mobile learning in Kenyan universities', authors: 'Otieno, A.', publicationDate: '2014', journal: 'Computers & Education',
  doi: '10.1/abc', source: 'OpenAlex', typeBadge: 'Online source', citations: 12, abstract: 'We studied apps.', searchStringId: 's1', isLibrary: false, ...over,
})

const base = (over: Partial<SystematicReviewDetail> = {}) => makeDetail({
  searchStrings: [s('s1'), s('s2')],
  protocol: { ...makeDetail().protocol, databasesSearched: ['OpenAlex', 'Semantic Scholar'], dateRangeStart: '2005-01-01', dateRangeEnd: '2015-12-31' },
  ...over,
})
function setup(detail: SystematicReviewDetail) {
  useSystematicReviewStore.setState({ details: { r1: detail } })
  return render(<FetchPapersStep detail={detail} />)
}
const purple = () => screen.getAllByRole('button').filter(b => b.className.split(/\s+/).includes('bg-purple-accent'))

beforeEach(() => {
  vi.clearAllMocks()
  api.getFetchStatus.mockResolvedValue(status())
  api.getPapers.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 10 })
  api.getDetail.mockImplementation(async () => useSystematicReviewStore.getState().details.r1)
})
afterEach(cleanup)

describe('what will run', () => {
  it('states the searches, databases with their caps, years and the maximum, with one primary button', async () => {
    setup(base())
    expect(screen.getByText('2 searches, each run on every database')).toBeTruthy()
    expect(screen.getByText(/OpenAlex \(up to 150 per search\), Semantic Scholar \(up to 150 per search\)/)).toBeTruthy()
    expect(screen.getByText('2005 to 2015')).toBeTruthy()
    expect(screen.getByText(/600 records, before duplicates are removed/)).toBeTruthy()
    expect(purple().map(b => b.textContent)).toEqual(['Fetch papers'])
    expect(await screen.findByText('No records yet. Fetch papers to run your searches.')).toBeTruthy()
  })

  it('warns when no database is chosen, because all six are then searched', () => {
    setup(base({ protocol: { ...makeDetail().protocol, databasesSearched: [] } }))
    expect(screen.getByText(/None were chosen, so all six are searched/)).toBeTruthy()
  })

  it('says plainly what fetching again does', async () => {
    api.getFetchStatus.mockResolvedValue(status({ totalFetched: 40 }))
    setup(base({ paperCount: 40 }))
    expect(await screen.findByRole('button', { name: 'Fetch again' })).toBeTruthy()
    expect(screen.getByText(/Fetching again runs every search again. Records already in this review are not added twice./)).toBeTruthy()
  })
})

describe('run state', () => {
  it('starts a fetch and follows it while it runs', async () => {
    api.fetchPapers.mockResolvedValue({ jobId: 'j1' })
    setup(base())
    api.getFetchStatus.mockResolvedValue(status({ isFetching: true, fetchStartedAt: new Date().toISOString() }))
    fireEvent.click(screen.getByRole('button', { name: 'Fetch papers' }))
    expect(api.fetchPapers).toHaveBeenCalledWith('r1')
    const button = await screen.findByRole('button', { name: /Fetching…/ })
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/started just now/)).toBeTruthy()
  })

  it('explains a second run that the server refuses', async () => {
    api.fetchPapers.mockRejectedValue({ response: { status: 409 } })
    setup(base())
    fireEvent.click(screen.getByRole('button', { name: 'Fetch papers' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/already being fetched/)
  })

  it('reports a stalled run and a failed run, and offers to fetch again', async () => {
    api.getFetchStatus.mockResolvedValue(status({ isFetching: true, stalled: true, totalFetched: 5 }))
    setup(base({ paperCount: 5 }))
    expect((await screen.findByText(/never reported finishing/)).textContent).toMatch(/Fetch again/)
    expect((screen.getByRole('button', { name: 'Fetch again' }) as HTMLButtonElement).disabled).toBe(false)
    cleanup()
    api.getFetchStatus.mockResolvedValue(status({ totalFetched: 5, lastFetchError: 'The search stopped because of an unexpected error.' }))
    setup(base({ paperCount: 5 }))
    expect(await screen.findByText(/unexpected error\. Use Fetch again to retry\./)).toBeTruthy()
  })

  it('names searches that changed or never ran since the last fetch', async () => {
    api.getFetchStatus.mockResolvedValue(status({ totalFetched: 9, changedSearchIds: ['s1'], notYetRunSearchIds: ['s2'] }))
    setup(base({ paperCount: 9 }))
    expect(await screen.findByText('Search 1 changed after it was last fetched. Fetch again to run the new text.')).toBeTruthy()
    expect(screen.getByText('Search 2 has not been run yet. Fetch again to include it.')).toBeTruthy()
  })
})

describe('last fetch report', () => {
  it('shows found and new records per search and database, and says which were capped or failed and why', async () => {
    api.getFetchStatus.mockResolvedValue(status({
      totalFetched: 152,
      lastRun: [
        { searchStringId: 's1', queryText: 'q', source: 'OpenAlex', hitsReturned: 150, recordsAdded: 150, cap: 150, wasCapped: true, failed: false, error: null, ranAt: '2026-11-29T10:00:00Z' },
        { searchStringId: 's1', queryText: 'q', source: 'Semantic Scholar', hitsReturned: 0, recordsAdded: 0, cap: 150, wasCapped: false, failed: true, error: 'Semantic Scholar was busy and did not answer. Fetch again to retry.', ranAt: '2026-11-29T10:00:01Z' },
        { searchStringId: 's2', queryText: 'q2', source: 'OpenAlex', hitsReturned: 4, recordsAdded: 2, cap: 150, wasCapped: false, failed: false, error: null, ranAt: '2026-11-29T10:00:02Z' },
        { searchStringId: 's2', queryText: 'q2', source: 'PubMed', hitsReturned: 0, recordsAdded: 0, cap: 150, wasCapped: false, failed: false, error: null, ranAt: '2026-11-29T10:00:03Z' },
      ],
    }))
    setup(base({ paperCount: 152 }))
    const report = await screen.findByRole('region', { name: 'Last fetch' })
    expect(within(report).getByText(/154 records found, 152 new to this review/)).toBeTruthy()
    expect(within(report).getByText(/Capped/).closest('td')!.textContent).toMatch(/at 150 records; the database had more/)
    expect(within(report).getByText(/was busy and did not answer/).closest('td')!.textContent).toMatch(/^Failed\. Semantic Scholar was busy/)
    // A4: a search that found nothing says so; "Complete" is kept for nothing.
    expect(within(report).getByText('All 4 retrieved')).toBeTruthy()
    expect(within(report).getByText('No matches')).toBeTruthy()
    expect(within(report).queryByText('Complete')).toBeNull()
  })
})

describe('records', () => {
  it('lists records with a DOI link only when there is a DOI, and filters by search and database', async () => {
    api.getFetchStatus.mockResolvedValue(status({ totalFetched: 2, sourceCounts: { OpenAlex: 1, PubMed: 1, Library: 0 } }))
    api.getPapers.mockResolvedValue({ items: [paper(), paper({ id: 'p2', doi: '', title: 'No DOI record', source: 'PubMed', searchStringId: 's2' })], total: 2, page: 1, pageSize: 10 })
    setup(base({ paperCount: 2 }))
    const linked = await screen.findByRole('link', { name: /Mobile learning in Kenyan universities/ })
    expect(linked.getAttribute('href')).toBe('https://doi.org/10.1/abc')
    expect(screen.queryByRole('link', { name: /No DOI record/ })).toBeNull()
    expect(screen.getByText(/PubMed · Search 2 .* · No DOI/)).toBeTruthy()
    expect(screen.getByText('Showing 1–2 of 2')).toBeTruthy()

    const db = screen.getByLabelText('Database') as HTMLSelectElement
    expect(Array.from(db.options).map(o => o.textContent)).toEqual(['All databases', 'OpenAlex', 'PubMed'])
    fireEvent.change(db, { target: { value: 'PubMed' } })
    await waitFor(() => expect(api.getPapers).toHaveBeenLastCalledWith('r1', expect.objectContaining({ source: 'PubMed', page: 1 })))
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 's2' } })
    await waitFor(() => expect(api.getPapers).toHaveBeenLastCalledWith('r1', expect.objectContaining({ queryId: 's2' })))
    expect(api.getPapers.mock.calls.every(c => !('filter' in (c[1] ?? {})) || c[1].filter === undefined)).toBe(true)
  })

  it('shows an abstract only when asked', async () => {
    api.getPapers.mockResolvedValue({ items: [paper()], total: 1, page: 1, pageSize: 10 })
    setup(base({ paperCount: 1 }))
    fireEvent.click(await screen.findByRole('button', { name: 'Show abstract' }))
    expect(screen.getByText('We studied apps.')).toBeTruthy()
  })
})

describe('B3: the records list follows a run and keeps the newest answer', () => {
  it('reloads the list while a run adds records, keeping the rows on screen meanwhile', async () => {
    let total = 1
    api.getFetchStatus.mockImplementation(async () => status({ isFetching: total < 3, fetchStartedAt: new Date().toISOString(), totalFetched: total }))
    api.getPapers.mockImplementation(async () => ({ items: Array.from({ length: total }, (_, i) => paper({ id: `p${i}`, title: `Record ${i}` })), total, page: 1, pageSize: 10 }))
    setup(base({ paperCount: 1 }))
    expect(await screen.findByText('Record 0')).toBeTruthy()
    total = 2
    expect(await screen.findByText('Record 1', {}, { timeout: 4000 })).toBeTruthy()
    expect(screen.queryByRole('status', { name: 'Loading records' })).toBeNull()
  }, 10_000)

  it('ignores a slow answer to an older request', async () => {
    const slow: Array<(v: unknown) => void> = []
    api.getPapers.mockImplementation(async (_: string, p: { source?: string }) =>
      p.source === 'PubMed'
        ? { items: [paper({ id: 'new', title: 'PubMed record', source: 'PubMed' })], total: 1, page: 1, pageSize: 10 }
        : new Promise(resolve => slow.push(resolve)))
    api.getFetchStatus.mockResolvedValue(status({ totalFetched: 2, sourceCounts: { OpenAlex: 1, PubMed: 1 } }))
    setup(base({ paperCount: 2 }))
    const select = await screen.findByLabelText('Database')
    await waitFor(() => expect(within(select as HTMLElement).queryByText('PubMed')).toBeTruthy())
    fireEvent.change(select, { target: { value: 'PubMed' } })
    expect(await screen.findByText('PubMed record')).toBeTruthy()
    slow.forEach(r => r({ items: [paper({ id: 'old', title: 'Stale record' })], total: 1, page: 1, pageSize: 10 }))
    await new Promise(r => setTimeout(r, 20))
    expect(screen.queryByText('Stale record')).toBeNull()
    expect(screen.getByText('PubMed record')).toBeTruthy()
  })

  it('does not flash "No records yet" before the first answer when the review has records', () => {
    api.getPapers.mockImplementation(() => new Promise(() => {}))
    setup(base({ paperCount: 5 }))
    expect(screen.queryByText(/No records yet/)).toBeNull()
    expect(screen.getByRole('status', { name: 'Loading records' })).toBeTruthy()
  })

  it('labels and filters records from searches that were since replaced', async () => {
    api.getFetchStatus.mockResolvedValue(status({ totalFetched: 1 }))
    api.getPapers.mockResolvedValue({ items: [paper({ searchStringId: null })], total: 1, page: 1, pageSize: 10 })
    setup(base({ paperCount: 1 }))
    expect(await screen.findByText(/Earlier search/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'earlier' } })
    await waitFor(() => expect(api.getPapers).toHaveBeenLastCalledWith('r1', expect.objectContaining({ queryId: 'earlier' })))
  })
})
