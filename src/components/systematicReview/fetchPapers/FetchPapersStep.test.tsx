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
  it('states the searches, databases, years and that every record is fetched, with one primary button', async () => {
    setup(base())
    expect(screen.getByText('2 searches, each run on every database')).toBeTruthy()
    expect(screen.getByText('OpenAlex, Semantic Scholar')).toBeTruthy()
    expect(screen.getByText('2005 to 2015')).toBeTruthy()
    expect(screen.getByText(/Every matching record, with no limit/)).toBeTruthy()
    expect(screen.queryByText(/per search ·|max, before duplicates/)).toBeNull()
    expect(purple().map(b => b.textContent)).toEqual(['Fetch papers'])
    expect(await screen.findByText('No records yet. Fetch papers to run your searches.')).toBeTruthy()
  })

  it('warns when no database is chosen, because the defaults are then searched', () => {
    setup(base({ protocol: { ...makeDetail().protocol, databasesSearched: [] } }))
    expect(screen.getByText(/None were chosen, so the 6 default databases are searched/)).toBeTruthy()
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
  it('shows found and new records per search and database, and says which were incomplete or failed and why', async () => {
    api.getFetchStatus.mockResolvedValue(status({
      totalFetched: 152,
      lastRun: [
        { searchStringId: 's1', queryText: 'q', source: 'OpenAlex', hitsReturned: 150, recordsAdded: 150, cap: null, wasCapped: true, failed: false, error: null, ranAt: '2026-11-29T10:00:00Z', totalAvailable: 20500, exhausted: false },
        { searchStringId: 's1', queryText: 'q', source: 'Semantic Scholar', hitsReturned: 0, recordsAdded: 0, cap: 100, wasCapped: false, failed: true, error: 'Semantic Scholar rate-limited the search (HTTP 429).', ranAt: '2026-11-29T10:00:01Z' },
        { searchStringId: 's2', queryText: 'q2', source: 'OpenAlex', hitsReturned: 4, recordsAdded: 2, cap: null, wasCapped: false, failed: false, error: null, ranAt: '2026-11-29T10:00:02Z',
          translatedQuery: 'title_and_abstract.search:(c) AND (d)', filters: 'publication years 2005-2015', exhausted: true, pagesFetched: 1 },
      ],
    }))
    setup(base({ paperCount: 152 }))
    const report = await screen.findByRole('region', { name: 'Last fetch' })
    expect(within(report).getByText(/154 records found, 152 new to this review/)).toBeTruthy()
    expect(within(report).getByText(/Incomplete/).closest('td')!.textContent).toMatch(/150 of 20\D?500 matching records were fetched/)
    expect(within(report).getByText(/HTTP 429/).textContent).toMatch(/Fetching again retries it/)
    expect(within(report).getByText('Complete (all 1 page fetched)')).toBeTruthy()
    // PRISMA-S: the query as the database received it and the filters are one click away.
    fireEvent.click(within(report).getByRole('button', { name: 'Search details' }))
    expect(within(report).getByText('title_and_abstract.search:(c) AND (d)')).toBeTruthy()
    expect(within(report).getByText('publication years 2005-2015')).toBeTruthy()
  })

  // #118.2: a zero, a refused search and an old Semantic Scholar zero each read differently, and none of them says "Complete".
  it('tells a real zero, a refused search and an older Semantic Scholar zero apart, and never calls them Complete', async () => {
    const row = { queryText: 'q', recordsAdded: 0, cap: 100, wasCapped: false, ranAt: '2026-12-14T10:00:00Z' }
    api.getFetchStatus.mockResolvedValue(status({
      totalFetched: 0,
      lastRun: [
        { ...row, searchStringId: 's1', source: 'PubMed', hitsReturned: 0, failed: false, error: null, outcome: 'NoResults' },
        { ...row, searchStringId: 's1', source: 'Semantic Scholar', hitsReturned: 0, failed: true, outcome: 'QueryNotAccepted',
          error: 'Semantic Scholar cannot run this search as written (it uses an operator Semantic Scholar does not support, such as NEAR, or its brackets or quotes do not match), so nothing was searched there.' },
        { ...row, searchStringId: 's2', source: 'Semantic Scholar', hitsReturned: 0, failed: false, error: null, outcome: 'SearchedWithOlderMethod' },
        { ...row, searchStringId: 's2', source: 'Scopus', hitsReturned: 0, failed: true, outcome: 'Failed',
          error: 'Scopus was busy and turned the search away. Fetch again later.' },
      ],
    }))
    setup(base({ paperCount: 0 }))
    const report = await screen.findByRole('region', { name: 'Last fetch' })
    expect(within(report).getByText('No matching papers.')).toBeTruthy()
    expect(within(report).getByText('Not searched.').closest('td')!.textContent).toMatch(/Edit the search, or leave this database out/)
    expect(within(report).getByText('Not searched properly.').closest('td')!.textContent).toMatch(/Fetch again to search it/)
    expect(within(report).getByText(/turned the search away/).textContent).not.toMatch(/Exception/)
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
