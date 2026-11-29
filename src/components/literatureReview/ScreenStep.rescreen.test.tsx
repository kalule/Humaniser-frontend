// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import type { Review, ScreeningItem, ScreeningList } from '../../lib/literatureReview'

// 397 papers, as in the review this was written for.
const overall = { NotScreened: 0, Included: 61, AwaitingFullText: 0, PotentiallyRelevant: 18, NotRelevant: 310, Excluded: 4, UnableToAssess: 4, Suggested: 0 }
const item = (n: number, extra: Partial<ScreeningItem> = {}): ScreeningItem => ({
  candidateId: `c${n}`, title: `Paper ${n}`, authors: 'Okello, P.', year: '2023', journal: 'J', doi: '', abstract: 'An abstract.', foundVia: ['openalex'],
  state: 'Included', reasonCode: null, reasonLabel: null, explanation: 'Included by you.', studentNote: null, relevanceScore: 70, topicMatchScore: 40,
  evidenceLevel: 'AbstractOnly', hasFullText: false, inPool: false, source: 'openalex', citations: 0, aiVerdict: 'Relevant', aiReason: 'On topic.',
  removedFromReview: false, ...extra,
})
const list = (extra: Partial<ScreeningList> = {}): ScreeningList => ({
  items: [item(1)], totalCount: 61, page: 1, pageSize: 25, stateCounts: overall, overallCounts: overall, screeningStatus: 'Completed', screeningProgressPct: 100,
  canApprove: true, databases: [], bulkScreening: false, matchingIds: null, pendingInclusions: 0, unjudgedByAi: 0, noAbstractToJudge: 0, ...extra,
})

const api = {
  screening: vi.fn(), reasons: vi.fn().mockResolvedValue([]), decide: vi.fn(), extraction: vi.fn().mockResolvedValue({ matrixAvailable: false }),
  sourceCheck: vi.fn().mockResolvedValue({ enabled: false }), approve: vi.fn(), exclusions: vi.fn(), bulkDecide: vi.fn(), undoBulk: vi.fn(), acceptSuggestions: vi.fn(),
}
const researchApi = { startScreening: vi.fn().mockResolvedValue(undefined) }
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
vi.mock('../../api/literatureMatrix', () => ({ literatureMatrixApi: {} }))
vi.mock('../../api/research', () => ({ researchApi }))
const { ScreenStep } = await import('./ScreenStep')

const Where = () => { const l = useLocation(); return <output data-testid="where">{l.search}</output> }
const open = (url = '/app/literature-review/r1?step=screen') => {
  const review = { id: 'r1', researchProjectId: 'p1', sourceCount: 61 } as unknown as Review
  return render(<MemoryRouter initialEntries={[url]}><ScreenStep review={review} onChanged={() => {}} onNext={() => {}} /><Where /></MemoryRouter>)
}
beforeEach(() => { api.screening.mockResolvedValue(list()); researchApi.startScreening.mockResolvedValue(undefined) })
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('papers with no abstract', () => {
  it('says plainly that they need the reviewer, and shows them on request', async () => {
    api.screening.mockResolvedValue(list({ noAbstractToJudge: 4 }))
    open()
    expect(await screen.findByText('4 papers had no abstract and need your decision.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Show them' }))
    await waitFor(() => expect(api.screening).toHaveBeenLastCalledWith('r1', { page: 1, pageSize: 25, state: 'PotentiallyRelevant,UnableToAssess', hasAbstract: false }, expect.anything()))
  })
  it('says nothing when there are none', async () => {
    open()
    await screen.findByText('Paper 1')
    expect(screen.queryByText(/had no abstract/)).toBeNull()
  })
})

describe('Re-screen unjudged papers', () => {
  it('is offered only when some are unjudged, replaces "Run screening again", and says what is and is not touched', async () => {
    api.screening.mockResolvedValue(list({ unjudgedByAi: 3 }))
    open()
    const button = await screen.findByRole('button', { name: 'Re-screen 3 unjudged papers' })
    expect(screen.queryByRole('button', { name: 'Run screening again' })).toBeNull()
    expect(screen.queryByText(/could not be judged\. Papers that could not be screened/)).toBeNull()   // the old, awkward sentence
    expect(screen.getByText('3 papers were not judged: the screening service failed for them.')).toBeTruthy()
    expect(screen.getByText(/Only the papers not yet judged are screened\. Your own decisions are never changed\. Screening uses no credits\./)).toBeTruthy()
    fireEvent.click(button)
    await waitFor(() => expect(researchApi.startScreening).toHaveBeenCalledWith('p1', undefined))   // not the "all" form
  })
  it('is not offered when nothing is unjudged, or while screening is running', async () => {
    open()
    await screen.findByText('Paper 1')
    expect(screen.queryByRole('button', { name: /Re-screen \d+ unjudged/ })).toBeNull()
    cleanup()
    api.screening.mockResolvedValue(list({ screeningStatus: 'Running', screeningProgressPct: 40, unjudgedByAi: 50 }))
    open()
    await screen.findByText(/Screening… 40%/)
    expect(screen.queryByRole('button', { name: /Re-screen/ })).toBeNull()
  })
})

describe('Re-screen all', () => {
  const openMenu = async () => {
    open()
    await screen.findByText('Paper 1')
    fireEvent.click(screen.getByRole('button', { name: /^More/ }))
  }
  it('lives under More, asks first, and says what it replaces and what it keeps', async () => {
    await openMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Re-screen all 397 papers…' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Re-screen all papers' })
    expect(within(dialog).getByText(/Screen all 397 papers again\?.*replaces its earlier verdicts and reasons.*Your own decisions are never changed\. Screening uses no credits\./)).toBeTruthy()
    expect(researchApi.startScreening).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(researchApi.startScreening).not.toHaveBeenCalled()
  })
  it('starts a full re-screen only after the confirmation', async () => {
    await openMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Re-screen all 397 papers…' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Re-screen all 397' }))
    await waitFor(() => expect(researchApi.startScreening).toHaveBeenCalledWith('p1', { all: true }))
  })
  it('is not offered before a first run has finished', async () => {
    api.screening.mockResolvedValue(list({ screeningStatus: 'NotStarted' }))
    open()
    await screen.findByText('Paper 1')
    fireEvent.click(screen.getByRole('button', { name: /^More/ }))
    expect(screen.queryByRole('button', { name: /Re-screen all/ })).toBeNull()
  })
})

describe('Needs full text', () => {
  const awaiting = { ...overall, AwaitingFullText: 2, Included: 59 }
  const ft = (n: number, inPool: boolean) => item(n, { state: 'AwaitingFullText', explanation: 'Included by you; add the full text before relying on it.', inPool })

  it('is tracked above the list, with what happens next, and the papers are one click away', async () => {
    api.screening.mockResolvedValue(list({ overallCounts: awaiting, stateCounts: awaiting }))
    open()
    expect(await screen.findByText('2 papers need full text.')).toBeTruthy()
    expect(screen.getByText(/free open-access copy of each is looked up by its DOI \(no credits\).*upload the PDF.*read from its abstract only, and the draft says so/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Show them' }))
    await waitFor(() => expect(api.screening).toHaveBeenLastCalledWith('r1', { page: 1, pageSize: 25, state: 'AwaitingFullText' }, expect.anything()))
  })

  it('says on each paper what comes next, and takes a paper already in the review to Extract', async () => {
    api.screening.mockResolvedValue(list({ overallCounts: awaiting, stateCounts: awaiting, items: [ft(1, false), ft(2, true)] }))
    open('/app/literature-review/r1?step=screen&state=AwaitingFullText')
    await screen.findByText('Paper 1')
    const waiting = screen.getByText('Paper 1').closest('li') as HTMLElement
    const inReview = screen.getByText('Paper 2').closest('li') as HTMLElement
    expect(within(waiting).getByText(/joins the review when you continue; then look up a free copy or upload the PDF in Extract/)).toBeTruthy()
    expect(within(waiting).queryByRole('button', { name: 'Go to Extract' })).toBeNull()
    expect(within(inReview).getByText(/in the review\. Look up a free copy or upload the PDF in Extract/)).toBeTruthy()
    fireEvent.click(within(inReview).getByRole('button', { name: 'Go to Extract' }))
    await waitFor(() => expect(screen.getByTestId('where').textContent).toContain('sub=extract'))
  })

  it('shows no tracker when no paper needs full text', async () => {
    open()
    await screen.findByText('Paper 1')
    expect(screen.queryByText(/need full text\./)).toBeNull()
  })
})
