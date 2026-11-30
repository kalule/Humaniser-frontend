// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

const api = vi.hoisted(() => ({ getPaper: vi.fn(), recordAccess: vi.fn(), searchPapers: vi.fn(), getCollections: vi.fn() }))
vi.mock('../../api/researchLibrary', () => ({ researchLibraryApi: { getPaper: api.getPaper, recordAccess: api.recordAccess } }))
vi.mock('../../api/webLibrary', () => ({ webLibraryApi: { searchPapers: api.searchPapers, getCollections: api.getCollections } }))
vi.mock('../../api/citation', () => ({ citationApi: { resolve: vi.fn(), getLibrary: vi.fn(), save: vi.fn() } }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const { default: FindPapersPage } = await import('./FindPapersPage')
const { useWebLibraryStore } = await import('../../store/webLibraryStore')

const result = (id: string) => ({ canonicalId: id, title: `Paper ${id}`, authors: ['A. Author'], year: 2020, isRetracted: false, isSaved: false, collectionIds: [] })
const details = (id: string) => ({ id, title: `Paper ${id}`, type: 'article', authors: [], topics: [], keywords: [], identifiers: {},
  fullText: { status: 'unavailable', canOpenInViewer: false, isOpenAccess: false }, library: { isSaved: false, collections: [] }, provenance: [] })

function Where() { const l = useLocation(); return <p data-testid="where">{l.search}</p> }
const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><FindPapersPage /><Where /></MemoryRouter>)
const wideScreen = (wide: boolean) => { window.matchMedia = ((query: string) => ({ matches: wide && query.includes('1280'), media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as never }

beforeEach(() => {
  localStorage.clear()
  api.getPaper.mockImplementation(async (id: string) => details(id)); api.recordAccess.mockResolvedValue(undefined); api.getCollections.mockResolvedValue([])
  useWebLibraryStore.setState({ searchQuery: 'q', searchResults: [result('a'), result('b'), result('c')] as never, searchTotal: 3, searchResolvedMode: 'topic', isSearching: false, searchError: null })
  wideScreen(true)
})
afterEach(() => cleanup())

describe('Find Papers details panel', () => {
  it('opens from a ?paper= deep link, highlights that card and shows its position', async () => {
    renderAt('/app/literature-search?paper=b')
    expect(await screen.findByText('2 of 3')).toBeTruthy()
    const current = document.querySelector('article[aria-current="true"]')
    expect(current?.textContent).toContain('Paper b')
    expect(document.querySelectorAll('article[aria-current]')).toHaveLength(1)
  })

  it('moves with the arrow keys and J/K, wrapping at both ends, keeping the link and highlight in step', async () => {
    renderAt('/app/literature-search?paper=a')
    await screen.findByText('1 of 3')
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('?paper=b'))
    expect(document.querySelector('article[aria-current="true"]')?.textContent).toContain('Paper b')
    fireEvent.keyDown(window, { key: 'j' }); await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('?paper=c'))
    fireEvent.keyDown(window, { key: 'ArrowRight' }); await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('?paper=a'))
    fireEvent.keyDown(window, { key: 'ArrowLeft' }); await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('?paper=c'))
    fireEvent.keyDown(window, { key: 'k' }); await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('?paper=b'))
    expect(await screen.findByText('2 of 3')).toBeTruthy()
  })

  it('on a wide screen clicking another title swaps the panel without closing it', async () => {
    renderAt('/app/literature-search?paper=a')
    await screen.findByText('1 of 3')
    fireEvent.click(screen.getByRole('button', { name: 'Paper c' }))
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('?paper=c'))
    expect(await screen.findByText('3 of 3')).toBeTruthy()
    expect(screen.getByRole('complementary', { name: 'Paper details' })).toBeTruthy()
  })

  it('closes on Escape, removes ?paper= and returns focus to the title that was open', async () => {
    renderAt('/app/literature-search?paper=b')
    await screen.findByText('2 of 3')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe(''))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Paper b' })))
    expect(screen.queryByRole('complementary')).toBeNull()
  })

  it('on a narrow screen it is an overlay dialog instead', async () => {
    wideScreen(false)
    renderAt('/app/literature-search?paper=b')
    expect(await screen.findByRole('dialog', { name: 'Paper details' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
