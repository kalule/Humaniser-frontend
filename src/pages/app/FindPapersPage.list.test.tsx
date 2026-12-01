// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const api = vi.hoisted(() => ({ searchPapers: vi.fn(), getCollections: vi.fn() }))
vi.mock('../../api/webLibrary', () => ({ webLibraryApi: { searchPapers: api.searchPapers, getCollections: api.getCollections } }))
vi.mock('../../api/researchLibrary', () => ({ researchLibraryApi: { getPaper: vi.fn(), recordAccess: vi.fn() } }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const { default: FindPapersPage } = await import('./FindPapersPage')
const { useWebLibraryStore } = await import('../../store/webLibraryStore')

const result = (id: string, over: Record<string, unknown> = {}) => ({ canonicalId: id, title: `Paper ${id}`, authors: ['A. Author'], year: 2020, isRetracted: false, isSaved: false, collectionIds: [], ...over })
const renderPage = () => { const user = userEvent.setup(); render(<MemoryRouter initialEntries={['/app/literature-search']}><FindPapersPage /></MemoryRouter>); return user }

beforeEach(() => {
  localStorage.clear()
  api.getCollections.mockResolvedValue([])
  api.searchPapers.mockImplementation(async (query: string) => ({ query, results: [result('a', { contentLevel: 'pdf' }), result('b', { contentLevel: 'abstract' }), result('c', { isSaved: true })], page: 1, pageSize: 20, totalReturned: 3 }))
  useWebLibraryStore.getState().clearSearch()
  useWebLibraryStore.setState({ searchFilters: {}, searchMode: 'topic', searchSort: 'relevance', searchResolvedMode: 'topic' })
})
afterEach(cleanup)

describe('Find Papers results list', () => {
  const search = async () => {
    const user = renderPage()
    await user.type(screen.getByRole('textbox', { name: 'Search scholarly literature' }), 'tablets{Enter}')
    await screen.findByRole('link', { name: 'Paper a' })
    return user
  }

  it('shows quick filter chips beside the count; Open access runs the search with that filter and marks every result', async () => {
    const user = await search()
    await user.click(screen.getByRole('button', { name: 'Open access', pressed: false }))
    await waitFor(() => expect(api.searchPapers).toHaveBeenLastCalledWith('tablets', 1, 20, { openAccess: true }, 'topic', 'relevance', true))
    await screen.findByRole('button', { name: 'Open access', pressed: true })
    expect((await screen.findAllByText('Open access')).length).toBeGreaterThan(3)
  })

  it('Last 5 years sets and clears the start year', async () => {
    const user = await search()
    const from = new Date().getFullYear() - 4
    await user.click(screen.getByRole('button', { name: 'Last 5 years' }))
    await waitFor(() => expect(api.searchPapers).toHaveBeenLastCalledWith('tablets', 1, 20, { yearFrom: from }, 'topic', 'relevance', true))
    await user.click(await screen.findByRole('button', { name: 'Last 5 years', pressed: true }))
    await waitFor(() => expect(api.searchPapers).toHaveBeenLastCalledWith('tablets', 1, 20, {}, 'topic', 'relevance', true))
  })

  it('Has PDF link narrows the loaded results without a new search, and can be turned off', async () => {
    const user = await search()
    const calls = api.searchPapers.mock.calls.length
    await user.click(screen.getByRole('button', { name: 'Has PDF link' }))
    expect(screen.getByRole('link', { name: 'Paper a' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Paper b' })).toBeNull()
    expect(screen.getByText(/Showing 1 with a PDF link of 3 results/)).toBeTruthy()
    expect(api.searchPapers.mock.calls.length).toBe(calls)
    await user.click(screen.getByRole('button', { name: 'Has PDF link' }))
    expect(screen.getByRole('link', { name: 'Paper b' })).toBeTruthy()
  })

  it('shows an already-saved result with a visible, disabled checkbox that says why', async () => {
    await search()
    const box = screen.getByRole('checkbox', { name: 'Paper c is already in your library' }) as HTMLInputElement
    expect(box.disabled).toBe(true)
    expect(box.title).toBe('Already saved')
    expect(box.className).toContain('disabled:opacity-60')
  })
})

describe('open access from the API', () => {
  it('marks only the results the API says are open access, and offers Open access first as a sort', async () => {
    api.searchPapers.mockImplementation(async (query: string) => ({ query, results: [result('a', { isOpenAccess: true }), result('b', { isOpenAccess: false })], page: 1, pageSize: 20, totalReturned: 2 }))
    const user = userEvent.setup()
    render(<MemoryRouter initialEntries={['/app/literature-search']}><FindPapersPage /></MemoryRouter>)
    await user.type(screen.getByRole('textbox', { name: 'Search scholarly literature' }), 'tablets{Enter}')
    await screen.findByRole('link', { name: 'Paper a' })
    const cards = Array.from(document.querySelectorAll('article'))
    expect(cards[0].textContent).toContain('Open access')
    expect(cards[1].textContent).not.toContain('Open access')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort' }), 'open-access')
    await waitFor(() => expect(api.searchPapers).toHaveBeenLastCalledWith('tablets', 1, 20, {}, 'topic', 'open-access', true))
  })
})
