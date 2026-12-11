// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useJobRun } from './useJobRun'

type S = { isRunning: boolean }
const flush = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }

describe('C1/L3: useJobRun', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('C1: a "not running" answer right after the start does not end the run (the job has not picked it up yet)', async () => {
    // The server answers "not running" twice (the queued job has not started), then running, then done.
    const answers: S[] = [{ isRunning: false }, { isRunning: false }, { isRunning: false }, { isRunning: true }, { isRunning: false }]
    const fetchStatus = vi.fn(async () => answers.shift() ?? { isRunning: false })
    const onFinished = vi.fn()
    const { result } = renderHook(() => useJobRun({ fetchStatus, isRunning: s => s.isRunning, onFinished }))
    await flush() // mount check: not running
    expect(result.current.running).toBe(false)

    await act(async () => { await result.current.start(async () => {}) })
    expect(result.current.running).toBe(true)
    await flush(0)    // first poll after the start: "not running"
    await flush(1000) // second: still "not running"
    expect(result.current.running).toBe(true)  // the button stays disabled: no second click can start a second run
    expect(onFinished).not.toHaveBeenCalled()
    await flush(1000) // running
    await flush(2000) // finished
    expect(result.current.running).toBe(false)
    expect(onFinished).toHaveBeenCalledTimes(1)
  })

  it('C1: never polls before the start request has been accepted', async () => {
    const fetchStatus = vi.fn(async () => ({ isRunning: false }))
    const { result } = renderHook(() => useJobRun({ fetchStatus, isRunning: (s: S) => s.isRunning }))
    await flush()
    const callsAfterMount = fetchStatus.mock.calls.length
    let accept!: () => void
    let started!: Promise<boolean>
    act(() => { started = result.current.start(() => new Promise<void>(r => { accept = r })) })
    await flush(3000)
    expect(fetchStatus.mock.calls.length).toBe(callsAfterMount) // nothing asked while the start is in flight
    expect(result.current.running).toBe(true)
    await act(async () => { accept(); await started })
    await flush(0)
    expect(fetchStatus.mock.calls.length).toBe(callsAfterMount + 1)
  })

  it('C1: a second start while the first is in flight is ignored', async () => {
    const fetchStatus = vi.fn(async () => ({ isRunning: false }))
    const run = vi.fn(() => new Promise<void>(() => {}))
    const { result } = renderHook(() => useJobRun({ fetchStatus, isRunning: (s: S) => s.isRunning }))
    await flush()
    act(() => { void result.current.start(run) })
    let second: boolean | undefined
    await act(async () => { second = await result.current.start(run) })
    expect(second).toBe(false)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('a start the server refuses ends the starting state and passes the error on', async () => {
    const fetchStatus = vi.fn(async () => ({ isRunning: false }))
    const { result } = renderHook(() => useJobRun({ fetchStatus, isRunning: (s: S) => s.isRunning }))
    await flush()
    const err = Object.assign(new Error('no credits'), { response: { status: 402 } })
    await act(async () => { await expect(result.current.start(async () => { throw err })).rejects.toBe(err) })
    expect(result.current.running).toBe(false)
  })

  it('a 409 (already running, e.g. from another tab) follows that run instead of failing', async () => {
    const answers: S[] = [{ isRunning: false }, { isRunning: true }, { isRunning: false }]
    const fetchStatus = vi.fn(async () => answers.shift() ?? { isRunning: false })
    const onFinished = vi.fn()
    const { result } = renderHook(() => useJobRun({ fetchStatus, isRunning: s => s.isRunning, onFinished }))
    await flush()
    const conflict = Object.assign(new Error('busy'), { response: { status: 409 } })
    let started: boolean | undefined
    await act(async () => { started = await result.current.start(async () => { throw conflict }) })
    expect(started).toBe(false)
    await flush(0)
    expect(result.current.running).toBe(true)
    await flush(2000)
    expect(result.current.running).toBe(false)
    expect(onFinished).toHaveBeenCalledTimes(1)
  })

  it('a run already in flight when the page opens is followed, and its end reported', async () => {
    const answers: S[] = [{ isRunning: true }, { isRunning: false }]
    const fetchStatus = vi.fn(async () => answers.shift() ?? { isRunning: false })
    const onFinished = vi.fn()
    const { result } = renderHook(() => useJobRun({ fetchStatus, isRunning: s => s.isRunning, onFinished }))
    await flush()
    expect(result.current.checking).toBe(false)
    expect(result.current.running).toBe(true)
    await flush(2000)
    expect(result.current.running).toBe(false)
    expect(onFinished).toHaveBeenCalledTimes(1)
  })

  it('a failed poll during a run is retried, not taken as the end', async () => {
    let n = 0
    const fetchStatus = vi.fn(async () => {
      n += 1
      if (n === 1) return { isRunning: true }
      if (n === 2) throw new Error('network')
      return { isRunning: false }
    })
    const onFinished = vi.fn()
    const { result } = renderHook(() => useJobRun({ fetchStatus, isRunning: (s: S) => s.isRunning, onFinished }))
    await flush()
    await flush(2000) // the failed poll
    expect(result.current.running).toBe(true)
    expect(onFinished).not.toHaveBeenCalled()
    await flush(5000)
    expect(result.current.running).toBe(false)
    expect(onFinished).toHaveBeenCalledTimes(1)
  })
})
