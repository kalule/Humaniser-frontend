// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { PaperDetails } from '../../types/researchLibrary'

const api = vi.hoisted(() => ({ getPaper: vi.fn(), recordAccess: vi.fn(), resolve: vi.fn(), getLibrary: vi.fn(), save: vi.fn() }))
vi.mock('../../api/researchLibrary', () => ({ researchLibraryApi: { getPaper: api.getPaper, recordAccess: api.recordAccess } }))
vi.mock('../../api/citation', () => ({ citationApi: { resolve: api.resolve, getLibrary: api.getLibrary, save: api.save } }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

import { PaperDetailsDrawer } from './PaperDetailsDrawer'

export const details = (over: Partial<PaperDetails> = {}): PaperDetails => ({
  id: 'w1', doi: '10.1111/j.1813-6982.2010.01250.x', title: 'FORMAL–INFORMAL ECONOMY LINKAGES AND UNEMPLOYMENT IN SOUTH AFRICA', type: 'article',
  authors: [{ name: 'Rob Davies', affiliations: [] }, { name: 'James Thurlow', affiliations: [] }], publicationDate: '2010-12-01', publicationYear: 2010,
  source: { name: 'South African Journal of Economics', volume: '78', issue: '4', pages: '551-569', issn: [] }, abstract: 'An abstract.', citationCount: 131,
  topics: [], keywords: [], openAccess: { isOpenAccess: true }, identifiers: {},
  fullText: { status: 'landing_page_only', canOpenInViewer: false, landingPageUrl: 'https://example.org/p', isOpenAccess: true },
  library: { isSaved: true, collections: [] }, provenance: [], ...over,
})

const nav = () => ({ index: 2, total: 20, onPrev: vi.fn(), onNext: vi.fn() })
const setup = (props: Partial<Parameters<typeof PaperDetailsDrawer>[0]> = {}) => render(
  <MemoryRouter><PaperDetailsDrawer workId="w1" onClose={vi.fn()} onOpenPdf={vi.fn()} {...props} /></MemoryRouter>,
)

beforeEach(() => {
  localStorage.clear()
  api.getPaper.mockResolvedValue(details()); api.recordAccess.mockResolvedValue(undefined); api.resolve.mockRejectedValue(new Error('offline'))
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('PaperDetailsDrawer', { timeout: 60000 }, () => {
  it('is titled "Paper details", with no Research Library label, and states where the paper is in the library', async () => {
    setup()
    expect(await screen.findByText('Formal–informal economy linkages and unemployment in South Africa')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Paper details' })).toBeTruthy()
    expect(screen.queryByText(/research library/i)).toBeNull()
    expect(screen.getByTestId('library-status').textContent).toBe('In your Library · Collections: none')
  })

  it('shows the date as "1 Dec 2010", the pages, and the DOI with a copy button', async () => {
    setup()
    await screen.findByText('Published')
    expect(screen.getByText('1 Dec 2010')).toBeTruthy()
    expect(screen.getByText('Pages').nextElementSibling?.textContent).toBe('551-569')
    fireEvent.click(screen.getByRole('button', { name: 'Copy DOI to clipboard' }))
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('10.1111/j.1813-6982.2010.01250.x'))
  })

  it('offers Cite, Copy DOI and View source, and Open PDF only when a PDF can be opened', async () => {
    setup()
    await screen.findByRole('button', { name: /cite/i })
    expect(screen.getByRole('link', { name: /view source/i })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /open pdf/i })).toBeNull()
    cleanup()
    api.getPaper.mockResolvedValue(details({ fullText: { status: 'open_access_pdf', canOpenInViewer: true, isOpenAccess: true, landingPageUrl: 'https://example.org/p' } }))
    setup()
    expect(await screen.findByRole('button', { name: /open pdf/i })).toBeTruthy()
  })

  it('moves with the buttons and the arrow keys, J and K, and shows the position', async () => {
    const navigation = nav(); setup({ navigation })
    await screen.findByRole('button', { name: /cite/i })
    expect(screen.getByText('3 of 20')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next paper' })); expect(navigation.onNext).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Previous paper' })); expect(navigation.onPrev).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(window, { key: 'ArrowRight' }); fireEvent.keyDown(window, { key: 'j' })
    expect(navigation.onNext).toHaveBeenCalledTimes(3)
    fireEvent.keyDown(window, { key: 'ArrowLeft' }); fireEvent.keyDown(window, { key: 'K' })
    expect(navigation.onPrev).toHaveBeenCalledTimes(3)
  })

  it('leaves the keys alone while someone is typing or the Cite popover is open, and when keys are disabled', async () => {
    const navigation = nav(); const onClose = vi.fn()
    const { rerender } = render(<MemoryRouter><input aria-label="notes" /><PaperDetailsDrawer workId="w1" onClose={onClose} onOpenPdf={vi.fn()} navigation={navigation} /></MemoryRouter>)
    await screen.findByRole('button', { name: 'Cite' })
    fireEvent.keyDown(screen.getByLabelText('notes'), { key: 'j' })
    expect(navigation.onNext).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cite' }))
    await screen.findByRole('dialog', { name: 'Cite this paper' })
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(navigation.onNext).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cite this paper' })).toBeNull())
    expect(onClose).not.toHaveBeenCalled()
    rerender(<MemoryRouter><PaperDetailsDrawer workId="w1" onClose={onClose} onOpenPdf={vi.fn()} navigation={navigation} keysEnabled={false} /></MemoryRouter>)
    fireEvent.keyDown(window, { key: 'Escape' }); fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(onClose).not.toHaveBeenCalled(); expect(navigation.onNext).not.toHaveBeenCalled()
  })

  it('closes on Escape, and as a side panel does not lock the page or take focus', async () => {
    const onClose = vi.fn()
    const { container } = setup({ onClose, variant: 'inline' })
    await screen.findByRole('button', { name: /cite/i })
    expect(document.body.style.overflow).toBe('')
    expect(within(container).queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('complementary', { name: 'Paper details' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('says when the paper is not in the library', async () => {
    api.getPaper.mockResolvedValue(details({ library: { isSaved: false, collections: [] } }))
    setup()
    await waitFor(() => expect(screen.getByTestId('library-status').textContent).toBe('Not in your Library'))
  })
})
