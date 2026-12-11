// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const api = vi.hoisted(() => ({ get: vi.fn(), extract: vi.fn(), extractStatus: vi.fn(), updateEffectData: vi.fn() }))
vi.mock('../../api/metaAnalysis', () => ({ metaAnalysisApi: api }))
vi.mock('../../hooks/useCreditGate', () => ({ useCreditGate: () => () => true }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

import MetaAnalysisPanel from './MetaAnalysisPanel'

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const button = () => screen.getAllByRole('button').find(b => /Extract/.test(b.textContent ?? '')) as HTMLButtonElement

beforeEach(() => {
  vi.clearAllMocks()
  api.get.mockResolvedValue({ isExtracting: false, method: '', outcomes: [] })
  api.extract.mockResolvedValue({ jobId: '1' })
  // The queued job has not started yet: the status still says "not running".
  api.extractStatus.mockResolvedValue({ isRunning: false, done: 0, total: 4 })
})
afterEach(() => cleanup())

describe('L3: outcome data extraction start', () => {
  it('a "not running" answer right after the start keeps the button disabled; a second click starts no second paid run', async () => {
    const onChanged = vi.fn()
    render(<MetaAnalysisPanel reviewId="r1" onChanged={onChanged} />)
    await waitFor(() => expect(button().disabled).toBe(false))
    fireEvent.click(button())
    await waitFor(() => expect(api.extract).toHaveBeenCalledTimes(1))
    await sleep(400)
    expect(button().disabled).toBe(true)
    fireEvent.click(button())
    await sleep(50)
    expect(api.extract).toHaveBeenCalledTimes(1)
    expect(onChanged).not.toHaveBeenCalled()
  })
})
