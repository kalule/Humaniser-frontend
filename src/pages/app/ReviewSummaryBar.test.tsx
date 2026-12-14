// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import ReviewSummaryBar from './ReviewSummaryBar'

const getReviewSummary = vi.fn()
vi.mock('../../store/systematicReviewStore', () => ({
  useSystematicReviewStore: (pick: (s: { getReviewSummary: typeof getReviewSummary }) => unknown) => pick({ getReviewSummary }),
}))

afterEach(cleanup)

describe('ReviewSummaryBar (#118.6c)', () => {
  it('labels each inclusion count by its stage', async () => {
    getReviewSummary.mockResolvedValue({ retrieved: 174, ready: 170, included: 8, fullTextIncluded: 3, extracted: 2, outcomes: 1 })
    render(<ReviewSummaryBar reviewId="r1" />)
    const tile = async (label: string) => (await screen.findByText(label)).nextElementSibling?.textContent
    expect(await tile('Passed title/abstract')).toBe('8')
    expect(await tile('Included at full text')).toBe('3')
    expect(screen.queryByText('Included')).toBeNull()
  })

  it('shows a dash when an older server does not send the full-text count', async () => {
    getReviewSummary.mockResolvedValue({ retrieved: 1, ready: 1, included: 1, extracted: 0, outcomes: 0 })
    render(<ReviewSummaryBar reviewId="r1" />)
    expect((await screen.findByText('Included at full text')).nextElementSibling?.textContent).toBe('—')
  })
})
