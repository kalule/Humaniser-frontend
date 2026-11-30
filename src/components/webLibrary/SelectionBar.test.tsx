// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { PaperSearchResult } from '../../types/webLibrary'

const download = vi.hoisted(() => vi.fn())
vi.mock('../../lib/citationExport', async orig => ({ ...(await orig<typeof import('../../lib/citationExport')>()), downloadText: download }))

import { clearEnrichmentCache } from '../../lib/paper/canonicalPaper'
import { SelectionBar } from './SelectionBar'

const result = (id: string, family: string): PaperSearchResult => ({
  canonicalId: id, title: `A paper by ${family}`, authors: [`Jo ${family}`], year: 2020, journal: 'Journal of Tests', doi: `10.1234/${id}`,
  isRetracted: false, isSaved: false, collectionIds: [], workType: 'article',
})
const three = [result('a', 'Zulu'), result('b', 'Adams'), result('c', 'Moyo')]
const sources = { resolveDoi: async () => ({ title: 'Resolved', containerTitle: 'Journal of Tests', volume: '9', issue: '2', pages: '10-20' }) }
const setup = (results = three, over: Partial<Parameters<typeof SelectionBar>[0]> = {}) => {
  const props = { onClear: vi.fn(), onSave: vi.fn() }
  render(<SelectionBar results={results} sources={sources} {...props} {...over} />)
  return props
}

describe('SelectionBar', { timeout: 60000 }, () => {
  beforeEach(() => {
    localStorage.clear(); clearEnrichmentCache()
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
  })
  afterEach(() => { cleanup(); vi.clearAllMocks() })

  it('renders nothing until something is selected, then counts and offers Save, Cite and Export', () => {
    const { container } = render(<SelectionBar results={[]} onClear={vi.fn()} onSave={vi.fn()} />)
    expect(container.firstChild).toBeNull()
    cleanup()
    const props = setup()
    expect(screen.getByText('3 selected')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Cite$/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Export/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /save to library/i })); expect(props.onSave).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Clear' })); expect(props.onClear).toHaveBeenCalled()
  })

  it('cites the group as one alphabetical list with the volume, issue and pages found', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /^Cite$/ }))
    const list = await screen.findByTestId('cite-list')
    await waitFor(() => expect(list.textContent).toContain('9(2)'))
    const paragraphs = Array.from(list.querySelectorAll('p')).map(p => p.textContent ?? '')
    expect(paragraphs).toHaveLength(3)
    expect(paragraphs.map(p => p.split(',')[0])).toEqual(['Adams', 'Moyo', 'Zulu'])
  })

  it('copies every reference, and downloads the text, BibTeX and RIS files', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /^Cite$/ }))
    const list = await screen.findByTestId('cite-list')
    await waitFor(() => expect(list.textContent).toContain('9(2)'))
    fireEvent.click(screen.getByRole('button', { name: 'Copy all' }))
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled())
    const copied = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0] as string
    expect(copied.split('\n\n')).toHaveLength(3)
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Download .txt' }))
    expect(download.mock.calls[0][1]).toBe('references.txt')
    fireEvent.click(screen.getByRole('button', { name: 'BibTeX' }))
    expect(download.mock.calls[1][1]).toBe('references.bib'); expect(download.mock.calls[1][0]).toMatch(/volume\s*=\s*\{9\}/)
    fireEvent.click(screen.getByRole('button', { name: 'RIS' }))
    expect(download.mock.calls[2][1]).toBe('references.ris')
  })

  it('exports from the menu after looking up details', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /Export/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /BibTeX/ }))
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1))
    expect(download.mock.calls[0][1]).toBe('references.bib')
    expect(download.mock.calls[0][0]).toMatch(/volume\s*=\s*\{9\}/)
  })
})
