// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const searchPapers = vi.fn(async (query: string) => ({ query, results: [], page: 1, pageSize: 20, totalReturned: 0 }))

vi.mock('../../api/webLibrary', () => ({
  webLibraryApi: {
    searchPapers: (...args: unknown[]) => searchPapers(...(args as [string])),
    getCollections: vi.fn(async () => []),
  },
}))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const { default: FindPapersPage } = await import('./FindPapersPage')
const { useWebLibraryStore } = await import('../../store/webLibraryStore')

const renderPage = () => {
  const user = userEvent.setup()
  render(<MemoryRouter initialEntries={['/app/literature-search']}><FindPapersPage /></MemoryRouter>)
  return user
}

beforeEach(() => {
  localStorage.clear()
  searchPapers.mockClear()
  useWebLibraryStore.getState().clearSearch()
  useWebLibraryStore.setState({ searchFilters: {}, searchMode: 'topic', searchSort: 'relevance', searchResolvedMode: 'topic' })
})
afterEach(() => cleanup())

describe('Find Papers search', () => {
  it('an example pill fills the input and runs the search', async () => {
    const user = renderPage()
    await user.click(screen.getByRole('button', { name: 'How do LLMs affect medical diagnosis?' }))

    expect((screen.getByRole('textbox', { name: 'Search scholarly literature' }) as HTMLInputElement).value).toBe('How do LLMs affect medical diagnosis?')
    expect(searchPapers).toHaveBeenCalledWith('How do LLMs affect medical diagnosis?', 1, 20, {}, 'topic', 'relevance', true)
    expect(await screen.findByText('No papers found for "How do LLMs affect medical diagnosis?"')).toBeTruthy()
  })

  it('the DOI example switches to DOI mode and searches the DOI', async () => {
    const user = renderPage()
    await user.click(screen.getByRole('button', { name: '10.1016/j.jbi.2022.104222' }))
    expect(screen.getByRole('radio', { name: 'DOI' }).getAttribute('aria-checked')).toBe('true')
    expect(searchPapers).toHaveBeenCalledWith('10.1016/j.jbi.2022.104222', 1, 20, {}, 'topic', 'relevance', true)
  })

  it('the Search button submits too, and the mode changes the placeholder', async () => {
    const user = renderPage()
    const box = screen.getByRole('textbox', { name: 'Search scholarly literature' }) as HTMLInputElement
    expect(box.placeholder).toBe('Ask a research question or enter keywords')
    await user.click(screen.getByRole('radio', { name: 'Title' })); expect(box.placeholder).toBe('Paper title')
    await user.click(screen.getByRole('radio', { name: 'Author' })); expect(box.placeholder).toBe('Author name')
    await user.type(box, 'Bandura')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(searchPapers).toHaveBeenCalledWith('Bandura', 1, 20, {}, 'author', 'relevance', true)
  })

  it('a pasted link loses its utm_ parameters, and a DOI link switches to DOI mode', () => {
    renderPage()
    const box = screen.getByRole('textbox', { name: 'Search scholarly literature' }) as HTMLInputElement
    fireEvent.paste(box, { clipboardData: { getData: () => 'https://doi.org/10.1016/j.jbi.2022.104222?utm_source=x&utm_medium=email&ref=1' } })
    expect(box.value).toBe('https://doi.org/10.1016/j.jbi.2022.104222?ref=1')
    expect(screen.getByRole('radio', { name: 'DOI' }).getAttribute('aria-checked')).toBe('true')
  })

  it('focuses the box on load without opening anything', () => {
    renderPage()
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Search scholarly literature' }))
    expect(screen.queryByRole('note')).toBeNull(); expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Search is disabled only while the box is empty, and Enter submits', async () => {
    const user = renderPage()
    const button = screen.getByRole('button', { name: 'Search' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)

    await user.type(screen.getByRole('textbox', { name: 'Search scholarly literature' }), 'hiv schooling{Enter}')
    expect(button.disabled).toBe(false)
    expect(searchPapers).toHaveBeenCalledWith('hiv schooling', 1, 20, {}, 'topic', 'relevance', true)
  })

  it('examples and recent searches are separate groups, and the empty ones are not drawn', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'Try an example' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Recent searches' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull()
    cleanup()
    localStorage.setItem('research_library_recent_searches', JSON.stringify(['AI in healthcare']))
    renderPage()
    const recent = screen.getByRole('heading', { name: 'Recent searches' }).closest('section')!
    expect(recent.contains(screen.getByRole('button', { name: 'AI in healthcare' }))).toBe(true)
    expect(recent.contains(screen.getByRole('button', { name: 'How do LLMs affect medical diagnosis?' }))).toBe(false)
  })

  it('applying filters re-runs the current search with them, and a chip removes one', async () => {
    // Also guards a real bug: the Filters button sits inside the search form and used to submit it.
    const user = renderPage()
    await user.type(screen.getByRole('textbox', { name: 'Search scholarly literature' }), 'hiv{Enter}')

    await user.click(screen.getByRole('button', { name: 'Filters' }))
    expect(searchPapers).toHaveBeenCalledTimes(1)
    await user.type(screen.getByRole('spinbutton', { name: 'From year' }), '2015')
    await user.click(screen.getByRole('checkbox', { name: /Open access only/ }))
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))

    expect(searchPapers).toHaveBeenLastCalledWith('hiv', 1, 20, { yearFrom: 2015, openAccess: true }, 'topic', 'relevance', true)
    await user.click(screen.getByRole('button', { name: 'Remove filter Date from 2015' }))
    expect(searchPapers).toHaveBeenLastCalledWith('hiv', 1, 20, { openAccess: true }, 'topic', 'relevance', true)
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(searchPapers).toHaveBeenLastCalledWith('hiv', 1, 20, {}, 'topic', 'relevance', true)
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull()
  })

  it('stale filters stay visible on the empty state, centred, and clear all empties the row', async () => {
    useWebLibraryStore.setState({ searchFilters: { yearFrom: 2020, yearTo: 2023, openAccess: true } })
    const user = renderPage()
    const row = screen.getByRole('group', { name: 'Active filters' })
    expect(row.className).toContain('justify-center')
    expect(screen.getByRole('button', { name: 'Remove filter Date 2020–2023' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove filter Access Open access' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(screen.queryByRole('group', { name: 'Active filters' })).toBeNull()
  })

  it('switching to Author re-runs the search as an author search', async () => {
    const user = renderPage()
    await user.type(screen.getByRole('textbox', { name: 'Search scholarly literature' }), 'Albert Bandura{Enter}')
    await user.click(screen.getByRole('radio', { name: 'Author' }))
    expect(searchPapers).toHaveBeenLastCalledWith('Albert Bandura', 1, 20, {}, 'author', 'relevance', true)
  })

  it('selected papers are saved together from the selection bar', async () => {
    const result = (id: string, isSaved = false) => ({
      canonicalId: id, title: `Paper ${id}`, authors: ['A. Author'], year: 2020, isRetracted: false, isSaved, collectionIds: [],
    })
    searchPapers.mockImplementationOnce(async (query: string) => ({
      query, results: [result('a'), result('b'), result('c', true)], page: 1, pageSize: 20, totalReturned: 3,
    }) as never)
    const user = renderPage()
    await user.type(screen.getByRole('textbox', { name: 'Search scholarly literature' }), 'mindfulness{Enter}')

    expect((await screen.findByRole('checkbox', { name: 'Paper c is already in your library' }) as HTMLInputElement).disabled).toBe(true)
    await user.click(screen.getByRole('checkbox', { name: 'Select all unsaved' }))
    expect(screen.getByText('2 selected')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Save to library' }))
    expect(await screen.findByRole('button', { name: 'Save 2 to Library' })).toBeTruthy()
  })
})
