// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { CitationDto, ResolvedCitation } from '../../types/citation'
import { useCitationStore } from '../../store/citationStore'
import { citationRecordInText, citationRecordReference } from '../../lib/csl/citationRecord'
import { EXAMPLE_DOI } from '../../lib/citationExample'

const api = vi.hoisted(() => ({ getLibrary: vi.fn(), resolve: vi.fn(), save: vi.fn(), update: vi.fn(), delete: vi.fn() }))
vi.mock('../../api/citation', () => ({ citationApi: api }))
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }))
vi.mock('../../store/webLibraryStore', () => ({ useWebLibraryStore: () => ({ documents: [], hasLoaded: true, loadDocuments: vi.fn() }) }))

import CitationPage from './CitationPage'

const base = { itemType: 'journal', authors: [{ firstName: 'Jane', middleInitial: 'A.', lastName: 'Smith' }], title: 'Learning analytics in practice',
  publicationYear: 2023, journalName: 'Journal of Testing', volume: '12', issue: '3', pages: '45–67', doi: '10.1016/j.x.2023.001', url: null, publisher: null }
const resolved = (over: Partial<ResolvedCitation> = {}): ResolvedCitation => ({ ...base, apa7: '', harvard: '', ieee: '', mla: '', chicago: '', vancouver: '', source: 'crossref', confidence: 'high', ...over })
const saved = (id: string, over: Partial<CitationDto> = {}): CitationDto => ({ ...base, id, cachedApa7: null, cachedHarvard: null, cachedIeee: null, cachedMla: null, cachedChicago: null, cachedVancouver: null, createdAt: `2026-01-0${id}`, ...over })

const mount = (library: CitationDto[] = []) => {
  api.getLibrary.mockResolvedValue(library)
  return render(<MemoryRouter><CitationPage /></MemoryRouter>)
}
const input = () => screen.getByLabelText(/Paste a DOI, URL or reference/i) as HTMLTextAreaElement
const type = (v: string) => fireEvent.change(input(), { target: { value: v } })
const getCitation = () => screen.getByRole('button', { name: /^Get citation$/ })
const lookup = async (v: string) => { type(v); await act(async () => { fireEvent.click(getCitation()) }) }

beforeEach(() => {
  localStorage.clear()
  useCitationStore.setState({ citations: [], resolved: null, selectedId: null, isLoading: false })
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
  Object.values(api).forEach(f => f.mockReset())
})
afterEach(() => { cleanup(); vi.useRealTimers() })

vi.setConfig({ testTimeout: 30000 })

describe('Citation Generator layout', () => {
  it('has one smart input, one primary add button, no tabs, no Resolve, and a visible style selector', async () => {
    mount(); await screen.findByText(/No references yet/)
    expect(screen.queryByRole('button', { name: /^(DOI|URL|Paste Text)$/ })).toBeNull()
    expect(screen.queryByText(/^Resolve$/)).toBeNull()
    expect(screen.queryByText(/\+ Add/)).toBeNull()
    expect(screen.queryByRole('button', { name: /^\+?\s*Add$/ })).toBeNull()
    expect(screen.getAllByRole('button', { name: /^Get citation$/ })).toHaveLength(1)
    expect(screen.getByLabelText(/Citation style/i)).toBeTruthy()
    expect(screen.queryAllByRole('heading', { name: /^Citations?$/ })).toHaveLength(0)
  })

  it('shows one instruction line and a labelled example in the selected style, and gives the disabled button a reason', async () => {
    mount(); await screen.findByText(/No references yet/)
    expect(screen.getAllByText(/Paste a DOI, URL or reference/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/Example · APA 7/)).toBeTruthy()
    expect(screen.queryByText(/Resolve a citation/)).toBeNull()
    expect(getCitation().getAttribute('aria-disabled')).toBe('true')
    expect(screen.getByText('Paste a DOI, URL or reference to continue.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Citation style/i), { target: { value: 'ieee' } })
    expect(screen.getByText(/Example · IEEE/)).toBeTruthy()
  })

  it('disables Export with a reason on an empty library, and offers Copy, Word, RIS and BibTeX once there is a reference', async () => {
    mount(); await screen.findByText(/No references yet/)
    const exportBtn = screen.getByRole('button', { name: /Export/ })
    expect(exportBtn.getAttribute('aria-disabled')).toBe('true')
    expect(exportBtn.getAttribute('title')).toBe('Save a reference to export')
    cleanup(); useCitationStore.setState({ citations: [] })
    mount([saved('1')]); await screen.findByText(/1 reference/)
    fireEvent.click(screen.getByRole('button', { name: /Export/ }))
    const menu = screen.getByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map(i => i.textContent)).toEqual(['Copy all (APA 7)', 'Word (.docx, APA 7)', 'RIS (.ris)', 'BibTeX (.bib)'])
  })
})

describe('polish pass', () => {
  it('Get citation is a muted tint when empty and solid purple with text, with matching aria-disabled', async () => {
    mount(); await screen.findByText(/No references yet/)
    const tokens = (el: HTMLElement) => el.className.split(/\s+/)
    const empty = getCitation()
    const emptyClass = empty.className // React reuses the element, so keep the string
    expect(empty.getAttribute('aria-disabled')).toBe('true')
    expect(tokens(empty)).toContain('bg-purple-tint')
    expect(tokens(empty)).toContain('cursor-not-allowed')
    expect(tokens(empty)).not.toContain('bg-purple-accent')
    type('10.1016/j.x.2023.001')
    const ready = getCitation()
    expect(ready.getAttribute('aria-disabled')).toBe('false')
    expect(tokens(ready)).toContain('bg-purple-accent')
    expect(tokens(ready)).toContain('hover:bg-purple-deep')
    expect(tokens(ready)).not.toContain('bg-purple-tint')
    expect(ready.className).not.toBe(emptyClass)
  })

  it('does nothing when clicked while empty, and stays purple with "Getting citation…" while loading', async () => {
    mount(); await screen.findByText(/No references yet/)
    fireEvent.click(getCitation())
    expect(api.resolve).not.toHaveBeenCalled()
    let release: (r: ResolvedCitation) => void = () => {}
    api.resolve.mockReturnValue(new Promise<ResolvedCitation>(r => { release = r }))
    type('10.1016/j.x.2023.001')
    await act(async () => { fireEvent.click(getCitation()) })
    const busy = screen.getByRole('button', { name: /Getting citation…/ })
    expect(busy.getAttribute('aria-disabled')).toBe('true')
    expect(busy.className.split(/\s+/)).toContain('bg-purple-accent')
    await act(async () => { release(resolved()) })
  })

  it('has no search box, sort or count at zero references, and shows them once there is one', async () => {
    mount(); await screen.findByText(/No references yet\. Saved references appear here\./)
    expect(screen.queryByLabelText('Search your references')).toBeNull()
    expect(screen.queryByLabelText('Sort references')).toBeNull()
    expect(screen.queryByText(/0 references/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Add from Research Library' })).toBeTruthy()
    cleanup(); useCitationStore.setState({ citations: [] })
    mount([saved('1')]); await screen.findByText(/1 reference/)
    expect(screen.getByLabelText('Search your references')).toBeTruthy()
    expect(screen.getByLabelText('Sort references')).toBeTruthy()
  })

  it('uses one DOI constant for the placeholder and the example, and the example follows the style', async () => {
    mount(); await screen.findByText(/No references yet/)
    expect(input().placeholder).toBe(EXAMPLE_DOI)
    expect(screen.getByText(new RegExp(EXAMPLE_DOI.replace(/\./g, '\\.')))).toBeTruthy()
    expect(screen.getByText(/Example · APA 7/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Citation style/i), { target: { value: 'vancouver' } })
    expect(screen.getByText(/Example · Vancouver/)).toBeTruthy()
  })

  it('stops password managers decorating the field, and uses the new header copy', async () => {
    mount(); await screen.findByText(/No references yet/)
    expect(input().getAttribute('autocomplete')).toBe('off')
    expect(input().getAttribute('data-lpignore')).toBe('true')
    expect(screen.getByText('Turn a DOI, URL or text into a formatted reference.')).toBeTruthy()
    expect(screen.getByText('Citation style').closest('label')!.className).toContain('whitespace-nowrap')
  })

  it('keeps Get citation in the Tab order, in the order style, input, Get citation, Add several, Import file', async () => {
    mount(); await screen.findByText(/No references yet/)
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('select, textarea, button, input'))
    const at = (el: Element) => nodes.indexOf(el as HTMLElement)
    const style = screen.getByLabelText(/Citation style/i), get = getCitation()
    const several = screen.getByRole('button', { name: 'Add several' }), imp = screen.getByRole('button', { name: /Import file/ })
    expect([style, input(), get, several, imp].map(at)).toEqual([...[style, input(), get, several, imp].map(at)].sort((a, b) => a - b))
    expect(get.hasAttribute('disabled')).toBe(false) // focusable, so keyboard users can reach it and read the reason
    expect(get.className).toContain('focus-visible:ring-2')
  })
})

describe('smart input', () => {
  it.each([
    ['doi:10.1016/j.x.2023.001', 'doi', '10.1016/j.x.2023.001', 'DOI detected'],
    ['https://doi.org/10.1016/j.x.2023.001', 'doi', '10.1016/j.x.2023.001', 'DOI detected'],
    ['10.1016/j.x.2023.001', 'doi', '10.1016/j.x.2023.001', 'DOI detected'],
    ['https://www.nature.com/articles/abc', 'url', 'https://www.nature.com/articles/abc', 'Web address detected'],
    ['Smith, J. (2023). A title. Journal, 1(2), 3-4.', 'text', 'Smith, J. (2023). A title. Journal, 1(2), 3-4.', 'Reference text detected'],
  ])('%s routes as %s', async (raw, kind, value, label) => {
    mount(); await screen.findByText(/No references yet/)
    api.resolve.mockResolvedValue(resolved())
    type(raw)
    expect(screen.getByText(label)).toBeTruthy()
    await act(async () => { fireEvent.click(getCitation()) })
    expect(api.resolve).toHaveBeenCalledWith(kind, value)
  })

  it('keeps what was typed and says exactly what went wrong', async () => {
    mount(); await screen.findByText(/No references yet/)
    api.resolve.mockRejectedValue({ response: { status: 404 }, message: 'not found' })
    await lookup('10.1016/missing.2023.1')
    expect((await screen.findByRole('alert')).textContent).toContain("This DOI wasn't found. Check it or paste the reference text instead.")
    expect(input().value).toBe('10.1016/missing.2023.1')
  })

  it('adds several references with per-item results and a retryable failure', async () => {
    mount(); await screen.findByText(/No references yet/)
    fireEvent.click(screen.getByRole('button', { name: 'Add several' }))
    api.resolve.mockImplementation(async (_t: string, v: string) => {
      if (v.includes('bad')) throw { response: { status: 404 }, message: 'nope' }
      return resolved({ title: `Title for ${v}` })
    })
    fireEvent.change(screen.getByLabelText(/Paste several references/i), { target: { value: '10.1016/good.2023.1\n10.1016/bad.2023.2' } })
    expect(screen.getByText('2 references found')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Get citations \(2\)/ })) })
    await screen.findByText('Title for 10.1016/good.2023.1')
    expect(screen.getByText(/This DOI wasn't found/)).toBeTruthy()
    api.resolve.mockResolvedValue(resolved({ title: 'Fixed now' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Retry/ })) })
    expect(await screen.findByText('Fixed now')).toBeTruthy()
  })
})

describe('result card', () => {
  it('shows the source badge, the formatted reference and in-text forms from the shared formatter, and reformats on style change', async () => {
    mount(); await screen.findByText(/No references yet/)
    api.resolve.mockResolvedValue(resolved())
    await lookup('10.1016/j.x.2023.001')
    expect(await screen.findByText('Resolved via Crossref')).toBeTruthy()
    const out = () => screen.getByTestId('reference-output').textContent
    expect(out()).toBe(citationRecordReference(base, 'apa7'))
    expect(screen.getByTestId('intext-parenthetical').textContent).toBe(citationRecordInText(base, 'apa7').parenthetical)
    expect(screen.getByTestId('intext-narrative').textContent).toBe(citationRecordInText(base, 'apa7').narrative)
    fireEvent.change(screen.getByLabelText(/Citation style/i), { target: { value: 'ieee' } })
    expect(out()).toBe(citationRecordReference(base, 'ieee'))
    expect(screen.getByText(/Narrative/).parentElement?.textContent).toContain('Not used in IEEE')
  })

  it('updates the output live while editing, and copies the right text', async () => {
    mount(); await screen.findByText(/No references yet/)
    api.resolve.mockResolvedValue(resolved())
    await lookup('10.1016/j.x.2023.001')
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'A different title' } })
    expect(screen.getByTestId('reference-output').textContent).toContain('A different title')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy reference' })) })
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(screen.getByTestId('reference-output').textContent)
    expect(screen.getByRole('status', { hidden: true, name: '' }) ).toBeTruthy()
  })

  it('warns on parsed records and missing fields, leaves them empty, and never applies suggestions silently', async () => {
    mount(); await screen.findByText(/No references yet/)
    api.resolve.mockResolvedValue(resolved({ source: 'parsed-text', confidence: 'low', publicationYear: null, title: 'ALL CAPS TITLE HERE' }))
    await lookup('Smith 2023 something')
    expect(await screen.findByText('Parsed from text. Please verify')).toBeTruthy()
    expect(screen.getByText(/No year found/)).toBeTruthy()
    expect((screen.getByLabelText('Year') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('ALL CAPS TITLE HERE')
    fireEvent.click(screen.getByRole('button', { name: 'Use title case' }))
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('All Caps Title Here')
  })

  it('detects a duplicate by DOI and offers Open existing, Keep both and Merge', async () => {
    mount([saved('1')]); await screen.findByText(/1 reference/)
    api.resolve.mockResolvedValue(resolved({ title: 'Same work, new title' }))
    await lookup('doi:10.1016/J.X.2023.001')
    expect(await screen.findByText(/already in your library/)).toBeTruthy()
    for (const n of ['Open existing', 'Keep both', 'Merge']) expect(screen.getByRole('button', { name: n })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Keep both' }))
    expect(screen.queryByText(/already in your library/)).toBeNull()
  })

  it('saves to the library and shows the saved state with Undo', async () => {
    mount(); await screen.findByText(/No references yet/)
    api.resolve.mockResolvedValue(resolved())
    api.save.mockImplementation(async (d: object) => saved('9', d as Partial<CitationDto>))
    await lookup('10.1016/j.x.2023.001')
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'Save to library' })) })
    expect(api.save).toHaveBeenCalledTimes(1)
    expect(Object.keys(api.save.mock.calls[0][0])).not.toContain('apa7')
    expect(await screen.findByText('Saved to your library')).toBeTruthy()
    expect(screen.getByText(/1 reference/)).toBeTruthy()
    api.delete.mockResolvedValue(undefined)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Undo' })) })
    expect(api.delete).toHaveBeenCalledWith('9')
  })
})

describe('library', () => {
  const lib = [saved('1', { title: 'Zebra studies', authors: [{ firstName: 'A', middleInitial: '', lastName: 'Young' }], publicationYear: 2019, doi: null }),
    saved('2', { title: 'Apple growth', authors: [{ firstName: 'B', middleInitial: '', lastName: 'Adams' }], publicationYear: 2022, doi: null }),
    saved('3', { title: 'Mango yield', authors: [{ firstName: 'C', middleInitial: '', lastName: 'Moyo' }], publicationYear: 2020, doi: null })]
  const order = () => screen.getAllByRole('button', { name: /Young|Adams|Moyo/ }).filter(b => b.hasAttribute('data-row')).map(b => b.textContent?.match(/Young|Adams|Moyo/)![0])

  it('searches and sorts', async () => {
    mount(lib); await screen.findByText(/3 references/)
    expect(order()).toEqual(['Moyo', 'Adams', 'Young']) // recently added: newest first
    fireEvent.change(screen.getByLabelText('Sort references'), { target: { value: 'author' } })
    expect(order()).toEqual(['Adams', 'Moyo', 'Young'])
    fireEvent.change(screen.getByLabelText('Sort references'), { target: { value: 'year' } })
    expect(order()).toEqual(['Adams', 'Moyo', 'Young'])
    fireEvent.change(screen.getByLabelText('Search your references'), { target: { value: 'mango' } })
    expect(order()).toEqual(['Moyo'])
  })

  it('bulk deletes only after confirmation, waits for the Undo window, and Undo never calls the API', async () => {
    mount(lib); await screen.findByText(/3 references/)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    fireEvent.click(screen.getByLabelText(/Select Young/)); fireEvent.click(screen.getByLabelText(/Select Adams/))
    expect(screen.getByText('2 selected')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/ }))
    expect(screen.getByText(/Delete 2\?/)).toBeTruthy()
    fireEvent.click(within(screen.getByRole('toolbar')).getAllByRole('button', { name: 'Delete' })[0])
    expect(screen.getByText(/1 reference/)).toBeTruthy()
    expect(api.delete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByText(/3 references/)).toBeTruthy()
    await act(async () => { vi.advanceTimersByTime(9000) })
    expect(api.delete).not.toHaveBeenCalled()
  })

  it('deletes for real once the Undo window closes', async () => {
    mount(lib); await screen.findByText(/3 references/)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    api.delete.mockResolvedValue(undefined)
    fireEvent.click(screen.getByLabelText(/Select Young/))
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/ }))
    fireEvent.click(within(screen.getByRole('toolbar')).getAllByRole('button', { name: 'Delete' })[0])
    await act(async () => { vi.advanceTimersByTime(8500) })
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('1'))
  })

  it('selecting a saved reference shows the same card, formatted in the chosen style', async () => {
    mount(lib); await screen.findByText(/3 references/)
    fireEvent.click(screen.getAllByRole('button', { name: /Adams/ }).find(b => b.hasAttribute('data-row'))!)
    expect(screen.getByTestId('reference-output').textContent).toBe(citationRecordReference(lib[1], 'apa7'))
    expect(screen.getByText('Saved reference')).toBeTruthy()
  })
})
