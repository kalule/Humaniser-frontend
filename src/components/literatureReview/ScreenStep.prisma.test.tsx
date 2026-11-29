// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Coverage, Review, ScreeningItem, ScreeningList } from '../../lib/literatureReview'

// 420 records identified, 23 duplicates, 397 screened: 61 included, 314 excluded, 22 undecided.
const counts = { NotScreened: 0, Included: 61, AwaitingFullText: 0, PotentiallyRelevant: 18, NotRelevant: 310, Excluded: 4, UnableToAssess: 4, Suggested: 0 }
const item = (n: number, extra: Partial<ScreeningItem> = {}): ScreeningItem => ({
  candidateId: `c${n}`, title: `Paper ${n}`, authors: 'Okello, P.', year: '2023', journal: 'J', doi: '', abstract: 'An abstract.', foundVia: ['openalex'],
  state: 'PotentiallyRelevant', reasonCode: null, reasonLabel: null, explanation: 'Reason.', studentNote: null, relevanceScore: 70, topicMatchScore: 40,
  evidenceLevel: 'AbstractOnly', hasFullText: false, inPool: false, source: 'openalex', citations: 0, aiVerdict: 'Uncertain', aiReason: 'Reason.', removedFromReview: false, ...extra,
})
const list = (c = counts, extra: Partial<ScreeningList> = {}): ScreeningList => ({
  items: [item(1)], totalCount: 22, page: 1, pageSize: 25, stateCounts: c, overallCounts: c, screeningStatus: 'Completed', screeningProgressPct: 100,
  canApprove: true, databases: [], bulkScreening: false, matchingIds: null, pendingInclusions: 5, ...extra,
})
const coverage = (extra: Partial<Coverage> = {}): Coverage => ({
  discoveryStatus: 'Completed', found: 420, unique: 397, duplicates: 23, providers: [
    { id: 'consensus', name: 'Consensus', state: 'Results', count: 148, message: '148 found' },
    { id: 'openalex', name: 'OpenAlex', state: 'Results', count: 272, message: '272 found' },
  ], screeningStatus: 'Completed', stateCounts: counts, excludedByReason: { AI: 310, TOPIC: 4 }, poolSize: 0, poolFullText: 0, poolAbstractOnly: 0,
  poolMetadataOnly: 0, coverageStatus: 'High', dimensionsCoveredPct: 90, uncoveredDimensions: [], yearFrom: null, yearTo: null, ...extra,
} as Coverage)

const api = {
  screening: vi.fn(), coverage: vi.fn(), decide: vi.fn(), approve: vi.fn(),
  reasons: vi.fn().mockResolvedValue([{ code: 'TOPIC', label: 'Not about the topic' }]),
  extraction: vi.fn().mockResolvedValue({ matrixAvailable: false }), sourceCheck: vi.fn().mockResolvedValue({ enabled: false }),
  exclusions: vi.fn(), bulkDecide: vi.fn(), undoBulk: vi.fn(), acceptSuggestions: vi.fn(),
}
const researchApi = { getDiscoveryStatus: vi.fn(), startScreening: vi.fn() }
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
vi.mock('../../api/literatureMatrix', () => ({ literatureMatrixApi: {} }))
vi.mock('../../api/research', () => ({ researchApi }))
const { ScreenStep } = await import('./ScreenStep')

const review = { id: 'r1abcdefgh', researchProjectId: 'p1', sourceCount: 0, revision: 1 } as unknown as Review
const open = () => render(<MemoryRouter initialEntries={['/app/literature-review/r1abcdefgh?step=screen']}><ScreenStep review={review} onChanged={() => {}} onNext={() => {}} /></MemoryRouter>)
const summary = () => screen.findByRole('region', { name: 'Screening summary' })
const stage = (region: HTMLElement, label: string) => (within(region).getByText(label, { selector: 'span' }).closest('span.rounded-md')?.textContent ?? '').replace(label, '')

beforeEach(() => {
  api.screening.mockResolvedValue(list())
  api.coverage.mockResolvedValue(coverage())
  researchApi.getDiscoveryStatus.mockResolvedValue({ run: { startedAt: null, queryCount: 4, candidateCap: 500, databases: {} } })
  api.approve.mockResolvedValue({ addedToPool: 5, excludedForDateRange: 0, poolSize: 5, status: 'Extracting' })
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('the PRISMA-style summary', () => {
  it('shows identified, duplicates removed, screened, excluded and included, and how many are undecided', async () => {
    open()
    const s = await summary()
    expect(['Identified', 'Duplicates removed', 'Screened', 'Excluded', 'Included'].map(l => stage(s, l))).toEqual(['420', '23', '397', '314', '61'])
    expect(within(s).getByText(/of the 397 screened are still undecided/)).toBeTruthy()
    expect(within(s).getByText('22')).toBeTruthy()
    expect(within(s).queryByText(/do not add up/)).toBeNull()
  })

  it('lists the exclusions by reason, with the AI\'s own named as such', async () => {
    open()
    const s = await summary()
    fireEvent.click(within(s).getByText('Excluded by reason'))
    expect(within(s).getByText('Judged not relevant by AI screening')).toBeTruthy()
    expect(within(s).getByText('Not about the topic')).toBeTruthy()
  })

  it('follows the decisions: after one, the included and undecided counts change and the screened count does not', async () => {
    api.decide.mockResolvedValue(item(1, { state: 'Included', explanation: 'Included by you.' }))
    open()
    const s = await summary()
    expect(stage(s, 'Included')).toBe('61')
    api.screening.mockResolvedValue(list({ ...counts, Included: 62, PotentiallyRelevant: 17 }))
    fireEvent.click(within(await screen.findByRole('radiogroup', { name: /Your decision on Paper 1/ })).getByRole('radio', { name: /Include/ }))
    await waitFor(() => expect(stage(screen.getByRole('region', { name: 'Screening summary' }), 'Included')).toBe('62'), { timeout: 3000 })
    const after = screen.getByRole('region', { name: 'Screening summary' })
    expect(stage(after, 'Screened')).toBe('397')
    expect(within(after).getByText('21')).toBeTruthy()
  })

  it('says so, with the arithmetic, when the figures do not add up', async () => {
    api.coverage.mockResolvedValue(coverage({ found: 400, unique: 390 }))
    open()
    expect(await screen.findByText(/These figures do not add up: 400 identified − 10 duplicates = 390, but 397 papers are in screening/)).toBeTruthy()
  })

  it('is absent when there was no search to count (nothing identified), or when the counts cannot be read', async () => {
    api.coverage.mockResolvedValue(coverage({ found: 0, unique: 0 }))
    open()
    await screen.findByText('Paper 1')
    await waitFor(() => expect(api.coverage).toHaveBeenCalled())
    expect(screen.queryByRole('region', { name: 'Screening summary' })).toBeNull()
    cleanup()
    api.coverage.mockRejectedValue(new Error('Network Error'))
    open()
    await screen.findByText('Paper 1')
    expect(screen.queryByRole('region', { name: 'Screening summary' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Add 5 papers and continue/ })).toBeTruthy()   // the step still works without it
  })

  it('exports the counts as a CSV', async () => {
    const blobs: Blob[] = []
    const create = vi.fn((b: Blob) => { blobs.push(b); return 'blob:x' })
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    open()
    fireEvent.click(within(await summary()).getByRole('button', { name: 'Export counts (CSV)' }))
    expect(create).toHaveBeenCalledTimes(1)
    const text = await new Promise<string>(res => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(blobs[0]) })
    expect(text).toContain('"Records identified through database searching","420",""')
    expect(text).toContain('"Duplicate records removed","23",""')
    expect(text).toContain('"  Excluded: Not about the topic","4",""')
    expect(text).toContain('"Records included","61","Includes papers awaiting full text"')
    click.mockRestore()
  })
})

describe('the coverage note', () => {
  it('says what limited the search, specifically, and asks for no tick when the server does not', async () => {
    api.coverage.mockResolvedValue(coverage({ providers: [
      { id: 'consensus', name: 'Consensus', state: 'ProviderUnavailable', count: 0, message: 'Consensus did not respond.' },
      { id: 'openalex', name: 'OpenAlex', state: 'Results', count: 272, message: '272 found' },
    ] }))
    researchApi.getDiscoveryStatus.mockResolvedValue({ run: { startedAt: null, queryCount: 4, candidateCap: 500, databases: { openalex: { limit: 148, calls: 4, callsAtLimit: 3 } } } })
    open()
    expect(await screen.findByText('Consensus did not respond; results were capped at 148 records per search for OpenAlex. The review may miss relevant studies.')).toBeTruthy()
    expect(screen.queryByText(/I understand/)).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect((screen.getByRole('button', { name: 'Add 5 papers and continue' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('is gone entirely when nothing limited the search: no note, no generic tick-box', async () => {
    open()
    await summary()
    expect(screen.queryByText(/may miss relevant studies/)).toBeNull()
    expect(screen.queryByText(/I understand that if the search coverage is limited/)).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('asks for a tick, in specific words, only when the coverage is rated Low, and holds the button until it is given', async () => {
    api.coverage.mockResolvedValue(coverage({ coverageStatus: 'Low', dimensionsCoveredPct: 25, uncoveredDimensions: ['Setting', 'Outcome'] }))
    open()
    const box = await screen.findByRole('checkbox', { name: "I understand the review may miss relevant studies: only 25% of the topic's dimensions have papers (none yet for Setting and Outcome)." })
    const primary = screen.getByRole('button', { name: 'Add 5 papers and continue' }) as HTMLButtonElement
    expect(primary.disabled).toBe(true)
    expect(within(screen.getByTestId('step-footer')).getByText('Tick the box above before adding papers.')).toBeTruthy()
    fireEvent.click(box)
    await waitFor(() => expect(primary.disabled).toBe(false))
    fireEvent.click(primary)
    await waitFor(() => expect(api.approve).toHaveBeenCalledWith('r1abcdefgh', true, false))
  })

  it('sends no acknowledgement when none was asked for', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Add 5 papers and continue' }))
    await waitFor(() => expect(api.approve).toHaveBeenCalledWith('r1abcdefgh', false, false))
  })

  it('shows the tick, not an error, when the server asks for it though the coverage could not be read', async () => {
    api.coverage.mockRejectedValue(new Error('Network Error'))
    api.approve.mockRejectedValueOnce(new Error('Evidence coverage is limited — acknowledge the limitation to proceed, or return to discovery / switch to Hybrid.'))
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Add 5 papers and continue' }))
    const box = await screen.findByRole('checkbox', { name: /I understand that the search coverage is limited/ })
    expect(screen.queryByText(/Evidence coverage is limited/)).toBeNull()   // not left as a raw error
    fireEvent.click(box)
    fireEvent.click(screen.getByRole('button', { name: 'Add 5 papers and continue' }))
    await waitFor(() => expect(api.approve).toHaveBeenLastCalledWith('r1abcdefgh', true, false))
  })
})
