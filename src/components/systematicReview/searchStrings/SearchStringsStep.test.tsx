// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import toast, { Toaster } from 'react-hot-toast'
import type { SearchStringItem, SystematicReviewDetail } from '../../../types/systematicReview'
import { makeCriterion, makeDetail } from '../testFixtures'

const api = vi.hoisted(() => ({
  generateSearchStrings: vi.fn(),
  createSearchString: vi.fn(),
  deleteSearchString: vi.fn(),
  updateSearchString: vi.fn(),
  addSearchTerm: vi.fn(),
  removeSearchTerm: vi.fn(),
  previewSearchCount: vi.fn(),
  getSearchStringHistory: vi.fn(),
  getProtocolAmendments: vi.fn(),
}))
vi.mock('../../../api/systematicReview', () => ({ systematicReviewApi: api }))

import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { SearchStringsStep } from './SearchStringsStep'

const generated = '(undergraduate* OR "university students") AND ("mobile learning" OR m-learning)'
let seq = 0
const str = (over: Partial<SearchStringItem> = {}): SearchStringItem =>
  ({ id: `s${++seq}`, terms: [], queryText: generated, isUserEdited: false, isValid: true, sortOrder: seq, createdAt: '2026-11-29T00:00:00Z', ...over })

function Harness() {
  const d = useSystematicReviewStore(s => s.details.r1)
  return <><SearchStringsStep detail={d} onEditCriteria={() => {}} /><Toaster /></>
}
function setup(detail: SystematicReviewDetail) {
  useSystematicReviewStore.setState({ details: { r1: detail } })
  return render(<Harness />)
}
const purple = () => screen.getAllByRole('button').filter(b => b.className.split(/\s+/).includes('bg-purple-accent'))
const current = () => useSystematicReviewStore.getState().details.r1.searchStrings

beforeEach(() => {
  vi.clearAllMocks()
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
  api.getSearchStringHistory.mockResolvedValue([])
  api.getProtocolAmendments.mockResolvedValue([])
  api.createSearchString.mockImplementation(async () => str({ queryText: '' }))
  api.updateSearchString.mockImplementation(async (_r: string, id: string, queryText: string) => ({ ...(current().find(s => s.id === id) ?? str({ id })), queryText, isUserEdited: true }))
  api.deleteSearchString.mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); toast.remove() })

const withCriteria = (over: Partial<SystematicReviewDetail> = {}) => makeDetail({
  criteria: [makeCriterion({ type: 'Population', include: 'Undergraduate students\nUniversity students' }), makeCriterion({ type: 'StudyDesign', name: 'Study Design', searchStringUse: 'ScreeningOnly' })],
  protocol: { ...makeDetail().protocol, databasesSearched: ['OpenAlex', 'Semantic Scholar'] },
  ...over,
})

describe('first run', () => {
  it('offers one primary action, shows which criteria shape the search, and drafts searches', async () => {
    api.generateSearchStrings.mockResolvedValue({ strings: [str(), str()], usedFallback: false })
    setup(withCriteria())
    expect(screen.getByText(/Undergraduate students · University students/)).toBeTruthy()
    expect(screen.getByText(/Not searched \(screening only\): Study Design/)).toBeTruthy()
    expect(purple().map(b => b.textContent)).toEqual(['Draft searches from your criteria'])
    fireEvent.click(screen.getByRole('button', { name: 'Draft searches from your criteria' }))
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2))
    expect(api.generateSearchStrings).toHaveBeenCalledWith('r1', null)
    expect(screen.queryByRole('button', { name: 'Draft searches from your criteria' })).toBeNull()
  })

  it('says so when the AI draft failed and a basic search was used instead', async () => {
    api.generateSearchStrings.mockResolvedValue({ strings: [str({ queryText: 'Population AND Intervention' })], usedFallback: true })
    setup(withCriteria())
    fireEvent.click(screen.getByRole('button', { name: 'Draft searches from your criteria' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Couldn't draft searches with AI/)
  })
})

describe('regenerate', () => {
  it('names the hand-edited searches it replaces, and Undo puts the old ones back', async () => {
    const a = str({ isUserEdited: true, queryText: '(a) AND (b)' }); const b = str()
    api.generateSearchStrings.mockResolvedValue({ strings: [str({ queryText: '(x) AND (y)' })], usedFallback: false })
    setup(withCriteria({ searchStrings: [a, b] }))
    fireEvent.click(screen.getByRole('button', { name: /Regenerate/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Search 1')).toBeTruthy()
    expect(within(dialog).getByText(/kept under Earlier searches/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: /Replace all searches/ }))
    await waitFor(() => expect(current()).toHaveLength(1))

    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(api.updateSearchString).toHaveBeenCalledTimes(2))
    expect(api.deleteSearchString).toHaveBeenCalledTimes(1)
    expect(api.updateSearchString.mock.calls.map(c => c[2])).toEqual(['(a) AND (b)', generated])
  })
})

describe('search card', () => {
  it('edits by concept, saves the composed query, and never uses the old add-term endpoint', async () => {
    const s = str()
    setup(withCriteria({ searchStrings: [s] }))
    const card = screen.getByRole('article', { name: 'Search 1' })
    expect(within(card).getByText('AI draft')).toBeTruthy()
    fireEvent.click(within(card).getByRole('button', { name: /Search 1/, expanded: false }))
    const pop = within(card).getByLabelText('Population: any of these terms')
    fireEvent.change(pop, { target: { value: 'postgraduate*' } })
    fireEvent.keyDown(pop, { key: 'Enter' })
    await waitFor(() => expect(api.updateSearchString).toHaveBeenCalledWith('r1', s.id,
      '(undergraduate* OR "university students" OR postgraduate*) AND ("mobile learning" OR m-learning)', null))
    expect(api.addSearchTerm).not.toHaveBeenCalled()
  })

  it('falls back to text editing for searches the concept editor cannot represent, and says why', () => {
    setup(withCriteria({ searchStrings: [str({ queryText: '(a OR b) AND NOT (c)' })] }))
    const card = screen.getByRole('article', { name: 'Search 1' })
    fireEvent.click(within(card).getByRole('button', { name: /Search 1/, expanded: false }))
    expect((within(card).getByRole('textbox', { name: 'Query text' }) as HTMLTextAreaElement).value).toBe('(a OR b) AND NOT (c)')
    expect(within(card).getByText(/It uses NOT/)).toBeTruthy()
    expect((within(card).getByRole('radio', { name: 'Concepts' }) as HTMLInputElement).disabled).toBe(true)
  })

  it('flags errors in words and explains how each chosen database reads the search', () => {
    setup(withCriteria({ searchStrings: [str({ queryText: '(a OR b AND c' })] }))
    const card = screen.getByRole('article', { name: 'Search 1' })
    expect(within(card).getByText('Needs fixing')).toBeTruthy()
    fireEvent.click(within(card).getByRole('button', { name: /Search 1/, expanded: false }))
    expect(within(card).getByText('The brackets do not match.')).toBeTruthy()
    expect(within(card).getByText(/AND, OR and NOT using its bulk search/)).toBeTruthy()
    expect(within(card).queryByText(/PubMed/)).toBeNull()
  })

  it('counts results for free where a database can, and says where it cannot', async () => {
    api.previewSearchCount.mockResolvedValue([
      { source: 'OpenAlex', count: 2480, capped: false, note: null },
      { source: 'Semantic Scholar', count: null, capped: false, note: "This database can't report a count before fetching." },
    ])
    setup(withCriteria({ searchStrings: [str()] }))
    const card = screen.getByRole('article', { name: 'Search 1' })
    fireEvent.click(within(card).getByRole('button', { name: /Search 1/, expanded: false }))
    fireEvent.click(within(card).getByRole('button', { name: 'Count results' }))
    // No cap (reviewer finding A1): the count is what a fetch brings in, with nothing cut off.
    expect(await within(card).findByText(/^2\D?480 records$/)).toBeTruthy()
    expect(within(card).getByText(/Fetch retrieves every matching record from each database/)).toBeTruthy()
    expect(within(card).getByText("This database can't report a count before fetching.")).toBeTruthy()
  })

  it('confirms a delete and can undo it', async () => {
    const s = str()
    setup(withCriteria({ searchStrings: [s] }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Search 1' }))
    await act(async () => { fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete Search 1' })) })
    expect(api.deleteSearchString).toHaveBeenCalledWith('r1', s.id, null)
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(api.updateSearchString).toHaveBeenCalledWith('r1', expect.any(String), generated, null))
  })
})

describe('history and lock', () => {
  it('restores an earlier search as a new one', async () => {
    api.getSearchStringHistory.mockResolvedValue([{ id: 'h1', queryText: '(old) AND (search)', terms: [], fetchedPaperCount: 37, archivedAt: '2026-11-20T00:00:00Z' }])
    setup(withCriteria({ searchStrings: [str()] }))
    fireEvent.click(await screen.findByRole('button', { name: /Earlier searches \(1\)/ }))
    expect(screen.getByText(/37 papers fetched with it/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Restore as a new search' }))
    await waitFor(() => expect(api.updateSearchString).toHaveBeenCalledWith('r1', expect.any(String), '(old) AND (search)', null))
  })

  it('is read-only when locked, and an amendment sends its reason', async () => {
    const s = str()
    setup(withCriteria({ searchStrings: [s], protocol: { ...withCriteria().protocol, lockedAt: '2026-11-10T00:00:00Z' } }))
    expect(screen.queryByRole('button', { name: 'Delete Search 1' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Regenerate/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Amend protocol' }))
    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('Reason for the amendment'), { target: { value: 'Add m-learning spelling' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Start amending' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Search 1' }))
    await act(async () => { fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete Search 1' })) })
    expect(api.deleteSearchString).toHaveBeenCalledWith('r1', s.id, 'Add m-learning spelling')
  })
})
