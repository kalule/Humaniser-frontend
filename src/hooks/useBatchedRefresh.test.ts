// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useBatchedRefresh } from './useBatchedRefresh'

describe('C5: useBatchedRefresh', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('waits for a pause, but never longer than the maximum while decisions keep coming', () => {
    const run = vi.fn()
    const { result } = renderHook(() => useBatchedRefresh(run, 2500, 5000))
    // A decision every 0.66 s for 10 s: a plain debounce would never fire.
    for (let t = 0; t < 10_000; t += 660) {
      act(() => { result.current() })
      act(() => { vi.advanceTimersByTime(660) })
    }
    expect(run.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('fires once after a pause', () => {
    const run = vi.fn()
    const { result } = renderHook(() => useBatchedRefresh(run, 2500, 5000))
    act(() => { result.current(); result.current() })
    act(() => { vi.advanceTimersByTime(2499) })
    expect(run).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1) })
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('runs a pending refresh when the step closes instead of dropping it', () => {
    const run = vi.fn()
    const { result, unmount } = renderHook(() => useBatchedRefresh(run, 2500, 5000))
    act(() => { result.current() })
    unmount()
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('does nothing on close when nothing is pending', () => {
    const run = vi.fn()
    const { unmount } = renderHook(() => useBatchedRefresh(run, 2500, 5000))
    unmount()
    expect(run).not.toHaveBeenCalled()
  })
})
