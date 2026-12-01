// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RegionNote, regionNoteText } from './RegionNote'

const africa = { name: 'Africa', countryCount: 54, expanded: true }

describe('regionNoteText', () => {
  it('says which countries were included and offers the region word alone', () => {
    expect(regionNoteText([africa])).toEqual({ note: 'Including the 54 countries of Africa', action: 'Search only "Africa"', expanded: true })
  })

  it('says only the region word was searched and offers the countries back', () => {
    expect(regionNoteText([{ ...africa, expanded: false }]))
      .toEqual({ note: 'Only papers that name Africa itself', action: 'Include its 54 countries', expanded: false })
  })

  it('joins several regions and drops "the" from the quoted word', () => {
    const text = regionNoteText([africa, { name: 'the Middle East', countryCount: 17, expanded: true }])!
    expect(text.note).toBe('Including the 71 countries of Africa and the Middle East')
    expect(text.action).toBe('Search only "Africa" and "Middle East"')
  })

  it('is nothing when the search named no region', () => {
    expect(regionNoteText([])).toBeNull()
  })
})

describe('RegionNote', () => {
  it('turns expansion off from an expanded search, and back on from a region-word search', async () => {
    const onToggle = vi.fn()
    const user = userEvent.setup()
    const { rerender } = render(<RegionNote regions={[africa]} onToggle={onToggle} />)
    await user.click(screen.getByRole('button', { name: 'Search only "Africa"' }))
    expect(onToggle).toHaveBeenLastCalledWith(false)

    rerender(<RegionNote regions={[{ ...africa, expanded: false }]} onToggle={onToggle} />)
    await user.click(screen.getByRole('button', { name: 'Include its 54 countries' }))
    expect(onToggle).toHaveBeenLastCalledWith(true)
  })

  it('renders nothing without a region', () => {
    const { container } = render(<RegionNote regions={[]} onToggle={() => {}} />)
    expect(container.firstChild).toBeNull()
  })
})
