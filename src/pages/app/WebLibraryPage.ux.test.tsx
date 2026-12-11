// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { ResearchDocument } from '../../types/webLibrary'

// Large-library and Cite-dialog tests outlast the 5 s default in a full parallel run.
vi.setConfig({ testTimeout: 30000 })

const doc = (patch: Partial<ResearchDocument> & { id: string }): ResearchDocument => ({
  title: 'Untitled', authors: ['A Author'], docType: 'Journal Article', tags: [], folderId: null, abstract: 'An abstract about the paper.',
  createdAt: '2026-11-10T00:00:00Z', updatedAt: '2026-11-10T00:00:00Z', ...patch,
})

// Newest first by createdAt. All are added after the "read baseline" the tests seed, so all start unread.
const DOCS = [
  doc({ id: 'd4', title: 'Leadership styles in schools (copy)', doi: '10.1/lead', createdAt: '2026-11-30T09:00:00Z', canonicalWorkId: 'w4',
    origin: { kind: 'deep-research', sessionId: 's1', sessionTitle: 'leadership styles', savedAt: '2026-11-30T09:00:00Z' } }),
  doc({ id: 'd3', title: 'A preprint on teacher burnout', docType: 'Preprint', createdAt: '2026-11-20T00:00:00Z' }),
  doc({ id: 'd2', title: 'Funding of rural schools', createdAt: '2026-11-15T00:00:00Z', canonicalWorkId: 'w2', folderId: 'f1' }),
  doc({ id: 'd1', title: 'Leadership styles in schools', doi: '10.1/lead', createdAt: '2026-11-12T00:00:00Z', canonicalWorkId: 'w1' }),
]

vi.mock('../../api/webLibrary', () => ({
  webLibraryApi: {
    getDocuments: vi.fn(async () => DOCS),
    getFolders: vi.fn(async () => [{ id: 'f1', name: 'Chapter 2', createdAt: '2026-11-01T00:00:00Z' }]),
    getCollections: vi.fn(async () => [{ id: 'c1', name: 'Core reading', paperCount: 1, createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z' }]),
    getCollectionDetail: vi.fn(async () => ({ id: 'c1', name: 'Core reading', createdAt: '', updatedAt: '', papers: [{ id: 'd1' }] })),
  },
}))
// The cite dialog looks details up over the network; here it simply uses what the rows already know.
vi.mock('../../lib/paper/bulk', async orig => ({ ...(await orig<typeof import('../../lib/paper/bulk')>()), enrichPapers: async (items: { paper: unknown }[]) => items.map(i => i.paper) }))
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
    expect(within(screen.getByRole('button', { name: /Chapter 2/ })).getByText('1')).toBeTruthy()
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
    expect(within(bar).getAllByRole('button').map(b => b.textContent?.trim()).filter(Boolean)).toEqual(['Cite', 'Move to folder', 'Add to collection', 'Export', 'Mark read', 'Move to Trash'])
  })

  it('says "in this filter" when a filter narrows the list', async () => {
    const { user } = await renderPage()
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.selectOptions(screen.getByLabelText('Read state'), 'unread')
    await user.click(screen.getByRole('button', { name: 'Select all' }))
    expect(screen.getByText('All 4 papers in this filter selected')).toBeTruthy()
  })

  it('Mark read marks every selected paper, and the button then offers Mark unread', async () => {
    const { user } = await renderPage()
    await user.click(screen.getByRole('button', { name: 'Select all' }))
    await user.click(within(screen.getByRole('region', { name: 'Selected papers' })).getByRole('button', { name: 'Mark read' }))
    expect(screen.queryAllByTestId('unread-dot')).toHaveLength(0)
    expect(within(screen.getByRole('region', { name: 'Selected papers' })).getByRole('button', { name: 'Mark unread' })).toBeTruthy()
  })
})

describe('Research Library selection and filters', () => {
  it('ticking checkboxes only selects: the drawer stays shut and the list keeps its place', async () => {
    const { user } = await renderPage()
    const before = rows().map(r => r.dataset.paperRow)
    await user.click(screen.getByRole('button', { name: 'Select Funding of rural schools' }))
    await user.click(screen.getByRole('button', { name: 'Select A preprint on teacher burnout' }))
    expect(screen.queryByRole('complementary', { name: /./ })).toBeNull()
    expect(rows().map(r => r.dataset.paperRow)).toEqual(before)
    expect(screen.getByText('2 selected')).toBeTruthy()
  })

  it('says "in this search" when a search narrows the list', async () => {
    const { user } = await renderPage()
    await user.type(screen.getByRole('textbox', { name: 'Search saved papers' }), 'Leadership')
    await user.click(screen.getByRole('button', { name: 'Select all' }))
    expect(screen.getByText('All 2 papers in this search selected')).toBeTruthy()
  })

  it('bulk Cite opens the citation dialog for the selected papers', async () => {
    const { user } = await renderPage()
    await user.click(screen.getByRole('button', { name: 'Select all' }))
    await user.click(within(screen.getByRole('region', { name: 'Selected papers' })).getByRole('button', { name: /Cite/ }))
    expect(await screen.findByText('Cite 4 papers', {}, { timeout: 5000 })).toBeTruthy()
  })

  it('the Folder filter narrows the list and shows as a removable chip, with Clear all', async () => {
    const { user } = await renderPage()
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.selectOptions(screen.getByLabelText('Folder'), 'f1')
    expect(rows()).toHaveLength(1)
    const chips = screen.getByRole('group', { name: 'Active filters' })
    expect(within(chips).getByText('Folder: Chapter 2')).toBeTruthy()
    await user.click(within(chips).getByRole('button', { name: 'Remove filter Folder: Chapter 2' }))
    expect(rows()).toHaveLength(4)
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull()
  })

  it('the Collection filter narrows to that collection\'s papers', async () => {
    const { user } = await renderPage()
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.selectOptions(screen.getByLabelText('Collection'), 'c1')
    await screen.findByText('Collection: Core reading')
    expect(rows()).toHaveLength(1)
    expect(rows()[0].dataset.paperRow).toBe('d1')
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(rows()).toHaveLength(4)
  })
})

describe('Research Library with a large library', () => {
  it('draws 100 rows at first, then more on request, while select-all still covers every paper', async () => {
    const { webLibraryApi } = await import('../../api/webLibrary')
    const many = Array.from({ length: 250 }, (_, i) => doc({ id: `m${i}`, title: `Paper number ${i}`, createdAt: `2026-11-${String(10 + (i % 15)).padStart(2, '0')}T00:00:00Z` }))
    vi.mocked(webLibraryApi.getDocuments).mockResolvedValueOnce(many)
    const user = userEvent.setup()
    mount()
    await screen.findByText('Showing 100 of 250')
    expect(rows()).toHaveLength(100)
    await user.click(screen.getByRole('button', { name: 'Select all' }))
    expect(screen.getByText('All 250 papers selected')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Show 100 more' }))
    expect(rows()).toHaveLength(200)
  })
})
