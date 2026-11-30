// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { CitationDto, ResolvedCitation } from '../../types/citation'
import { useCitationStore } from '../../store/citationStore'
import { stripTracking } from '../../lib/citationInput'

const api = vi.hoisted(() => ({ getLibrary: vi.fn(), resolve: vi.fn(), save: vi.fn(), update: vi.fn(), delete: vi.fn() }))
vi.mock('../../api/citation', () => ({ citationApi: api }))
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }))
vi.mock('../../store/webLibraryStore', () => ({ useWebLibraryStore: () => ({ documents: [], hasLoaded: true, loadDocuments: vi.fn() }) }))

import CitationPage from './CitationPage'

// The DOI from the UX review: a Crossref journal article with no volume, issue or pages.
const base = { itemType: 'journal', authors: [{ firstName: 'Godfrey', middleInitial: '', lastName: 'Maake' }],
  title: 'A Performance Management System', publicationYear: 2023, journalName: 'Southern African Business Review',
  volume: null, issue: null, pages: null, doi: '10.25159/1998-8125/13795', url: 'https://doi.org/10.25159/1998-8125/13795', publisher: 'UNISA Press' }
const resolved = (over: Partial<ResolvedCitation> = {}): ResolvedCitation => ({ ...base, apa7: '', harvard: '', ieee: '', mla: '', chicago: '', vancouver: '', source: 'crossref', confidence: 'high', ...over })
const savedDto = (id: string, over: Partial<CitationDto> = {}): CitationDto => ({ ...base, id, cachedApa7: null, cachedHarvard: null, cachedIeee: null, cachedMla: null, cachedChicago: null, cachedVancouver: null, createdAt: '2026-01-01', ...over })

const mount = (library: CitationDto[] = []) => { api.getLibrary.mockResolvedValue(library); return render(<MemoryRouter><CitationPage /></MemoryRouter>) }
const input = () => screen.getByLabelText(/Paste a DOI, URL or reference/i) as HTMLTextAreaElement
const lookup = async (v: string) => {
  fireEvent.change(input(), { target: { value: v } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Generate reference$/ })) })
}

beforeEach(() => {
  localStorage.clear()
  useCitationStore.setState({ citations: [], resolved: null, selectedId: null, isLoading: false })
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
  Object.values(api).forEach(f => f.mockReset())
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })
vi.setConfig({ testTimeout: 30000 })

describe('Citation Generator UX review', () => {
  it('Harvard: a journal article without volume or pages is not labelled Preprint, and changing Type to Preprint adds it', async () => {
    mount(); await screen.findByText(/No references yet/)
    fireEvent.change(screen.getByLabelText(/Citation style/i), { target: { value: 'harvard' } })
    api.resolve.mockResolvedValue(resolved())
    await lookup('10.25159/1998-8125/13795')
    await screen.findByLabelText('Title')
    expect(screen.getByTestId('reference-output').textContent).not.toContain('[Preprint]')
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'preprint' } })
    await waitFor(() => expect(screen.getByTestId('reference-output').textContent).toContain('[Preprint]'))
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'journal' } })
    await waitFor(() => expect(screen.getByTestId('reference-output').textContent).not.toContain('[Preprint]'))
  })

  it('warns about volume, issue and pages in amber, linked by aria-describedby, and the italic journal shows in the preview', async () => {
    mount(); await screen.findByText(/No references yet/)
    fireEvent.change(screen.getByLabelText(/Citation style/i), { target: { value: 'harvard' } })
    api.resolve.mockResolvedValue(resolved())
    await lookup('10.25159/1998-8125/13795')
    expect(await screen.findByText(/Incomplete: missing volume, issue, pages/)).toBeTruthy()
    const volume = screen.getByLabelText('Volume')
    expect(volume.className).toContain('border-amber')
    const hint = document.getElementById(volume.getAttribute('aria-describedby')!)!
    expect(hint.textContent).toBe('Recommended for journal articles')
    expect(screen.getByTestId('reference-output').querySelector('i')?.textContent).toBe('Southern African Business Review')
    fireEvent.change(volume, { target: { value: '12' } })
    expect(screen.getByText(/Incomplete: missing issue, pages/)).toBeTruthy()
  })

  it('offers Harvard versions only for Harvard, applies the choice and remembers it', async () => {
    mount(); await screen.findByText(/No references yet/)
    expect(screen.queryByLabelText('Harvard version')).toBeNull()
    fireEvent.change(screen.getByLabelText(/Citation style/i), { target: { value: 'harvard' } })
    api.resolve.mockResolvedValue(resolved({ volume: '1', issue: '2', pages: '3-4' }))
    await lookup('10.25159/1998-8125/13795')
    await screen.findByLabelText('Title')
    const before = screen.getByTestId('reference-output').textContent
    fireEvent.change(screen.getByLabelText('Harvard version'), { target: { value: 'unisa' } })
    await waitFor(() => expect(screen.getByTestId('reference-output').textContent).not.toBe(before))
    expect(localStorage.getItem('citation-harvard-variant:anon')).toBe('unisa')
    fireEvent.change(screen.getByLabelText(/Citation style/i), { target: { value: 'apa7' } })
    expect(screen.queryByLabelText('Harvard version')).toBeNull()
  })

  it('keeps the save bar sticky and updates the preview live', async () => {
    mount(); await screen.findByText(/No references yet/)
    api.resolve.mockResolvedValue(resolved())
    await lookup('10.25159/1998-8125/13795')
    const save = await screen.findByRole('button', { name: 'Save to library' })
    expect(save.closest('footer')!.className).toMatch(/sticky/)
    expect(save.closest('footer')!.className).toContain('bottom-0')
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Edited title' } })
    await waitFor(() => expect(screen.getByTestId('reference-output').textContent).toContain('Edited title'))
  })

  it('Save & add another saves, clears the input, closes the card and focuses the input', async () => {
    mount(); await screen.findByText(/No references yet/)
    api.resolve.mockResolvedValue(resolved())
    api.save.mockResolvedValue(savedDto('1'))
    await lookup('10.25159/1998-8125/13795')
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /Save & add another/ })) })
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save to library' })).toBeNull())
    expect(input().value).toBe('')
    await waitFor(() => expect(document.activeElement).toBe(input()))
    expect(await screen.findByText('1 reference')).toBeTruthy()
    expect(document.querySelector('[data-id="1"]')).toBeTruthy()
  })

  it('guards an unsaved result: beforeunload while unsaved, and a confirm before Close', async () => {
    mount(); await screen.findByText(/No references yet/)
    api.resolve.mockResolvedValue(resolved())
    const clean = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(clean)
    expect(clean.defaultPrevented).toBe(false)
    await lookup('10.25159/1998-8125/13795')
    await screen.findByLabelText('Title')
    const dirty = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(dirty)
    expect(dirty.defaultPrevented).toBe(true)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    fireEvent.click(screen.getByRole('button', { name: 'Close this reference' }))
    expect(confirm).toHaveBeenCalled()
    expect(screen.getByLabelText('Title')).toBeTruthy()
    confirm.mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Close this reference' }))
    await waitFor(() => expect(screen.queryByLabelText('Title')).toBeNull())
  })

  it('Look up missing fields fills only empty fields and never overwrites edits', async () => {
    mount(); await screen.findByText(/No references yet/)
    api.resolve.mockResolvedValueOnce(resolved())
    await lookup('10.25159/1998-8125/13795')
    fireEvent.change(await screen.findByLabelText('Volume'), { target: { value: '9' } })
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'My own title' } })
    api.resolve.mockResolvedValueOnce(resolved({ volume: '1', issue: '2', pages: '3–4', title: 'Crossref title' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Look up missing fields/ })) })
    await waitFor(() => expect((screen.getByLabelText('Issue') as HTMLInputElement).value).toBe('2'))
    expect((screen.getByLabelText('Volume') as HTMLInputElement).value).toBe('9')
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('My own title')
    expect((screen.getByLabelText('Pages') as HTMLInputElement).value).toBe('3–4')
  })

  it('keeps DOI and URL in step for doi.org links', async () => {
    mount(); await screen.findByText(/No references yet/)
    api.resolve.mockResolvedValue(resolved({ doi: null, url: null }))
    await lookup('Maake 2023 performance management')
    fireEvent.change(await screen.findByLabelText('URL'), { target: { value: 'https://doi.org/10.1234/abc' } })
    expect((screen.getByLabelText('DOI') as HTMLInputElement).value).toBe('10.1234/abc')
    fireEvent.change(screen.getByLabelText('DOI'), { target: { value: '10.2345/def' } })
    expect((screen.getByLabelText('URL') as HTMLInputElement).value).toBe('https://doi.org/10.2345/def')
  })

  it('a failed lookup offers Enter manually, which opens an empty form', async () => {
    mount(); await screen.findByText(/No references yet/)
    api.resolve.mockRejectedValue({ response: { status: 404 }, message: 'nope' })
    await lookup('10.9999/missing')
    fireEvent.click(await screen.findByRole('button', { name: /Enter manually/ }))
    expect((await screen.findByLabelText('Title') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('DOI') as HTMLInputElement).value).toBe('10.9999/missing')
    expect(screen.getByRole('button', { name: 'Save to library' }).hasAttribute('disabled')).toBe(true)
  })

  it('has accessible add tabs that move with the arrow keys', async () => {
    mount(); await screen.findByText(/No references yet/)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map(t => t.textContent)).toEqual(['Single', 'Several', 'Import file', 'From library'])
    expect(screen.getByRole('tablist')).toBeTruthy()
    fireEvent.keyDown(tabs[0], { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Several' }).getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Several' }), { key: 'ArrowLeft' })
    expect(screen.getByRole('tab', { name: 'Single' }).getAttribute('aria-selected')).toBe('true')
  })

  it('shows a status badge per saved reference and scopes Export', async () => {
    mount([savedDto('1'), savedDto('2', { doi: '10.1/b', title: 'Other', createdAt: '2026-01-02' })])
    await screen.findByText('2 references')
    expect(screen.getAllByText('Incomplete').length).toBe(2)
    expect(screen.getByRole('button', { name: /Export all 2/ })).toBeTruthy()
    fireEvent.click(screen.getAllByRole('checkbox', { name: /Select Maake/ })[0])
    expect(screen.getByRole('button', { name: /Export 1 selected/ })).toBeTruthy()
    expect(screen.getByPlaceholderText('Search')).toBeTruthy()
  })

  it('edits authors as rows, including a surname particle, without changing the model', async () => {
    mount(); await screen.findByText(/No references yet/)
    api.resolve.mockResolvedValue(resolved())
    await lookup('10.25159/1998-8125/13795')
    fireEvent.click(await screen.findByRole('button', { name: /Add author/ }))
    const surname = screen.getByLabelText('Author 2 surname'), given = screen.getByLabelText('Author 2 given names')
    fireEvent.change(surname, { target: { value: 'van der Berg' } })
    fireEvent.change(given, { target: { value: 'Jan P.' } })
    await waitFor(() => expect(screen.getByTestId('reference-output').textContent).toContain('van der Berg'))
    fireEvent.click(screen.getByRole('button', { name: 'Move author 2 up' }))
    expect((screen.getByLabelText('Author 1 surname') as HTMLInputElement).value).toBe('van der Berg')
  })
})

describe('stripTracking', () => {
  it('removes utm_* and click ids but keeps other parameters', () => {
    expect(stripTracking('https://x.org/a?id=5&utm_source=n&utm_medium=e&fbclid=z')).toBe('https://x.org/a?id=5')
  })
})
