// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { PaperSearchResult } from '../../types/webLibrary'

// The Cite popover has its own tests and loads CSL; the card only needs to place its button.
vi.mock('./CitePopover', () => ({ CitePopover: () => <button>Cite</button> }))
import { PaperSearchResultCard } from './PaperSearchResultCard'

const result = (over: Partial<PaperSearchResult> = {}): PaperSearchResult => ({
  canonicalId: 'w1', title: 'FORMAL–INFORMAL ECONOMY LINKAGES AND UNEMPLOYMENT IN SOUTH AFRICA', authors: ['Rob Davies', 'James Thurlow'], year: 2010,
  journal: 'South African Journal of Economics', abstract: 'An abstract.', citationCount: 131, isRetracted: false, isSaved: false, collectionIds: [],
  workType: 'article', sourceEngine: 'OpenAlex', contentLevel: 'abstract', ...over,
})
const setup = (over: Partial<PaperSearchResult> = {}, props: Partial<Parameters<typeof PaperSearchResultCard>[0]> = {}) => {
  const onDetails = vi.fn()
  render(<MemoryRouter><PaperSearchResultCard result={result(over)} onSave={vi.fn()} onDetails={onDetails} {...props} /></MemoryRouter>)
  return { onDetails }
}
afterEach(cleanup)

describe('PaperSearchResultCard', () => {
  it('shows the title as a link in sentence case, and opens the panel on a plain click only', () => {
    const { onDetails } = setup({}, { detailsHref: '?paper=w1' })
    const link = screen.getByRole('link', { name: 'Formal–informal economy linkages and unemployment in South Africa' })
    expect(link.getAttribute('href')).toBe('?paper=w1')
    fireEvent.click(link, { ctrlKey: true }); expect(onDetails).not.toHaveBeenCalled()
    fireEvent.click(link, { button: 1 }); expect(onDetails).not.toHaveBeenCalled()
    fireEvent.click(link); expect(onDetails).toHaveBeenCalledTimes(1)
  })

  it('says which of the question subjects a partial match does not mention, and nothing for a full match', () => {
    setup({ unmatchedSubjects: ['professional autonomy', 'learner performance'] })
    expect(screen.getByText('Partly matches')).toBeTruthy()
    expect(screen.getByText(/does not mention professional autonomy, learner performance/)).toBeTruthy()
    cleanup()
    setup({ unmatchedSubjects: null })
    expect(screen.queryByText('Partly matches')).toBeNull()
  })

  it('turns the meta line into badges: type, availability, cited by, with the source quieter', () => {
    setup()
    expect(screen.getByText('Article')).toBeTruthy()
    expect(screen.getByText('Abstract')).toBeTruthy()
    expect(screen.getByText('Cited by 131')).toBeTruthy()
    expect(screen.getByText('via OpenAlex').className).toContain('text-slate-500')
    expect(screen.queryByText('Open access')).toBeNull()
  })

  it('styles a preprint differently from an article', () => {
    setup({ workType: 'preprint' })
    const pre = screen.getByText('Preprint')
    expect(pre.className).toContain('amber')
    cleanup()
    setup({ workType: 'article' })
    expect(screen.getByText('Article').className).not.toContain('amber')
  })

  it('shows Open access only when it is known', () => {
    setup({}, { openAccess: true })
    expect(screen.getByText('Open access')).toBeTruthy()
  })

  it('shows three authors and "+N more", with everyone in the tooltip', () => {
    setup({ authors: ['A One', 'B Two', 'C Three', 'D Four', 'E Five'] })
    expect(screen.getByText('+2 more')).toBeTruthy()
    expect(screen.getByText(/A One, B Two, C Three/).getAttribute('title')).toBe('A One, B Two, C Three, D Four, E Five')
    cleanup()
    setup({ authors: ['A One', 'B Two', 'C Three'] })
    expect(screen.queryByText(/\+\d+ more/)).toBeNull()
  })

  it('caps the abstract width and marks the open paper as current', () => {
    setup({}, { selected: true })
    expect(screen.getByText('An abstract.').parentElement?.className).toContain('max-w-[80ch]')
    expect(document.querySelector('article')?.getAttribute('aria-current')).toBe('true')
  })
})
