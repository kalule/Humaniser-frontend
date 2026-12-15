import { describe, expect, it, vi } from 'vitest'

const list = vi.hoisted(() => vi.fn())
vi.mock('../api/systematicReview', () => ({ systematicReviewApi: { list } }))

import { useSystematicReviewStore } from './systematicReviewStore'

describe('loadReviews (#118.7b)', () => {
  it('keeps the newest search result when an older, slower search answers last', async () => {
    let answerSlow: (v: unknown[]) => void = () => {}
    list
      .mockReturnValueOnce(new Promise(r => { answerSlow = r }))   // "spac" - slow
      .mockResolvedValueOnce([])                                  // "spacx" - fast, no matches
    const slow = useSystematicReviewStore.getState().loadReviews('spac')
    await useSystematicReviewStore.getState().loadReviews('spacx')
    expect(useSystematicReviewStore.getState().reviews).toEqual([])

    answerSlow(Array.from({ length: 10 }, (_, i) => ({ id: `r${i}` })))
    await slow
    expect(useSystematicReviewStore.getState().reviews).toEqual([])
  })
})
