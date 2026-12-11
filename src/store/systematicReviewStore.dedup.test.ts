import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  runDedupeAndFilter: vi.fn(),
  setKeepSeparate: vi.fn(),
  getDetail: vi.fn(),
}))
vi.mock('../api/systematicReview', () => ({ systematicReviewApi: api }))

import { useSystematicReviewStore } from './systematicReviewStore'
import type { SystematicReviewDetail } from '../types/systematicReview'

const detail = (screeningPool: number) =>
  ({ id: 'r1', paperCount: 20, latestDedupeRun: null, screeningSummary: { total: screeningPool } }) as unknown as SystematicReviewDetail

describe('B2: deduplication reloads the review detail', () => {
  beforeEach(() => {
    Object.values(api).forEach(f => f.mockReset())
    useSystematicReviewStore.setState({ details: { r1: detail(20) } })
  })

  it('after Run deduplication the screening counts come from the server, not the copy from before', async () => {
    api.runDedupeAndFilter.mockResolvedValue({ id: 'run1' })
    api.getDetail.mockResolvedValue({ ...detail(14), latestDedupeRun: { id: 'run1' } })
    await useSystematicReviewStore.getState().runDedupeAndFilter('r1')
    expect(api.getDetail).toHaveBeenCalledWith('r1')
    const d = useSystematicReviewStore.getState().details.r1 as unknown as { screeningSummary: { total: number }; latestDedupeRun: { id: string } }
    expect(d.screeningSummary.total).toBe(14)
    expect(d.latestDedupeRun.id).toBe('run1')
  })

  it('after Keep separate as well', async () => {
    api.setKeepSeparate.mockResolvedValue({ id: 'run2' })
    api.getDetail.mockResolvedValue(detail(15))
    await useSystematicReviewStore.getState().setKeepSeparate('r1', 'p1', true)
    expect(api.getDetail).toHaveBeenCalledWith('r1')
  })

  it('keeps the new run when the reload fails', async () => {
    api.runDedupeAndFilter.mockResolvedValue({ id: 'run3' })
    api.getDetail.mockRejectedValue(new Error('offline'))
    await useSystematicReviewStore.getState().runDedupeAndFilter('r1')
    expect((useSystematicReviewStore.getState().details.r1 as unknown as { latestDedupeRun: { id: string } }).latestDedupeRun.id).toBe('run3')
  })
})
