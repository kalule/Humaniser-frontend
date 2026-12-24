// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const api = vi.hoisted(() => ({ searchPapers: vi.fn(), getCollections: vi.fn() }))
vi.mock('../../api/webLibrary', () => ({ webLibraryApi: { searchPapers: api.searchPapers, getCollections: api.getCollections } }))
vi.mock('../../api/researchLibrary', () => ({ researchLibraryApi: { getPaper: vi.fn(), recordAccess: vi.fn() } }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const { default: FindPapersPage } = await import('./FindPapersPage')
const { useWebLibraryStore } = await import('../../store/webLibraryStore')

const DOI = '10.1111/j.1813-6982.2010.01250.x'
const renderPage = () => { const user = userEvent.setup(); render(<MemoryRouter initialEntries={['/app/literature-search']}><FindPapersPage /></MemoryRouter>); return user }
const box = () => screen.getByRole('textbox', { name: 'Search scholarly literature' }) as HTMLInputElement

beforeEach(() => {
  localStorage.clear()
  api.searchPapers.mockClear(); api.getCollections.mockResolvedValue([])
  api.searchPapers.mockImplementation(async (query: string) => ({ query, results: [], page: 1, pageSize: 20, totalReturned: 0 }))
  useWebLibraryStore.getState().clearSearch()
  useWebLibraryStore.setState({ searchFilters: {}, searchMode: 'topic', searchSort: 'relevance', searchResolvedMode: 'topic', searchExpandRegions: true, searchRegions: [] })
})
afterEach(cleanup)

describe('Find Papers landing', () => {
  it('has a heading, a one-line value statement and two examples, with no source details on the page', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'What are you researching?' })).toBeTruthy()
    expect(screen.getByText(/Search millions of scholarly articles and preprints/).textContent).not.toMatch(/abstractsts/)
    expect(screen.queryByText(/OpenAlex/)).toBeNull()
    expect(screen.getByRole('heading', { name: 'Try an example' }).parentElement!.querySelectorAll('button')).toHaveLength(2)
  })

  it('uses the results column width and centres the heading and groups in it', () => {
    renderPage()
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading.parentElement!.className).toContain('max-w-[900px]'); expect(heading.parentElement!.className).toContain('mx-auto')
    expect(heading.className).toContain('text-center')
    expect(screen.getByRole('heading', { name: 'Try an example' }).closest('section')!.className).toContain('items-center')
  })

  it('keeps the explanation of sources behind "How results are found", closed by Esc', async () => {
    const user = renderPage()
    const toggle = screen.getByRole('button', { name: 'How results are found' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    await user.click(toggle)
    expect(screen.getByRole('note').textContent).toMatch(/OpenAlex first/)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('keeps Search as the primary button, disabled at reduced strength, while the box is empty', () => {
    renderPage()
    const button = screen.getByRole('button', { name: 'Search' })
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(button.className).toContain('bg-purple-accent/75')
    expect(button.className).not.toContain('bg-slate-100')
  })
})

describe('search modes', () => {
  it('is a segmented control of Topic, Title, Author and DOI, with a placeholder for each', async () => {
    const user = renderPage()
    expect(screen.getAllByRole('radio').map(r => r.textContent)).toEqual(['Topic', 'Title', 'Author', 'DOI'])
    expect(screen.getByRole('radio', { name: 'Topic' }).getAttribute('aria-checked')).toBe('true')
    const seen = new Set([box().placeholder])
    for (const name of ['Title', 'Author', 'DOI']) { await user.click(screen.getByRole('radio', { name })); seen.add(box().placeholder) }
    expect(seen.size).toBe(4)
    expect(box().placeholder).toBe('Paste a DOI, e.g. 10.1016/j.jbi.2022.104222')
  })

  it('moves with the arrow keys', async () => {
    const user = renderPage()
    screen.getByRole('radio', { name: 'Topic' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: 'Title' }).getAttribute('aria-checked')).toBe('true')
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(screen.getByRole('radio', { name: 'DOI' }).getAttribute('aria-checked')).toBe('true')
  })

  it('switches to DOI by itself when a DOI is pasted, and back when the box is changed to words', async () => {
    renderPage()
    fireEvent.change(box(), { target: { value: `https://doi.org/${DOI}` } })
    expect(screen.getByRole('radio', { name: 'DOI' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.change(box(), { target: { value: 'unemployment' } })
    expect(screen.getByRole('radio', { name: 'Topic' }).getAttribute('aria-checked')).toBe('true')
  })

  // PS-19: switching mode re-runs the old query, and Enter was ignored until that finished.
  it('runs a new search submitted while another is still loading, once, and shows its results', async () => {
    const answers: Record<string, (v: unknown) => void> = {}
    api.searchPapers.mockImplementation((query: string) => new Promise(r => { answers[query] = r }))
    renderPage()
    fireEvent.change(box(), { target: { value: 'old words' } }); fireEvent.submit(box().closest('form')!)
    fireEvent.change(box(), { target: { value: 'new words' } }); fireEvent.submit(box().closest('form')!); fireEvent.submit(box().closest('form')!)
    expect(api.searchPapers.mock.calls.map(c => c[0])).toEqual(['old words', 'new words'])
    answers['new words']({ query: 'new words', results: [], page: 1, pageSize: 20, totalReturned: 0 })
    answers['old words']({ query: 'old words', results: [], page: 1, pageSize: 20, totalReturned: 0 })
    await waitFor(() => expect(useWebLibraryStore.getState().isSearching).toBe(false))
    expect(useWebLibraryStore.getState().searchQuery).toBe('new words')
  })

  it('searches the bare DOI when a DOI link is pasted', async () => {
    const user = renderPage()
    fireEvent.change(box(), { target: { value: `https://doi.org/${DOI}` } })
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(api.searchPapers).toHaveBeenCalledWith(DOI, 1, 20, {}, 'topic', 'relevance', true)
    expect(box().value).toBe(DOI)
  })

  it('in DOI mode, words are not searched; a hint explains', async () => {
    const user = renderPage()
    await user.click(screen.getByRole('radio', { name: 'DOI' }))
    await user.type(box(), 'unemployment{Enter}')
    expect(api.searchPapers).not.toHaveBeenCalled()
    expect((await screen.findByRole('alert')).textContent).toMatch(/does not look like a DOI/)
    expect(box().getAttribute('aria-invalid')).toBe('true')
  })

  it('Author searches as an author search', async () => {
    const user = renderPage()
    await user.click(screen.getByRole('radio', { name: 'Author' }))
    await user.type(box(), 'Albert Bandura{Enter}')
    expect(api.searchPapers).toHaveBeenCalledWith('Albert Bandura', 1, 20, {}, 'author', 'relevance', true)
  })
})

describe('recent searches', () => {
  beforeEach(() => localStorage.setItem('research_library_recent_searches', JSON.stringify(['unemployment in south africa', 'AI in healthcare', 'Albert Bandura'])))

  it('reads evenly: a lower-case search gets a capital, others are left as typed', () => {
    renderPage()
    expect(screen.getByRole('button', { name: 'Unemployment in south africa' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'AI in healthcare' })).toBeTruthy()
  })

  it('runs the search as it was stored, not as displayed', async () => {
    const user = renderPage()
    await user.click(screen.getByRole('button', { name: 'Unemployment in south africa' }))
    expect(api.searchPapers).toHaveBeenCalledWith('unemployment in south africa', 1, 20, {}, 'topic', 'relevance', true)
  })

  it('removes one search with its own button', async () => {
    const user = renderPage()
    await user.click(screen.getByRole('button', { name: 'Remove recent search AI in healthcare' }))
    expect(screen.queryByRole('button', { name: 'AI in healthcare' })).toBeNull()
    expect(JSON.parse(localStorage.getItem('research_library_recent_searches')!)).toEqual(['unemployment in south africa', 'Albert Bandura'])
  })

  it('clears all, and Undo puts them back', async () => {
    const user = renderPage()
    await user.click(screen.getByRole('button', { name: 'Clear recent searches' }))
    expect(screen.queryByRole('heading', { name: 'Recent searches' })).toBeNull()
    expect(localStorage.getItem('research_library_recent_searches')).toBeNull()
    expect(screen.getByRole('status').textContent).toMatch(/Recent searches cleared/)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('button', { name: 'AI in healthcare' })).toBeTruthy()
    expect(JSON.parse(localStorage.getItem('research_library_recent_searches')!)).toHaveLength(3)
  })
})

describe('regions', () => {
  it('says which countries were searched, searches the region word alone on request, and expands again for a new query', async () => {
    api.searchPapers.mockImplementation(async (query: string, _page: number, _size: number, _filters: unknown, _mode: string, _sort: string, expand = true) => ({
      query, results: [], page: 1, pageSize: 20, totalReturned: 0,
      regions: /africa/i.test(query) ? [{ name: 'Africa', countryCount: 54, expanded: expand }] : [],
    }))
    const user = renderPage()
    await user.type(box(), 'software testing in africa{Enter}')
    expect(await screen.findByText('Including the 54 countries of Africa')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Search only "Africa"' }))
    await waitFor(() => expect(api.searchPapers).toHaveBeenLastCalledWith('software testing in africa', 1, 20, {}, 'topic', 'relevance', false))
    expect(await screen.findByText('Only papers that name Africa itself')).toBeTruthy()

    await user.clear(box())
    await user.type(box(), 'mobile money in africa{Enter}')
    await waitFor(() => expect(api.searchPapers).toHaveBeenLastCalledWith('mobile money in africa', 1, 20, {}, 'topic', 'relevance', true))
  })
})
