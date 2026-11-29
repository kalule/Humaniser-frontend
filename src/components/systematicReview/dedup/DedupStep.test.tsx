// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import toast, { Toaster } from 'react-hot-toast'
import type { DedupeRun, FetchedPaper, SystematicReviewDetail } from '../../../types/systematicReview'
import { makeDetail } from '../testFixtures'

const api = vi.hoisted(() => ({
  runDedupeAndFilter: vi.fn(),
  setKeepSeparate: vi.fn(),
  getPapers: vi.fn(),
}))
vi.mock('../../../api/systematicReview', () => ({ systematicReviewApi: api }))

import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { DedupStep } from './DedupStep'

const run = (over: Partial<DedupeRun> = {}): DedupeRun => ({
  id: 'd1', fetchedRecordCount: 120, duplicatesRemovedByDoi: 15, duplicatesRemovedByTitle: 3, excludedWithoutAbstract: 10,
  excludedByPublicationDate: 2, excludedByCitationThreshold: 0, readyForScreeningCount: 90,
  filterDateRangeStart: '2005-01-01', filterDateRangeEnd: '2015-12-31', filterMinCitations: 0, filterAbstractRequired: true,
  runAt: '2026-11-29T12:00:00Z', abstractFetchFailed: 4, ...over,
})
const paper = (over: Partial<FetchedPaper> = {}): FetchedPaper => ({
  id: 'p1', title: 'Mobile learning in Kenya', authors: 'Otieno', publicationDate: '2014', journal: '', doi: '', source: 'OpenAlex',
  typeBadge: '', citations: 0, abstract: '', searchStringId: 's1', isLibrary: false, ...over,
})
const base = (over: Partial<SystematicReviewDetail> = {}) => makeDetail({
  paperCount: 120,
  protocol: { ...makeDetail().protocol, dateRangeStart: '2005-01-01', dateRangeEnd: '2015-12-31', abstractRequired: true },
  ...over,
})

function Harness({ onEditFilters = () => {} }: { onEditFilters?: () => void }) {
  const d = useSystematicReviewStore(s => s.details.r1)
  return <><DedupStep detail={d} onEditFilters={onEditFilters} /><Toaster /></>
}
function setup(detail: SystematicReviewDetail, onEditFilters?: () => void) {
  useSystematicReviewStore.setState({ details: { r1: detail } })
  return render(<Harness onEditFilters={onEditFilters} />)
}
const purple = () => screen.getAllByRole('button').filter(b => b.className.split(/\s+/).includes('bg-purple-accent'))

beforeEach(() => {
  vi.clearAllMocks()
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
  api.getPapers.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 })
})
afterEach(() => { cleanup(); toast.remove() })

describe('before the first run', () => {
  it('explains what will happen, shows no numbers, and has one primary action', async () => {
    api.runDedupeAndFilter.mockResolvedValue(run())
    setup(base())
    expect(purple().map(b => b.textContent)).toEqual(['Remove duplicates and apply filters'])
    expect(screen.queryByText('Records fetched')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remove duplicates and apply filters' }))
    expect(await screen.findByText('Ready for screening')).toBeTruthy()
    expect(api.runDedupeAndFilter).toHaveBeenCalledWith('r1')
  })

  it('needs papers first', () => {
    setup(base({ paperCount: 0 }))
    expect((screen.getByRole('button', { name: 'Remove duplicates and apply filters' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Fetch papers first.')).toBeTruthy()
  })
})

describe('result', () => {
  it('reads in PRISMA order and splits abstracts that could not be downloaded', () => {
    setup(base({ latestDedupeRun: run() }))
    const result = screen.getByRole('region', { name: 'Result' })
    expect(within(result).getByText('Same DOI, PubMed ID or OpenAlex ID').parentElement!.textContent).toContain('−15')
    expect(within(result).getByText('Near-identical title').parentElement!.textContent).toContain('−3')
    expect(within(result).getByText('No abstract (abstract required)').parentElement!.textContent).toContain('−6')
    expect(within(result).getByText("Abstract couldn't be downloaded").parentElement!.textContent).toContain('−4')
    expect(within(result).getByText('90')).toBeTruthy()
    expect(screen.getByText(/4 records were removed because the abstract couldn't be downloaded/)).toBeTruthy()
    expect(purple()).toHaveLength(0)
  })

  it('shows the filters read-only, with the way to change them', () => {
    const onEdit = vi.fn()
    setup(base({ latestDedupeRun: run() }), onEdit)
    const filters = screen.getByRole('region', { name: 'Filters applied' })
    expect(within(filters).queryAllByRole('textbox')).toHaveLength(0)
    expect(within(filters).queryAllByRole('checkbox')).toHaveLength(0)
    expect(within(filters).getByText('2005 to 2015')).toBeTruthy()
    fireEvent.click(within(filters).getByRole('button', { name: 'Change in Eligibility Criteria' }))
    expect(onEdit).toHaveBeenCalled()
  })

  it('asks to run again when papers arrived or the filters changed since', () => {
    setup(base({ paperCount: 130, latestDedupeRun: run(), protocol: { ...base().protocol, abstractRequired: false } }))
    expect(screen.getByText(/10 records were fetched after this ran/)).toBeTruthy()
    expect(screen.getByText('Your filters changed after this ran. Run again to apply them.')).toBeTruthy()
  })

  it('confirms before running again once screening has started', async () => {
    api.runDedupeAndFilter.mockResolvedValue(run())
    setup(base({ latestDedupeRun: run(), screeningSummary: { total: 90, pending: 40, included: 20, excluded: 30, needsManualReview: 0, manual: 0 } }))
    fireEvent.click(screen.getByRole('button', { name: /Run again/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/Screening decisions already made are kept/)).toBeTruthy()
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Run again' })) })
    expect(api.runDedupeAndFilter).toHaveBeenCalledTimes(1)
  })
})

describe('review lists', () => {
  it('lists duplicates with the kept copy and lets a title match be overruled, with undo', async () => {
    api.getPapers.mockResolvedValue({ items: [
      paper({ id: 'd1', isDuplicate: true, duplicateReason: 'Title match', duplicateOf: { id: 'k1', title: 'Mobile learning in Kenya.', source: 'PubMed', publicationDate: '2014' } }),
      paper({ id: 'd2', title: 'Same DOI copy', isDuplicate: true, duplicateReason: 'DOI match', duplicateOf: { id: 'k2', title: 'Kept copy', source: 'Scopus', publicationDate: '2013' } }),
    ], total: 2, page: 1, pageSize: 20 })
    api.setKeepSeparate.mockResolvedValue(run({ duplicatesRemovedByTitle: 2, readyForScreeningCount: 91 }))
    setup(base({ latestDedupeRun: run() }))
    await waitFor(() => expect(api.getPapers).toHaveBeenCalledWith('r1', expect.objectContaining({ filter: 'duplicates', page: 1 })))
    const panel = await screen.findByRole('tabpanel')
    const items = await within(panel).findAllByRole('listitem')
    const title = items.find(i => i.textContent!.includes('Mobile learning in Kenya.'))!
    expect(title.textContent).toContain('Near-identical title')
    expect(title.textContent).toContain('(PubMed, 2014)')
    const doi = items.find(i => i.textContent!.includes('Same DOI copy'))!
    expect(within(doi).queryByRole('button', { name: 'Not a duplicate' })).toBeNull()

    fireEvent.click(within(title).getByRole('button', { name: 'Not a duplicate' }))
    await waitFor(() => expect(api.setKeepSeparate).toHaveBeenCalledWith('r1', 'd1', true))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(api.setKeepSeparate).toHaveBeenLastCalledWith('r1', 'd1', false))
  })

  it('opens the matching list from the result, with each reason in words', async () => {
    api.getPapers.mockResolvedValue({ items: [paper({ exclusionReason: 'Abstract fetch failed', isMechanicallyExcluded: true } as Partial<FetchedPaper>)], total: 1, page: 1, pageSize: 20 })
    setup(base({ latestDedupeRun: run() }))
    fireEvent.click(screen.getByRole('button', { name: /Review.*Abstract couldn't be downloaded/ }))
    await waitFor(() => expect(api.getPapers).toHaveBeenLastCalledWith('r1', expect.objectContaining({ filter: 'excluded' })))
    expect(screen.getByRole('tab', { name: /Removed by filters \(12\)/ }).getAttribute('aria-selected')).toBe('true')
    const panel = screen.getByRole('tabpanel')
    expect(await within(panel).findByText("Abstract couldn't be downloaded")).toBeTruthy()
  })
})
