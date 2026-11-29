// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Review, ScreeningItem, ScreeningList } from '../../lib/literatureReview'

const item = (n: number, extra: Partial<ScreeningItem> = {}): ScreeningItem => ({
  candidateId: `c${n}`, title: `Paper ${n}`, authors: 'Okello, P.', year: '2023', journal: 'J', doi: '', abstract: `Abstract of paper ${n} on leadership.`, foundVia: ['openalex'],
  state: 'PotentiallyRelevant', reasonCode: null, reasonLabel: null, explanation: `Reason ${n}.`, studentNote: null, relevanceScore: 70, topicMatchScore: 40,
  evidenceLevel: 'AbstractOnly', hasFullText: false, inPool: false, source: 'openalex', citations: 0, aiVerdict: 'Uncertain', aiReason: `Reason ${n}.`,
  removedFromReview: false, ...extra,
})
const counts = { NotScreened: 0, Included: 0, AwaitingFullText: 0, PotentiallyRelevant: 3, NotRelevant: 0, Excluded: 0, UnableToAssess: 0, Suggested: 0 }
const list = (items: ScreeningItem[]): ScreeningList => ({
  items, totalCount: items.length, page: 1, pageSize: 25, stateCounts: counts, overallCounts: counts, screeningStatus: 'Completed', screeningProgressPct: 100,
  canApprove: true, databases: [], bulkScreening: false, matchingIds: null, pendingInclusions: 0,
})
const decidedItem = (n: number, state: ScreeningItem['state'], explanation: string, reasonCode: string | null = null, reasonLabel: string | null = null) =>
  item(n, { state, explanation, reasonCode, reasonLabel })

const api = {
  screening: vi.fn(), decide: vi.fn(),
  reasons: vi.fn().mockResolvedValue([{ code: 'TOPIC', label: 'Not about the topic' }, { code: 'NEEDS_FULLTEXT', label: 'Need full text' }]),
  extraction: vi.fn().mockResolvedValue({ matrixAvailable: false }), sourceCheck: vi.fn().mockResolvedValue({ enabled: false }),
  approve: vi.fn(), exclusions: vi.fn(), bulkDecide: vi.fn(), undoBulk: vi.fn(), acceptSuggestions: vi.fn(),
}
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
vi.mock('../../api/literatureMatrix', () => ({ literatureMatrixApi: {} }))
vi.mock('../../api/research', () => ({ researchApi: {} }))
const { ScreenStep } = await import('./ScreenStep')

const review = { id: 'r1', researchProjectId: 'p1', sourceCount: 0 } as unknown as Review
const open = (url = '/app/literature-review/r1?step=screen') =>
  render(<MemoryRouter initialEntries={[url]}><ScreenStep review={review} onChanged={() => {}} onNext={() => {}} /></MemoryRouter>)
const press = (key: string, init: KeyboardEventInit = {}, target: Element = document.body) => fireEvent.keyDown(target, { key, ...init })
const row = (n: number) => screen.getByText(`Paper ${n}`, { selector: 'p' }).closest('li') as HTMLElement
const focused = () => document.querySelector('li[aria-current="true"]')?.getAttribute('data-candidate')

beforeEach(() => {
  api.screening.mockResolvedValue(list([item(1), item(2), item(3)]))
  api.decide.mockImplementation(async (_r: string, id: string, body: { decision: string; reasonCode?: string }) => {
    const n = Number(id.slice(1))
    if (body.decision === 'undo') return item(n)
    if (body.decision === 'exclude') return decidedItem(n, 'Excluded', 'Not about the topic', body.reasonCode ?? null, 'Not about the topic')
    return body.reasonCode === 'NEEDS_FULLTEXT'
      ? decidedItem(n, 'AwaitingFullText', 'Included by you; add the full text before relying on it.')
      : decidedItem(n, 'Included', 'Included by you.')
  })
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('decision control', () => {
  it('is a radiogroup of Include, Needs full text and Exclude, with nothing chosen on an undecided paper', async () => {
    open()
    await screen.findByText('Paper 1')
    const group = within(row(1)).getByRole('radiogroup', { name: 'Your decision on Paper 1' })
    const radios = within(group).getAllByRole('radio')
    expect(radios.map(r => r.textContent?.replace(/[●○]/g, '').trim())).toEqual(['Include', 'Needs full text', 'Exclude'])
    expect(radios.map(r => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false'])
    expect(within(row(1)).queryByRole('button', { name: 'Undo my decision' })).toBeNull()
  })

  it('shows the current decision, as text and a dot and not colour alone, with Undo beside it', async () => {
    api.screening.mockResolvedValue(list([decidedItem(1, 'Included', 'Included by you.'), decidedItem(2, 'AwaitingFullText', 'Included by you; add the full text before relying on it.'), decidedItem(3, 'Excluded', 'Not about the topic', 'TOPIC', 'Not about the topic')]))
    open()
    await screen.findByText('Paper 1')
    const checked = (n: number) => within(row(n)).getAllByRole('radio').find(r => r.getAttribute('aria-checked') === 'true')
    expect(checked(1)?.textContent).toContain('Include')
    expect(checked(1)?.textContent).toContain('●')
    expect(checked(2)?.textContent).toContain('Needs full text')
    expect(checked(3)?.textContent).toContain('Exclude')
    for (const n of [1, 2, 3]) expect(within(row(n)).getByRole('button', { name: 'Undo my decision' })).toBeTruthy()
  })

  it('does not show a choice the reviewer did not make (an AI "included" is not their decision)', async () => {
    api.screening.mockResolvedValue(list([item(1, { state: 'Included', explanation: 'On the question.' })]))
    open()
    await screen.findByText('Paper 1')
    expect(within(row(1)).getAllByRole('radio').every(r => r.getAttribute('aria-checked') === 'false')).toBe(true)
  })

  it('saves Include and Needs full text on a click, and asks for a reason before Exclude', async () => {
    open()
    await screen.findByText('Paper 1')
    fireEvent.click(within(row(1)).getByRole('radio', { name: /^○?\s*Include/ }))
    await waitFor(() => expect(api.decide).toHaveBeenLastCalledWith('r1', 'c1', { decision: 'include', reasonCode: undefined }))
    fireEvent.click(within(row(2)).getByRole('radio', { name: /Needs full text/ }))
    await waitFor(() => expect(api.decide).toHaveBeenLastCalledWith('r1', 'c2', { decision: 'include', reasonCode: 'NEEDS_FULLTEXT' }))

    fireEvent.click(within(row(3)).getByRole('radio', { name: /Exclude/ }))
    expect(api.decide).toHaveBeenCalledTimes(2)   // not yet: it needs a reason
    fireEvent.change(within(row(3)).getByLabelText('Why exclude it?'), { target: { value: 'TOPIC' } })
    await waitFor(() => expect(api.decide).toHaveBeenLastCalledWith('r1', 'c3', { decision: 'exclude', reasonCode: 'TOPIC' }))
  })

  it('moves between its options with the arrow keys without saving anything, and has one tab stop', async () => {
    open()
    await screen.findByText('Paper 1')
    const radios = within(row(1)).getAllByRole('radio')
    expect(radios.map(r => r.tabIndex)).toEqual([0, -1, -1])
    radios[0].focus()
    fireEvent.keyDown(radios[0], { key: 'ArrowRight' })
    expect(document.activeElement).toBe(radios[1])
    fireEvent.keyDown(radios[1], { key: 'End' })
    expect(document.activeElement).toBe(radios[2])
    expect(api.decide).not.toHaveBeenCalled()
  })
})

describe('keyboard shortcuts', () => {
  it('shows a visible hint with every key', async () => {
    open()
    await screen.findByText('Paper 1')
    const hint = screen.getByText('Keyboard').closest('p') as HTMLElement
    for (const k of ['I', 'F', 'E', 'U', 'J', 'K', 'Space']) expect(within(hint).getByText(k)).toBeTruthy()
  })

  it('acts on the focused paper: I includes it, and focus advances to the next one', async () => {
    open()
    await screen.findByText('Paper 1')
    expect(focused()).toBe('c1')   // the first paper is the one the shortcuts act on until J or K moves it
    press('i')
    await waitFor(() => expect(api.decide).toHaveBeenCalledWith('r1', 'c1', { decision: 'include', reasonCode: undefined }))
    await waitFor(() => expect(focused()).toBe('c2'))
    expect(await screen.findByText('Included Paper 1. Next: Paper 2.')).toBeTruthy()   // said aloud, politely
  })

  it('F marks the focused paper as needing full text', async () => {
    open()
    await screen.findByText('Paper 1')
    press('j')
    expect(focused()).toBe('c2')
    press('F')
    await waitFor(() => expect(api.decide).toHaveBeenCalledWith('r1', 'c2', { decision: 'include', reasonCode: 'NEEDS_FULLTEXT' }))
    expect(await screen.findByText('Marked as needing full text: Paper 2. Next: Paper 3.')).toBeTruthy()
  })

  it('E opens the reason for the focused paper, and choosing one excludes it and advances', async () => {
    open()
    await screen.findByText('Paper 1')
    press('e')
    const select = await within(row(1)).findByLabelText('Why exclude it?')
    await waitFor(() => expect(document.activeElement).toBe(select))   // ready for the arrow keys
    expect(api.decide).not.toHaveBeenCalled()
    fireEvent.change(select, { target: { value: 'TOPIC' } })
    await waitFor(() => expect(api.decide).toHaveBeenCalledWith('r1', 'c1', { decision: 'exclude', reasonCode: 'TOPIC' }))
    await waitFor(() => expect(focused()).toBe('c2'))
    expect(within(row(2)).queryByLabelText('Why exclude it?')).toBeNull()
  })

  it('J and K move through the list and stop at either end', async () => {
    open()
    await screen.findByText('Paper 1')
    press('k'); expect(focused()).toBe('c1')
    press('j'); press('j'); expect(focused()).toBe('c3')
    press('j'); expect(focused()).toBe('c3')
    press('k'); expect(focused()).toBe('c2')
  })

  it('clicking inside a paper makes it the one the shortcuts act on', async () => {
    open()
    await screen.findByText('Paper 3')
    fireEvent.click(within(row(3)).getByRole('radiogroup'))
    expect(focused()).toBe('c3')
    press('i')
    await waitFor(() => expect(api.decide).toHaveBeenCalledWith('r1', 'c3', { decision: 'include', reasonCode: undefined }))
  })

  it('Space and A open and close the focused abstract', async () => {
    open()
    await screen.findByText('Paper 1')
    expect(screen.queryByText(/Abstract of paper 1/)).toBeNull()
    press(' ')
    expect(await screen.findByText(/Abstract of paper 1/)).toBeTruthy()
    press('a')
    await waitFor(() => expect(screen.queryByText(/Abstract of paper 1/)).toBeNull())
  })

  it('leaves Space alone on a button (where it means "press it")', async () => {
    open()
    await screen.findByText('Paper 1')
    press(' ', {}, within(row(1)).getByRole('button', { name: 'Abstract' }))
    expect(screen.queryByText(/Abstract of paper 1/)).toBeNull()   // the shortcut did not also fire
  })

  it('is ignored while typing in a field, with a modifier, or on a held key', async () => {
    open()
    await screen.findByText('Paper 1')
    const search = screen.getByLabelText(/Search titles, authors/)
    press('i', {}, search)
    press('e', {}, search)
    press('i', { ctrlKey: true })
    press('i', { metaKey: true })
    press('i', { repeat: true })
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    press('i', {}, screen.getByLabelText('From year'))
    press('i', {}, screen.getByLabelText('Sort'))   // a select
    expect(api.decide).not.toHaveBeenCalled()
    expect(within(row(1)).queryByLabelText('Why exclude it?')).toBeNull()
  })

  it('is ignored while a dialog is open', async () => {
    open()
    await screen.findByText('Paper 1')
    const modal = document.createElement('div')
    modal.setAttribute('aria-modal', 'true')
    document.body.appendChild(modal)
    press('i')
    expect(api.decide).not.toHaveBeenCalled()
    modal.remove()
  })

  it('U undoes the last decision, even when the focus has moved on, and says so', async () => {
    open()
    await screen.findByText('Paper 1')
    press('i')
    await waitFor(() => expect(focused()).toBe('c2'))
    press('j')
    press('u')
    await waitFor(() => expect(api.decide).toHaveBeenLastCalledWith('r1', 'c1', { decision: 'undo' }))
    expect(await screen.findByText('Undid your decision on Paper 1.')).toBeTruthy()
    await waitFor(() => expect(focused()).toBe('c1'))
    // Undo takes back one decision at a time, newest first.
    press('i')
    await waitFor(() => expect(api.decide).toHaveBeenLastCalledWith('r1', 'c1', { decision: 'include', reasonCode: undefined }))
  })

  it('U with nothing decided in this session undoes the focused paper\'s own earlier decision, or does nothing', async () => {
    api.screening.mockResolvedValue(list([decidedItem(1, 'Included', 'Included by you.'), item(2)]))
    open()
    await screen.findByText('Paper 1')
    press('u')
    await waitFor(() => expect(api.decide).toHaveBeenCalledWith('r1', 'c1', { decision: 'undo' }))
    api.decide.mockClear()
    press('j')
    press('u')   // Paper 2 has no decision of the reviewer's
    expect(api.decide).not.toHaveBeenCalled()
  })

  it('does nothing on an empty list', async () => {
    api.screening.mockResolvedValue(list([]))
    open()
    await screen.findByText(/No papers match/)
    press('i'); press('j'); press('u')
    expect(api.decide).not.toHaveBeenCalled()
  })

  it('reports a failed decision and keeps focus where it was', async () => {
    api.decide.mockRejectedValueOnce(new Error('Network Error'))
    open()
    await screen.findByText('Paper 1')
    press('i')
    expect(await screen.findByText(/Your decision could not be saved/)).toBeTruthy()
    expect(focused()).toBe('c1')
  })
})

describe('faster triage', () => {
  it('expands and collapses every abstract at once', async () => {
    open()
    await screen.findByText('Paper 1')
    fireEvent.click(screen.getByRole('button', { name: 'Expand all abstracts' }))
    for (const n of [1, 2, 3]) expect(screen.getByText(new RegExp(`Abstract of paper ${n}`))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all abstracts' }))
    expect(screen.queryByText(/Abstract of paper 1/)).toBeNull()
  })

  it('marks the search words in the title, the AI reason and the abstract', async () => {
    api.screening.mockResolvedValue(list([item(1, { title: 'Leadership styles in schools', aiReason: 'About leadership.', explanation: 'About leadership.' })]))
    open('/app/literature-review/r1?step=screen&q=leadership')
    await screen.findByText(/styles in schools/)
    const marked = Array.from(document.querySelectorAll('mark')).map(m => m.textContent)
    expect(marked).toContain('Leadership')   // the title, whatever its case
    expect(marked.length).toBeGreaterThanOrEqual(2)
    fireEvent.click(screen.getByRole('button', { name: 'Abstract' }))
    expect(Array.from(document.querySelectorAll('mark')).length).toBeGreaterThan(marked.length)
  })

  it('shows an all-capitals title in title case', async () => {
    api.screening.mockResolvedValue(list([item(1, { title: 'THE ROLE OF TRANSFORMATIONAL LEADERSHIP IN THE SOUTH AFRICAN PUBLIC SECTOR' })]))
    open()
    expect(await screen.findByText('The Role of Transformational Leadership in the South African Public Sector')).toBeTruthy()
    expect(screen.queryByText(/^THE ROLE OF/)).toBeNull()
  })
})
