// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Review, ScreeningItem, ScreeningList } from '../../lib/literatureReview'

const item = (n: number, extra: Partial<ScreeningItem> = {}): ScreeningItem => ({
  candidateId: `c${n}`, title: `Paper ${n}`, authors: 'Okello, P.', year: '2023', journal: 'J', doi: '', abstract: 'An abstract.', foundVia: ['openalex'],
  state: 'Included', reasonCode: null, reasonLabel: null, explanation: `Reason ${n}.`, studentNote: null, relevanceScore: 70, topicMatchScore: 40,
  evidenceLevel: 'AbstractOnly', hasFullText: false, inPool: false, source: 'openalex', citations: 0, aiVerdict: 'Relevant', aiReason: `Reason ${n}.`,
  removedFromReview: false, ...extra,
})

// 397 papers, as in the review this was written for: 61 + 310 + 4 + 22.
const overall = { NotScreened: 0, Included: 61, AwaitingFullText: 0, PotentiallyRelevant: 18, NotRelevant: 310, Excluded: 4, UnableToAssess: 4, Suggested: 0 }
const base = (extra: Partial<ScreeningList> = {}): ScreeningList => ({
  items: [item(1)], totalCount: 61, page: 1, pageSize: 25, stateCounts: overall, overallCounts: overall,
  screeningStatus: 'Completed', screeningProgressPct: 100, canApprove: true, databases: ['openalex'], bulkScreening: false, matchingIds: null, ...extra,
})

const api = {
  screening: vi.fn(),
  reasons: vi.fn().mockResolvedValue([]),
  bulkDecide: vi.fn(), undoBulk: vi.fn(), acceptSuggestions: vi.fn().mockResolvedValue({ batchId: 'b1', changed: 1, unchanged: 0, leftReview: 0, returnedToReview: 0 }),
  extraction: vi.fn().mockResolvedValue({ matrixAvailable: false }),
  decide: vi.fn(), approve: vi.fn(), exclusions: vi.fn(),
  sourceCheck: vi.fn().mockResolvedValue({ enabled: false }),
}
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
vi.mock('../../api/literatureMatrix', () => ({ literatureMatrixApi: {} }))
vi.mock('../../api/research', () => ({ researchApi: {} }))

const { ScreenStep } = await import('./ScreenStep')
afterEach(() => { cleanup(); vi.clearAllMocks() })
const review = { id: 'r1', researchProjectId: 'p1', sourceCount: 61 } as unknown as Review
const renderStep = (url = '/app/literature-review/r1?step=screen') =>
  render(<MemoryRouter initialEntries={[url]}><ScreenStep review={review} onChanged={() => {}} onNext={() => {}} /></MemoryRouter>)

const segment = (name: RegExp) => within(screen.getByRole('navigation', { name: 'Papers by status' })).getByRole('button', { name })

describe('status segments are the navigation', () => {
  it('adds up to the whole review, replaces the old dropdown and chips, and has no Selected counter', async () => {
    api.screening.mockResolvedValue(base())
    renderStep()
    await screen.findByText('Paper 1')
    const counts = Object.fromEntries(['Needs decision', 'Included', 'Excluded'].map(l => [l, Number(segment(new RegExp(`^${l}`)).textContent!.replace(/\D/g, ''))]))
    expect(counts).toEqual({ 'Needs decision': 22, Included: 61, Excluded: 314 })
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(397)   // nothing is left out of the row
    expect(screen.queryByText('Selected')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Show papers by state' })).toBeNull()
    expect(screen.queryByText('Needs a decision first')).toBeNull()   // the sort lives under Filters now
  })

  it('shows one segment on a click, puts it in the URL query, and shows everything again on a second click', async () => {
    api.screening.mockResolvedValue(base())
    renderStep()
    await screen.findByText('Paper 1')
    fireEvent.click(segment(/^Needs decision/))
    await waitFor(() => expect(api.screening).toHaveBeenLastCalledWith('r1', { page: 1, pageSize: 25, state: 'PotentiallyRelevant,UnableToAssess' }, expect.anything()))
    expect(segment(/^Needs decision/).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(segment(/^Needs decision/))
    await waitFor(() => expect(api.screening).toHaveBeenLastCalledWith('r1', { page: 1, pageSize: 25 }, expect.anything()))
  })
})

describe('"Showing X of Y"', () => {
  it('says how many papers a pre-applied filter leaves, and each chip takes its filter off', async () => {
    api.screening.mockResolvedValue(base({ totalCount: 62 }))
    renderStep('/app/literature-review/r1?step=screen&from=2020&abstract=yes&verdict=Relevant')
    await screen.findByText('Paper 1')
    expect(screen.getByText('Showing 62 of 397')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove filter: From 2020' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove filter: Has an abstract' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove filter: AI verdict: Relevant' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter: From 2020' }))
    await waitFor(() => expect(api.screening).toHaveBeenLastCalledWith('r1', { page: 1, pageSize: 25, hasAbstract: true, verdict: 'Relevant' }, expect.anything()))
  })

  it('shows nothing when nothing narrows the list', async () => {
    api.screening.mockResolvedValue(base())
    renderStep()
    await screen.findByText('Paper 1')
    expect(screen.queryByText(/^Showing /)).toBeNull()
  })
})

describe('the Excluded view', () => {
  const excluded = (n: number, extra: Partial<ScreeningItem> = {}) => item(n, { state: 'NotRelevant', explanation: `The AI: not about leadership ${n}.`, aiVerdict: 'Excluded', ...extra })

  it('lists excluded papers with their reason, restores one by including it, and offers the CSV under More', async () => {
    api.screening.mockResolvedValue(base({ items: [excluded(1), excluded(2, { state: 'Excluded', reasonLabel: 'Wrong population', explanation: 'Wrong population' })], totalCount: 314 }))
    api.decide.mockResolvedValue(item(1, { state: 'Included', explanation: 'Included by you.' }))
    renderStep('/app/literature-review/r1?step=screen&state=Excluded,NotRelevant')
    expect(await screen.findByText(/The AI: not about leadership 1\./)).toBeTruthy()
    expect(screen.getByText(/Wrong population/)).toBeTruthy()
    expect(screen.getByText(/These 314 papers are not in your review/)).toBeTruthy()

    const row = screen.getByText('Paper 1').closest('li')!
    fireEvent.click(within(row).getByRole('radio', { name: /Restore/ }))
    await waitFor(() => expect(api.decide).toHaveBeenCalledWith('r1', 'c1', { decision: 'include', reasonCode: undefined }))

    expect(screen.queryByRole('button', { name: /Excluded records with reasons/ })).toBeNull()   // not on the page: it is under More
    fireEvent.click(screen.getByRole('button', { name: /^More/ }))
    expect(screen.getByRole('button', { name: /Excluded records with reasons \(CSV\)/ })).toBeTruthy()
  })

  it('picks a random sample of 20 across every page of exclusions', async () => {
    const all = Array.from({ length: 335 }, (_, i) => excluded(i + 1))
    api.screening.mockImplementation(async (_id: string, q: { state?: string; page?: number; pageSize?: number }) => {
      if (q.state !== 'Excluded,NotRelevant') return base({ items: all.slice(0, 25), totalCount: 335 })
      const size = q.pageSize ?? 25
      const start = ((q.page ?? 1) - 1) * size
      return base({ items: all.slice(start, start + size), totalCount: 335 })
    })
    renderStep('/app/literature-review/r1?step=screen&state=Excluded,NotRelevant')
    fireEvent.click(await screen.findByRole('button', { name: 'Review a random sample of 20 exclusions' }))
    expect(await screen.findByText(/A random sample of 20 of the 335 excluded papers/)).toBeTruthy()
    expect(screen.getAllByRole('listitem').filter(li => li.textContent?.includes('The AI: not about leadership')).length).toBe(20)
    // It asked for every page (335 papers at 200 a page), so the sample is fair across all of them.
    const pages = api.screening.mock.calls.filter(c => c[1].state === 'Excluded,NotRelevant' && c[1].pageSize === 200).map(c => c[1].page)
    expect(pages).toEqual([1, 2])
    fireEvent.click(screen.getByRole('button', { name: 'Back to the list' }))
    expect(screen.queryByText(/A random sample of/)).toBeNull()
  })
})

describe('strong and partial suggestions', () => {
  const suggestions = (strong: number, partial: number) => {
    const counts = { ...overall, Suggested: strong + partial }
    return base({
      aiSuggestions: true, strongSuggestions: strong, stateCounts: counts, overallCounts: counts, totalCount: strong + partial,
      items: [
        ...Array.from({ length: strong }, (_, i) => item(i + 1, { state: 'Suggested', strength: 'Strong', relevanceScore: 92 })),
        ...Array.from({ length: partial }, (_, i) => item(100 + i, { state: 'Suggested', strength: 'Partial', explanation: 'Relevant even though the location is not South Africa.' })),
      ],
    })
  }

  it('labels each suggestion with text (not colour alone) and says why a partial one is partial', async () => {
    api.screening.mockResolvedValue(suggestions(1, 1))
    renderStep()
    expect(await screen.findByText('✓ Strong suggestion')).toBeTruthy()
    expect(screen.getByText('◐ Partial match')).toBeTruthy()
    expect(screen.getByText(/Only a partial match: read the AI's reason before including it\./)).toBeTruthy()
    expect(screen.getByText(/even though the location is not South Africa/)).toBeTruthy()
  })

  it('includes only the strong suggestions by default', async () => {
    api.screening.mockResolvedValue(suggestions(3, 9))
    renderStep()
    expect(await screen.findByText(/The AI suggests 12 papers: 3 strong, 9 partial/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Include 3 strong suggestions' }))
    await waitFor(() => expect(api.acceptSuggestions).toHaveBeenCalledWith('r1', true))
  })

  it('asks before including everything, naming how many are only partial, and Cancel does nothing', async () => {
    api.screening.mockResolvedValue(suggestions(3, 9))
    renderStep()
    fireEvent.click(await screen.findByRole('button', { name: 'Include all 12' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Include all suggestions' })
    expect(within(dialog).getByText(/9 of the 12 are only a partial match/)).toBeTruthy()
    expect(api.acceptSuggestions).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(api.acceptSuggestions).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Include all 12' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Include all 12' }))
    await waitFor(() => expect(api.acceptSuggestions).toHaveBeenCalledWith('r1', false))
  })

  it('includes all straight away when every suggestion is strong (nothing to warn about)', async () => {
    api.screening.mockResolvedValue(suggestions(2, 0))
    renderStep()
    fireEvent.click(await screen.findByRole('button', { name: 'Include all 2' }))
    await waitFor(() => expect(api.acceptSuggestions).toHaveBeenCalledWith('r1', false))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})
