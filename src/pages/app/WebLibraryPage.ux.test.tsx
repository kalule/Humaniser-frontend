// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { ResearchDocument } from '../../types/webLibrary'

const doc = (patch: Partial<ResearchDocument> & { id: string }): ResearchDocument => ({
  title: 'Untitled', authors: ['A Author'], docType: 'Journal Article', tags: [], folderId: null, abstract: 'An abstract about the paper.',
  createdAt: '2026-11-10T00:00:00Z', updatedAt: '2026-11-10T00:00:00Z', ...patch,
})

// Newest first by createdAt. All are added after the "read baseline" the tests seed, so all start unread.
const DOCS = [
  doc({ id: 'd4', title: 'Leadership styles in schools (copy)', doi: '10.1/lead', createdAt: '2026-11-30T09:00:00Z', canonicalWorkId: 'w4',
    origin: { kind: 'deep-research', sessionId: 's1', sessionTitle: 'leadership styles', savedAt: '2026-11-30T09:00:00Z' } }),
  doc({ id: 'd3', title: 'A preprint on teacher burnout', docType: 'Preprint', createdAt: '2026-11-20T00:00:00Z' }),
  doc({ id: 'd2', title: 'Funding of rural schools', createdAt: '2026-11-15T00:00:00Z', canonicalWorkId: 'w2' }),
  doc({ id: 'd1', title: 'Leadership styles in schools', doi: '10.1/lead', createdAt: '2026-11-12T00:00:00Z', canonicalWorkId: 'w1' }),
]

vi.mock('../../api/webLibrary', () => ({
  webLibraryApi: {
    getDocuments: vi.fn(async () => DOCS),
    getFolders: vi.fn(async () => [{ id: 'f1', name: 'Chapter 2', createdAt: '2026-11-01T00:00:00Z' }]),
    getCollections: vi.fn(async () => []),
  },
}))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const { default: WebLibraryPage } = await import('./WebLibraryPage')

const PREFS_KEY = 'web-library-prefs:anonymous'
const seedPrefs = (extra: object = {}) =>
  localStorage.setItem(PREFS_KEY, JSON.stringify({ baseline: '2026-11-01T00:00:00Z', read: {}, dupDismissed: [], density: 'compact', ...extra }))

const mount = () => render(
  <MemoryRouter initialEntries={[{ pathname: '/app/web-library', state: { fromTabBar: true } }]}><WebLibraryPage /></MemoryRouter>,
)
const renderPage = async () => {
  const user = userEvent.setup()
  const view = mount()
  await screen.findByText('Funding of rural schools')
  return { user, view }
}
const rows = () => Array.from(document.querySelectorAll<HTMLElement>('[data-paper-row]'))
const rowOf = (title: string) => rows().find(r => r.textContent?.includes(title))!

beforeEach(() => {
  localStorage.clear()
  seedPrefs()
  Element.prototype.scrollIntoView = vi.fn()
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia
})
afterEach(() => cleanup())

describe('Research Library rows', () => {
  it('shows no chip for the default type, and one for a paper that differs', async () => {
    await renderPage()
    expect(screen.queryByText('Journal Article')).toBeNull()
    expect(within(rowOf('A preprint on teacher burnout')).getByText('Preprint')).toBeTruthy()
    expect(screen.getAllByText('Preprint')).toHaveLength(1)
  })

  it('shows no chip at all when every paper in the list has the same value', async () => {
    const { user } = await renderPage()
    await user.type(screen.getByRole('textbox', { name: 'Search saved papers' }), 'Leadership')
    expect(rows()).toHaveLength(2)
    expect(rows().every(r => r.querySelectorAll('.bg-slate-100.font-medium').length === 0)).toBe(true)
  })

  it('names the origin on every row, and clicking it filters the list to that origin', async () => {
    const { user } = await renderPage()
    expect(within(rowOf('Leadership styles in schools (copy)')).getByText('Deep Research · leadership styles · 30 Nov')).toBeTruthy()
    expect(within(rowOf('A preprint on teacher burnout')).getByText('Imported')).toBeTruthy()
    expect(within(rowOf('Funding of rural schools')).getByText(/^Literature Search · 15 Nov/)).toBeTruthy()

    await user.click(within(rowOf('Leadership styles in schools (copy)')).getByText('Deep Research · leadership styles · 30 Nov'))
    expect(rows()).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('1 of 4')
    // The filter shows in the panel, first.
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    expect((screen.getByLabelText('Origin') as HTMLSelectElement).value).toBe('deep-research:s1')
  })

  it('shows unread papers with a dot, and keeps a read/unread change after a reload', async () => {
    const { user, view } = await renderPage()
    expect(screen.getAllByTestId('unread-dot')).toHaveLength(4)

    await user.click(within(rowOf('Funding of rural schools')).getByRole('button', { name: 'More actions' }))
    await user.click(screen.getByRole('menuitem', { name: 'Mark as read' }))
    expect(screen.getAllByTestId('unread-dot')).toHaveLength(3)
    expect(within(rowOf('Funding of rural schools')).queryByTestId('unread-dot')).toBeNull()

    view.unmount()
    await renderPage()
    expect(screen.getAllByTestId('unread-dot')).toHaveLength(3)
    await userEvent.setup().click(within(rowOf('Funding of rural schools')).getByRole('button', { name: 'More actions' }))
    expect(screen.getByRole('menuitem', { name: 'Mark as unread' })).toBeTruthy()
  })

  it('marks a paper read when it is opened', async () => {
    const { user } = await renderPage()
    await user.click(within(rowOf('A preprint on teacher burnout')).getByText('A preprint on teacher burnout'))
    expect(within(rowOf('A preprint on teacher burnout')).queryByTestId('unread-dot')).toBeNull()
    expect(JSON.parse(localStorage.getItem(PREFS_KEY)!).read).toEqual({ d3: true })
  })

  it('keeps the menu button on every row, not only on hover', async () => {
    await renderPage()
    for (const r of rows()) expect(within(r).getByRole('button', { name: 'More actions' })).toBeTruthy()
  })

  it('flags a later copy as a possible duplicate, and Keep both clears the flag', async () => {
    const { user } = await renderPage()
    expect(within(rowOf('Leadership styles in schools (copy)')).getByText('Possible duplicate')).toBeTruthy()
    expect(within(rowOf('A preprint on teacher burnout')).queryByText('Possible duplicate')).toBeNull()
    await user.click(within(rowOf('Leadership styles in schools (copy)')).getByRole('button', { name: 'Keep both' }))
    expect(screen.queryByText('Possible duplicate')).toBeNull()
  })

  it('shows an abstract line under each paper only in the With abstracts view, and remembers the choice', async () => {
    const { user } = await renderPage()
    expect(screen.queryAllByText('An abstract about the paper.')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: /View/ }))
    await user.click(screen.getByRole('radio', { name: 'With abstracts' }))
    expect(screen.getAllByText('An abstract about the paper.')).toHaveLength(4)
    expect(JSON.parse(localStorage.getItem(PREFS_KEY)!).density).toBe('abstracts')
  })
})

describe('Research Library page chrome', () => {
  it('shows the total once, in the list header, and no count on the tab or "All papers"', async () => {
    await renderPage()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Papers · 4')
    const tab = screen.getByRole('button', { name: /Saved papers/ })
    expect(within(tab).queryByText('4')).toBeNull()
    expect(within(screen.getByRole('button', { name: 'All papers' })).queryByText('4')).toBeNull()
    expect(screen.queryAllByText('4')).toHaveLength(0)
  })

  it('shows a folder with its own count', async () => {
    await renderPage()
    expect(within(screen.getByRole('button', { name: /Chapter 2/ })).getByText('0')).toBeTruthy()
  })

  it('never says "files", has no Group library placeholder and no Find Papers tab', async () => {
    await renderPage()
    expect(document.body.textContent).not.toMatch(/\bfiles?\b/i)
    expect(screen.queryByText(/Group library/i)).toBeNull()
    expect(screen.queryByRole('button', { name: /^Find Papers$/i })).toBeNull()
    expect(screen.getByRole('button', { name: /Saved papers/ })).toBeTruthy()
  })

  it('explains folders and collections once, in a tooltip on an info button', async () => {
    await renderPage()
    expect(screen.getByRole('button', { name: 'Folders hold papers. Collections group them across folders.' })).toBeTruthy()
    expect(document.body.textContent).not.toContain('Each paper sits in one folder')
  })
})

describe('Research Library bulk actions', () => {
  it('shows the bulk bar with its actions, and says the whole filter is selected', async () => {
    const { user } = await renderPage()
    expect(screen.queryByRole('region', { name: 'Selected papers' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Select all' }))
    const bar = screen.getByRole('region', { name: 'Selected papers' })
    expect(within(bar).getByText('All 4 papers selected')).toBeTruthy()
    for (const name of ['Cite', 'Move', 'Add to collection', 'Mark read', 'Remove']) expect(within(bar).getByRole('button', { name: new RegExp(name) })).toBeTruthy()
  })

  it('says "in this filter" when a filter narrows the list', async () => {
    const { user } = await renderPage()
    await user.type(screen.getByRole('textbox', { name: 'Search saved papers' }), 'Leadership')
    await user.click(screen.getByRole('button', { name: 'Select all' }))
    expect(screen.getByText('All 2 papers in this filter selected')).toBeTruthy()
  })

  it('Mark read marks every selected paper, and the button then offers Mark unread', async () => {
    const { user } = await renderPage()
    await user.click(screen.getByRole('button', { name: 'Select all' }))
    await user.click(within(screen.getByRole('region', { name: 'Selected papers' })).getByRole('button', { name: 'Mark read' }))
    expect(screen.queryAllByTestId('unread-dot')).toHaveLength(0)
    expect(within(screen.getByRole('region', { name: 'Selected papers' })).getByRole('button', { name: 'Mark unread' })).toBeTruthy()
  })
})
