// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Collection } from '../../types/webLibrary'

const COLLECTIONS: Collection[] = [
  { id: 'c1', name: 'Aids in South Africa', paperCount: 7, createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-16T09:00:00Z',
    previewTitles: ['Love in the Time of AIDS', 'AIDS and the Politics of Knowledge', 'Schooling and HIV'], yearFrom: 2004, yearTo: 2019 },
  { id: 'c4', name: 'unemployemnt', paperCount: 2, createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-15T09:00:00Z',
    previewTitles: ['FORMAL-INFORMAL ECONOMY LINKAGES AND UNEMPLOYMENT IN SOUTH AFRICA', 'Mixed Case Title STAYS as IT is'], yearFrom: 2010, yearTo: 2010 },
  { id: 'c2', name: 'Anxiety', description: 'Exercise trials', paperCount: 0, createdAt: '2026-09-30T00:00:00Z', updatedAt: '2026-09-30T00:00:00Z', previewTitles: [] },
]

const api = vi.hoisted(() => ({
  getCollections: vi.fn(),
  createCollection: vi.fn(),
  duplicateCollection: vi.fn(),
  getCollectionDetail: vi.fn(),
}))
vi.mock('../../api/webLibrary', () => ({ webLibraryApi: api }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const { default: CollectionsPage } = await import('./CollectionsPage')
const { useWebLibraryStore } = await import('../../store/webLibraryStore')

const many = (n: number): Collection[] => Array.from({ length: n }, (_, i) =>
  ({ id: `m${i}`, name: `Topic ${String.fromCharCode(65 + i)}`, paperCount: i, createdAt: '2026-11-01T00:00:00Z', updatedAt: `2026-11-0${i + 1}T00:00:00Z` }))

const renderPage = async (first = 'Aids in South Africa') => {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/app/web-library/collections']}>
      <Routes>
        <Route path="/app/web-library/collections" element={<CollectionsPage />} />
        <Route path="/app/web-library/collections/:id" element={<p>Opened collection page</p>} />
      </Routes>
    </MemoryRouter>,
  )
  await screen.findByText(first)
  return user
}
const cardNames = () => screen.getAllByRole('article').map(a => within(a).getByRole('heading').textContent)

beforeEach(() => {
  useWebLibraryStore.setState({ collections: [], collectionsLoaded: false })
  api.getCollections.mockResolvedValue(COLLECTIONS)
  api.createCollection.mockImplementation(async (name: string, description?: string) =>
    ({ id: 'new', name, description, paperCount: 0, createdAt: '', updatedAt: new Date().toISOString() }))
  api.duplicateCollection.mockImplementation(async () => {
    const copy = { ...COLLECTIONS[0], id: 'c3', name: 'Aids in South Africa (copy)' }
    // Like the real server, the reload after duplicating includes the copy.
    api.getCollections.mockResolvedValue([...COLLECTIONS, copy])
    return copy
  })
  api.getCollectionDetail.mockResolvedValue({ ...COLLECTIONS[0], papers: [
    { id: 'p1', title: 'AIDS, South Africa, and the Politics of Knowledge', authors: ['Jeremy Youde'], year: 2016, docType: 'Book', tags: [], folderId: null, createdAt: '', updatedAt: '' },
    { id: 'p2', title: 'Trashed one', authors: [], docType: 'Journal Article', tags: [], folderId: '__trash__', createdAt: '', updatedAt: '' },
  ] })
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('Collections cards', () => {
  it('show a preview, a relative date with the exact one on hover, and no long explainer', async () => {
    await renderPage()
    const card = screen.getAllByRole('article')[0]
    expect(within(card).getByText('Love in the Time of AIDS')).toBeTruthy()
    expect(within(card).getByText('and 4 more')).toBeTruthy()
    expect(within(card).getByText('2004–2019')).toBeTruthy()
    expect(within(card).getByText(/^Updated .* ago/).getAttribute('title')).toBe('Updated 16 Nov 2026')
    expect(within(card).getByText('(Updated 16 Nov 2026)')).toBeTruthy() // for screen readers
    expect(screen.queryByText(/A paper can belong to many collections/)).toBeNull()
    expect(screen.queryByText(/Collections are topic or project groupings/)).toBeNull()
    expect(within(screen.getAllByRole('article')[2]).getByText(/No papers yet. Add them from Saved papers/)).toBeTruthy()
  })

  it('omits a single year, fixes all-caps titles for display only, and has no chevron', async () => {
    await renderPage()
    const card = screen.getAllByRole('article')[1]
    expect(within(card).getByText('2 papers')).toBeTruthy()
    expect(within(card).queryByText('2010')).toBeNull()
    const caps = within(card).getByText('Formal-informal economy linkages and unemployment in South Africa')
    expect(caps.getAttribute('title')).toBe('FORMAL-INFORMAL ECONOMY LINKAGES AND UNEMPLOYMENT IN SOUTH AFRICA') // stored title untouched
    expect(within(card).getByText('Mixed Case Title STAYS as IT is')).toBeTruthy()
    expect(card.querySelector('.lucide-chevron-right')).toBeNull()
  })

  it('each card is one link with a full accessible name, and the menu is a separate button, not nested', async () => {
    const user = await renderPage()
    for (const card of screen.getAllByRole('article')) {
      expect(card.querySelectorAll('a a, a button, button a, button button').length).toBe(0)
      expect(within(card).getAllByRole('link').length).toBe(1)
      expect(within(card).getAllByRole('button').length).toBe(1)
    }
    const link = screen.getByRole('link', { name: 'Aids in South Africa, 7 papers, updated 16 Nov 2026' })
    expect(link.getAttribute('href')).toBe('/app/web-library/collections/c1')
    await user.click(link)
    expect(await screen.findByText('Opened collection page')).toBeTruthy()
  })

  it('the card menu works from the keyboard and closes with Esc, returning focus', async () => {
    const user = await renderPage()
    const trigger = screen.getByRole('button', { name: 'Actions for Anxiety' })
    trigger.focus()
    await user.keyboard('{Enter}')
    const items = within(screen.getByRole('menu')).getAllByRole('menuitem')
    expect(items.map(i => i.textContent)).toEqual(['Rename', 'Edit description', 'Duplicate', 'Cite all papers…', 'Delete'])
    expect(document.activeElement).toBe(items[0])
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(items[1])
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(document.activeElement).toBe(items[4])
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('the card menu also opens with Space', async () => {
    const user = await renderPage()
    screen.getByRole('button', { name: 'Actions for Anxiety' }).focus()
    await user.keyboard(' ')
    expect(screen.getByRole('menu')).toBeTruthy()
  })

  it('Duplicate asks the server and the copy appears', async () => {
    const user = await renderPage()
    await user.click(screen.getByRole('button', { name: 'Actions for Aids in South Africa' }))
    await user.click(screen.getByRole('menuitem', { name: 'Duplicate' }))
    expect(api.duplicateCollection).toHaveBeenCalledWith('c1')
    expect(await screen.findByText('Aids in South Africa (copy)')).toBeTruthy()
  })

  it('Cite all lists formatted references and leaves out papers in Trash', async () => {
    const user = await renderPage()
    await user.click(screen.getByRole('button', { name: 'Actions for Aids in South Africa' }))
    await user.click(screen.getByRole('menuitem', { name: 'Cite all papers…' }))
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByText(/Youde/)).toBeTruthy())
    expect(within(dialog).queryByText(/Trashed one/)).toBeNull()
    expect(within(dialog).getByText(/1 paper is in Trash and left out/)).toBeTruthy()
  })

  it('the sort direction toggle reverses the order', async () => {
    api.getCollections.mockResolvedValue(many(8))
    const user = await renderPage('Topic A')
    expect(cardNames()[0]).toBe('Topic H')
    await user.click(screen.getByRole('button', { name: /Sort direction/ }))
    expect(cardNames()[0]).toBe('Topic A')
  })
})

describe('Search and sort visibility', () => {
  it('are hidden below 8 collections, leaving only Create collection', async () => {
    api.getCollections.mockResolvedValue(many(5))
    await renderPage('Topic A')
    expect(screen.queryByRole('textbox', { name: 'Search collections' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Sort direction/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Create collection' })).toBeTruthy()
  })

  it('appear at 8 collections', async () => {
    api.getCollections.mockResolvedValue(many(8))
    await renderPage('Topic A')
    expect(screen.getByRole('textbox', { name: 'Search collections' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Sort direction/ })).toBeTruthy()
  })
})

describe('Create collection dialog', () => {
  it('validates the name without changing what was typed, then creates', async () => {
    const user = await renderPage()
    await user.click(screen.getByRole('button', { name: 'Create collection' }))
    const name = await screen.findByRole('textbox', { name: 'Name' }) as HTMLInputElement

    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(screen.getByRole('alert').textContent).toBe('Give the collection a name.')
    expect(api.createCollection).not.toHaveBeenCalled()

    await user.type(name, ' anxiety ')
    expect(name.value).toBe(' anxiety ')
    expect(screen.getByRole('alert').textContent).toBe('You already have a collection called "Anxiety".')
    expect(name.getAttribute('aria-invalid')).toBe('true')

    await user.clear(name)
    await user.type(name, 'HIV and schooling')
    await user.type(screen.getByRole('textbox', { name: /Description/ }), 'Chapter 2')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(api.createCollection).toHaveBeenCalledWith('HIV and schooling', 'Chapter 2')
  })

  it('rejects a name over the server limit', async () => {
    const user = await renderPage()
    await user.click(screen.getByRole('button', { name: 'Create collection' }))
    await user.click(await screen.findByRole('textbox', { name: 'Name' }))
    await user.paste('x'.repeat(201))
    expect(screen.getByRole('alert').textContent).toBe('Names can be up to 200 characters.')
  })

  it('blocks an exact duplicate in any case or spacing', async () => {
    const user = await renderPage()
    await user.click(screen.getByRole('button', { name: 'Create collection' }))
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'AIDS  IN south africa')
    expect(screen.getByRole('alert').textContent).toBe('You already have a collection called "Aids in South Africa".')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(api.createCollection).not.toHaveBeenCalled()
  })

  it('hints at a similar name without blocking; "Create anyway" creates it', async () => {
    const user = await renderPage()
    await user.click(screen.getByRole('button', { name: 'Create collection' }))
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'Unemployment')
    expect(screen.getByRole('status').textContent).toContain('Similar to "unemployemnt". Use that one?')
    expect(screen.queryByRole('alert')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Create anyway' }))
    expect(api.createCollection).toHaveBeenCalledWith('Unemployment', undefined)
  })

  it('"Use existing" opens the similar collection instead of creating', async () => {
    const user = await renderPage()
    await user.click(screen.getByRole('button', { name: 'Create collection' }))
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'Unemployment')
    await user.click(screen.getByRole('button', { name: 'Use existing' }))
    expect(await screen.findByText('Opened collection page')).toBeTruthy()
    expect(api.createCollection).not.toHaveBeenCalled()
  })

  it('keeps the description to about 100 characters', async () => {
    const user = await renderPage()
    await user.click(screen.getByRole('button', { name: 'Create collection' }))
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'Fresh topic')
    await user.click(screen.getByRole('textbox', { name: /Description/ }))
    await user.paste('x'.repeat(101))
    expect(screen.getByRole('alert').textContent).toBe('Descriptions can be up to 100 characters.')
  })
})
