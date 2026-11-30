// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

const api = vi.hoisted(() => ({ resolve: vi.fn(), getLibrary: vi.fn(), save: vi.fn(), getPaper: vi.fn() }))
vi.mock('../../api/citation', () => ({ citationApi: { resolve: api.resolve, getLibrary: api.getLibrary, save: api.save } }))
vi.mock('../../api/researchLibrary', () => ({ researchLibraryApi: { getPaper: api.getPaper } }))

import { clearEnrichmentCache } from '../../lib/paper/canonicalPaper'
import { CitePopover } from './CitePopover'

const paper = { title: 'FORMAL–INFORMAL ECONOMY LINKAGES AND UNEMPLOYMENT IN SOUTH AFRICA', authors: ['Rob Davies', 'James Thurlow'], year: 2010,
  journal: 'South African Journal of Economics', doi: '10.1111/j.1813-6982.2010.01250.x', workType: 'article' }
const crossref = { itemType: 'journal', authors: [{ firstName: 'Rob', middleInitial: '', lastName: 'Davies' }, { firstName: 'James', middleInitial: '', lastName: 'Thurlow' }],
  title: 'Formal–informal economy linkages and unemployment in South Africa', publicationYear: 2010, journalName: 'South African Journal of Economics',
  volume: '78', issue: '4', pages: null, doi: '10.1111/j.1813-6982.2010.01250.x', url: null, publisher: null }

function Where() { const l = useLocation(); return <p data-testid="where">{l.pathname}|{JSON.stringify((l.state as { prefill?: { volume?: string } } | null)?.prefill?.volume ?? null)}</p> }
const setup = () => render(
  <MemoryRouter initialEntries={['/app/literature-search']}>
    <Routes><Route path="*" element={<><CitePopover paper={paper} /><button>Elsewhere</button><Where /></>} /></Routes>
  </MemoryRouter>,
)
const openIt = async () => { fireEvent.click(screen.getByRole('button', { name: /cite/i })); await screen.findByRole('dialog', { name: /cite this paper/i }) }

describe('CitePopover', { timeout: 60000 }, () => {
  beforeEach(() => {
    localStorage.clear(); clearEnrichmentCache(); api.resolve.mockResolvedValue(crossref); api.getLibrary.mockResolvedValue([]); api.save.mockResolvedValue({ id: 'c1' })
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
  })
  afterEach(() => { cleanup(); vi.clearAllMocks() })

  it('shows a sentence-case reference with the journal in italics and the volume and issue found by the lookup', async () => {
    setup(); await openIt()
    await waitFor(() => expect(screen.getByTestId('cite-reference').textContent).toContain('78(4)'))
    const ref = screen.getByTestId('cite-reference')
    expect(ref.textContent).toContain('Formal–informal economy linkages and unemployment in South Africa')
    expect(ref.textContent).not.toContain('FORMAL')
    expect(ref.querySelector('i')?.textContent).toBe('South African Journal of Economics')
    expect(ref.querySelector('a')?.getAttribute('href')).toBe('https://doi.org/10.1111/j.1813-6982.2010.01250.x')
    expect(screen.getByRole('note').textContent).toContain('Incomplete: missing pages')
  })

  it('switches between parenthetical and narrative in-text forms', async () => {
    setup(); await openIt()
    expect(screen.getByTestId('cite-in-text').textContent).toBe('(Davies & Thurlow, 2010)')
    fireEvent.click(screen.getByRole('radio', { name: /narrative/i }))
    expect(screen.getByTestId('cite-in-text').textContent).toBe('Davies & Thurlow (2010)')
  })

  it('copies the reference, shows Copied for a moment and announces it', async () => {
    setup(); await openIt()
    await waitFor(() => expect(screen.getByTestId('cite-reference').textContent).toContain('78(4)'))
    fireEvent.click(screen.getAllByRole('button', { name: 'Copy' })[0])
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('78(4)')))
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy()
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Reference copied.'))
  })

  it('opens the generator with the enriched paper when Edit details is chosen', async () => {
    setup(); await openIt()
    await waitFor(() => expect(screen.getByRole('note')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Edit details' }))
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/app/citations|"78"'))
  })

  it('closes on Escape and returns focus to the Cite button', async () => {
    setup(); await openIt()
    act(() => { fireEvent.keyDown(document, { key: 'Escape' }) })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /cite/i }))
  })

  it('closes on a click outside without swallowing it, and from the close button', async () => {
    setup(); await openIt()
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Elsewhere' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await openIt()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('adds the paper to the references once, and says so when it is already there', async () => {
    setup(); await openIt()
    await waitFor(() => expect(screen.getByTestId('cite-reference').textContent).toContain('78(4)'))
    fireEvent.click(screen.getByRole('button', { name: 'Add to references' }))
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1))
    expect(api.save.mock.calls[0][0]).toMatchObject({ title: crossref.title, volume: '78', issue: '4', itemType: 'journal' })
    expect(await screen.findByRole('button', { name: 'In your references' })).toBeTruthy()
  })
})
