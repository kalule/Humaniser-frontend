// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import toast, { Toaster } from 'react-hot-toast'
import type {
  SnowballRecord, SnowballRecordsPage, SnowballResult, SnowballRun, SnowballSeed, SnowballStatus, SystematicReviewDetail,
} from '../../../types/systematicReview'
import { makeCriterion, makeDetail } from '../testFixtures'

const sr = vi.hoisted(() => ({
  getSnowballStatus: vi.fn(), runSnowballSearch: vi.fn(), stopSnowballSearch: vi.fn(), setSnowballSkipped: vi.fn(),
  getSnowballSeeds: vi.fn(), getSnowballRecords: vi.fn(), getSnowballRuns: vi.fn(),
}))
vi.mock('../../../api/systematicReview', () => ({ systematicReviewApi: sr }))

import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { ChainingStep } from './ChainingStep'

const seed = (over: Partial<SnowballSeed> = {}): SnowballSeed => ({
  paperId: 's1', title: 'Tablets and engagement', doi: '10.1/a', publicationDate: '2020', searchable: true, chainedAt: null, ...over,
})
const status = (over: Partial<SnowballStatus> = {}): SnowballStatus => ({ isRunning: false, result: null, seedsDone: 0, seedsTotal: 0, error: null, ...over })
const result = (over: Partial<SnowballResult> = {}): SnowballResult => ({
  sourcePapersProcessed: 3, sourcePapersSkippedNoDoi: 0, backwardReferencesFound: 10, forwardCitationsFound: 4, newPapersAdded: 6,
  backwardTruncatedPapers: 0, forwardTruncatedPapers: 0, refsPerPaperCap: 60, abstractsRecovered: 0,
  excludedWithoutAbstract: 0, excludedByPublicationDate: 0, excludedByCitationThreshold: 0,
  uniqueFound: 14, alreadyInReview: 8, failedSeeds: 0, notFoundSeeds: 0, seedsRemaining: 0, backward: true, forward: true, cancelled: false,
  ranAt: '2026-11-30T08:00:00Z', ...over,
})
const record = (over: Partial<SnowballRecord> = {}): SnowballRecord => ({
  paperId: 'r1', title: 'A cited paper', authors: 'Okello', publicationDate: '2018', journal: 'Computers & Education', direction: 'Backward',
  foundViaPaperId: 's1', foundViaTitle: 'Tablets and engagement', status: 'Ready', reason: null, ...over,
})
const page = (over: Partial<SnowballRecordsPage> = {}): SnowballRecordsPage => ({ items: [], total: 0, ready: 0, removed: 0, duplicate: 0, ...over })
const run = (over: Partial<SnowballRun> = {}): SnowballRun => ({
  ranAt: '2026-11-30T08:00:00Z', query: 'Backward and forward citation searching of 3 included studies', hitsReturned: 14, recordsAdded: 6,
  cap: 60, wasCapped: false, failed: false, error: null, ...over,
})

const loadDetail = vi.fn()
const onGoToStep = vi.fn()
const detail = (over: Partial<SystematicReviewDetail> = {}) => makeDetail({ criteria: [makeCriterion()], ...over })
// Eight records have been through de-duplication and only two have been screened: six are waiting.
const waiting = (): Partial<SystematicReviewDetail> => ({
  latestDedupeRun: { readyForScreeningCount: 8, fetchedRecordCount: 8 } as never,
  screeningSummary: { total: 2, included: 1, excluded: 1, needsManualReview: 0, pending: 0 } as never,
})

function setup(d: SystematicReviewDetail = detail()) {
  useSystematicReviewStore.setState({ details: { [d.id]: d }, loadDetail })
  return render(<><ChainingStep detail={d} onGoToStep={onGoToStep} /><Toaster /></>)
}
const purple = () => screen.getAllByRole('button').filter(b => b.className.split(/\s+/).includes('bg-purple-accent'))

beforeEach(() => {
  vi.clearAllMocks()
  sr.getSnowballStatus.mockResolvedValue(status())
  sr.getSnowballSeeds.mockResolvedValue([seed(), seed({ paperId: 's2', title: 'Second study', doi: '10.1/b' }), seed({ paperId: 's3', title: 'No DOI study', doi: null, searchable: false })])
  sr.getSnowballRecords.mockResolvedValue(page())
  sr.getSnowballRuns.mockResolvedValue([])
  sr.runSnowballSearch.mockResolvedValue(status({ isRunning: true, seedsTotal: 2 }))
  sr.stopSnowballSearch.mockResolvedValue(status({ isRunning: true }))
  sr.setSnowballSkipped.mockResolvedValue(undefined)
  loadDetail.mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); toast.remove() })

describe('before searching', () => {
  it('lists the included studies with whether each can be searched, and offers one primary action', async () => {
    setup()
    const list = await screen.findByRole('group', { name: 'Studies to search' })
    expect(within(list).getByText('Tablets and engagement')).toBeTruthy()
    expect(within(list).getAllByText('2020 · Not searched yet')).toHaveLength(2)
    expect(within(list).getByText('2020 · No DOI, cannot be searched')).toBeTruthy()
    expect((within(list).getByRole('checkbox', { name: /No DOI study/ }) as HTMLInputElement).disabled).toBe(true)
    expect(purple()).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Search 2 studies' })).toBeTruthy()
  })

  it('starts a plain run for the studies not searched yet, in both directions', async () => {
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Search 2 studies' }))
    await waitFor(() => expect(sr.runSnowballSearch).toHaveBeenCalledWith(detail().id, { seedIds: undefined, backward: true, forward: true }))
  })

  it('sends the chosen studies and direction', async () => {
    setup()
    const list = await screen.findByRole('group', { name: 'Studies to search' })
    fireEvent.click(within(list).getByRole('checkbox', { name: /Second study/ })) // untick it
    fireEvent.click(screen.getByRole('radio', { name: /Forward only/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Search 1 study' }))
    await waitFor(() => expect(sr.runSnowballSearch).toHaveBeenCalledWith(detail().id, { seedIds: ['s1'], backward: false, forward: true }))
  })

  it('cannot start with nothing selected, and says why', async () => {
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Select none' }))
    expect((screen.getByRole('button', { name: 'Search 0 studies' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Select at least one study.')).toBeTruthy()
  })

  it('says so when no included study has a DOI', async () => {
    sr.getSnowballSeeds.mockResolvedValue([seed({ doi: null, searchable: false })])
    setup()
    expect(await screen.findByText(/None of your included studies has a DOI/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Search/ })).toBeNull()
  })

  it('points to full text screening when nothing is included yet', async () => {
    sr.getSnowballSeeds.mockResolvedValue([])
    setup()
    expect(await screen.findByText('No included studies yet.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Go to full text screening' }))
    expect(onGoToStep).toHaveBeenCalledWith('screening-ft')
  })
})

describe('a search in progress', () => {
  it('shows progress and a Stop, and no Search button', async () => {
    sr.getSnowballStatus.mockResolvedValue(status({ isRunning: true, seedsDone: 2, seedsTotal: 5 }))
    setup()
    expect(await screen.findByText('Searched 2 of 5 studies')).toBeTruthy()
    expect(screen.getByRole('progressbar', { name: 'Studies searched' }).getAttribute('aria-valuenow')).toBe('2')
    expect(screen.queryByRole('button', { name: /^Search \d/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Stop after the current studies' }))
    await waitFor(() => expect(sr.stopSnowballSearch).toHaveBeenCalledWith(detail().id))
    expect(await screen.findByText(/What was found so far is kept/)).toBeTruthy()
  })

  it('reloads the review when a run it was watching finishes', async () => {
    sr.getSnowballStatus
      .mockResolvedValueOnce(status({ isRunning: true, seedsDone: 1, seedsTotal: 2 }))
      .mockResolvedValue(status({ result: result() }))
    setup()
    await screen.findByText('Searched 1 of 2 studies')
    await waitFor(() => expect(loadDetail).toHaveBeenCalledWith(detail().id), { timeout: 5000 })
    expect(sr.getSnowballSeeds.mock.calls.length).toBeGreaterThan(1)
  }, 10000)

  it('keeps a failure on screen with the way to try again', async () => {
    sr.getSnowballStatus.mockResolvedValue(status({ error: 'OpenAlex could not be reached for any of the 2 studies. Try again in a few minutes.' }))
    setup()
    expect((await screen.findByRole('alert')).textContent).toContain('OpenAlex could not be reached')
    expect(screen.getByRole('button', { name: 'Search 2 studies' })).toBeTruthy()
  })

  it('shows the reason a run could not be started', async () => {
    sr.runSnowballSearch.mockRejectedValue({ response: { data: { error: { message: 'Choose at least one direction to search.' } } } })
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Search 2 studies' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Choose at least one direction to search.')
  })
})

describe('what the last search found', () => {
  it('reports unique papers, what was already there, what was added and what the filters removed', async () => {
    sr.getSnowballStatus.mockResolvedValue(status({ result: result({ newPapersAdded: 6, excludedWithoutAbstract: 2 }) }))
    setup()
    expect(await screen.findByText('Found 14 unique papers: 8 were already in your review and 6 were added.')).toBeTruthy()
    expect(screen.getByText('4 are ready to screen and 2 were removed by your protocol filters.')).toBeTruthy()
    expect(screen.getByText('Removed by your filters: 2 with no abstract.')).toBeTruthy()
  })

  it('says a capped list is a sample, and which studies failed', async () => {
    sr.getSnowballStatus.mockResolvedValue(status({ result: result({ backwardTruncatedPapers: 2, failedSeeds: 1, seedsRemaining: 4 }) }))
    setup()
    expect(await screen.findByText(/2 studies had more references than the 60 searched/)).toBeTruthy()
    expect(screen.getByText(/1 study could not be searched because OpenAlex did not answer/)).toBeTruthy()
    expect(screen.getByText(/4 included studies have not been searched yet/)).toBeTruthy()
  })

  it('says a stopped search was stopped', async () => {
    sr.getSnowballStatus.mockResolvedValue(status({ result: result({ cancelled: true }) }))
    setup()
    expect(await screen.findByText(/You stopped this search/)).toBeTruthy()
  })

  it('sends the student to screening, not to deduplication, and holds one purple button', async () => {
    sr.getSnowballStatus.mockResolvedValue(status({ result: result() }))
    setup(detail(waiting()))
    const go = await screen.findByRole('button', { name: 'Screen the 6 new records' })
    expect(purple()).toEqual([go])
    expect(screen.queryByText(/Re-run Dedup/)).toBeNull()
    fireEvent.click(go)
    expect(onGoToStep).toHaveBeenCalledWith('screening-ta')
  })

  it('says there is nothing to screen when nothing new is waiting', async () => {
    sr.getSnowballStatus.mockResolvedValue(status({ result: result({ newPapersAdded: 0, uniqueFound: 5, alreadyInReview: 5 }) }))
    setup()
    expect(await screen.findByText('Nothing new to screen from this search.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Screen the/ })).toBeNull()
  })
})

describe('records found', () => {
  const items = [
    record(),
    record({ paperId: 'r2', title: 'A citing paper', direction: 'Forward', status: 'Removed', reason: 'Abstract fetch failed' }),
    record({ paperId: 'r3', title: 'Seen already', status: 'Duplicate' }),
  ]

  it('shows what each is, which study led to it, and whether it is ready or why it was removed', async () => {
    sr.getSnowballRecords.mockImplementation(async (_id: string, p: { take?: number }) => page({ items: p.take === 1 ? [] : items, total: 3, ready: 1, removed: 1, duplicate: 1 }))
    setup()
    expect(await screen.findByText('A cited paper')).toBeTruthy()
    expect(screen.getAllByText('In the reference list of: Tablets and engagement')).toHaveLength(2) // the ready and the duplicate record
    expect(screen.getByText('Cites: Tablets and engagement')).toBeTruthy()
    expect(screen.getByText('Ready to screen')).toBeTruthy()
    expect(screen.getByText('Removed by your filters: No abstract could be retrieved')).toBeTruthy()
    expect(screen.getByText('Removed: a copy is already in your review')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Records found (3)' })).toBeTruthy()
  })

  it('filters by status and direction', async () => {
    sr.getSnowballRecords.mockResolvedValue(page({ items, total: 3, ready: 1, removed: 1, duplicate: 1 }))
    setup()
    await screen.findByText('A cited paper')
    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'removed' } })
    await waitFor(() => expect(sr.getSnowballRecords).toHaveBeenCalledWith(detail().id, expect.objectContaining({ status: 'removed', skip: 0 })))
    fireEvent.change(screen.getByLabelText('Direction'), { target: { value: 'forward' } })
    await waitFor(() => expect(sr.getSnowballRecords).toHaveBeenCalledWith(detail().id, expect.objectContaining({ status: 'removed', direction: 'forward' })))
  })

  it('shows nothing when no record has been added', async () => {
    setup()
    await screen.findByRole('group', { name: 'Studies to search' })
    expect(screen.queryByRole('heading', { name: /Records found/ })).toBeNull()
  })
})

describe('skipping, and the search record', () => {
  it('skips citation chaining, and undoes it', async () => {
    const { unmount } = setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Skip it' }))
    await waitFor(() => expect(sr.setSnowballSkipped).toHaveBeenCalledWith(detail().id, true))
    unmount()

    setup(detail({ snowballSkipped: true }))
    expect(await screen.findByText('You chose to skip citation chaining')).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Studies to search' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Do citation chaining after all' }))
    await waitFor(() => expect(sr.setSnowballSkipped).toHaveBeenCalledWith(detail().id, false))
  })

  it('offers the search log and a methods sentence once there has been a run', async () => {
    sr.getSnowballRuns.mockResolvedValue([run()])
    sr.getSnowballSeeds.mockResolvedValue([seed({ chainedAt: '2026-11-30T08:00:00Z' })])
    setup()
    const summary = await screen.findByText('Search record for your methods section')
    fireEvent.click(summary)
    expect(screen.getByText(/carried out in OpenAlex, first on 30 November 2026/)).toBeTruthy()
    expect(screen.getByRole('table', { name: 'Each citation searching run, newest first' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Copy this sentence/ })).toBeTruthy()
  })
})
