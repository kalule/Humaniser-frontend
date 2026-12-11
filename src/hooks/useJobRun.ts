import { useCallback, useEffect, useRef, useState } from 'react'

export interface JobRunOptions<S> {
  /** Reads the run's status from the server. */
  fetchStatus: () => Promise<S>
  isRunning: (status: S) => boolean
  /** Fires once when a run this page started or saw running has ended (reload results here). */
  onFinished?: () => void
  /** Poll interval while the run is going. */
  pollMs?: number
  /**
   * After a start is accepted, how many polls (1 s apart) may still answer "not running" before that is taken to mean the
   * run has ended. The queued job marks itself running only when it starts, so the first answers can lag the start.
   */
  startGrace?: number
}

const statusOf = (err: unknown) => (err as { response?: { status?: number } } | null)?.response?.status

/**
 * C1/L3: one way for a page to start a background job and follow it. The rules that the old per-component polls broke:
 * - nothing is polled until the start request has been accepted, and "running" is shown from the click on, so the button
 *   cannot be pressed twice while the request is in flight;
 * - a "not running" answer straight after the start does not end the run (see `startGrace`);
 * - a second start while one is in flight is ignored; a 409 (a run already going, e.g. from another tab) follows that run;
 * - a failed poll during a run is retried rather than taken as the end;
 * - a run already going when the page opens is picked up, and `onFinished` fires once when it ends.
 */
export function useJobRun<S>({ fetchStatus, isRunning, onFinished, pollMs = 2000, startGrace = 8 }: JobRunOptions<S>) {
  const [status, setStatus] = useState<S | null>(null)
  const [checking, setChecking] = useState(true)
  const [starting, setStarting] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [pollKey, setPollKey] = useState(0)
  const sawRunning = useRef(false)
  const grace = useRef(0)
  const inFlight = useRef(false)
  const live = useRef({ fetchStatus, isRunning, onFinished })
  useEffect(() => { live.current = { fetchStatus, isRunning, onFinished } })

  const refresh = useCallback(async (): Promise<S | null> => {
    try {
      // An empty answer is treated like a failed read, never as a status.
      const s = (await live.current.fetchStatus()) ?? null
      if (s === null) { setLoadFailed(true); return null }
      setStatus(s)
      setLoadFailed(false)
      return s
    } catch {
      setLoadFailed(true)
      return null
    }
  }, [])

  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      const s = await refresh()
      if (stopped) return
      setChecking(false)
      if (s === null) {
        // A failed poll: keep following a run we know of; otherwise there is nothing to follow.
        if (sawRunning.current || grace.current > 0) timer = setTimeout(() => void tick(), 5000)
        return
      }
      if (live.current.isRunning(s)) {
        sawRunning.current = true
        grace.current = 0
        setStarting(false)
        timer = setTimeout(() => void tick(), pollMs)
      } else if (grace.current > 0) {
        grace.current -= 1
        timer = setTimeout(() => void tick(), 1000)
      } else {
        setStarting(false)
        if (sawRunning.current) {
          sawRunning.current = false
          live.current.onFinished?.()
        }
      }
    }
    void tick()
    return () => { stopped = true; clearTimeout(timer) }
  }, [refresh, pollKey, pollMs])

  const runningNow = starting || (status !== null && isRunning(status))
  const runningRef = useRef(runningNow)
  runningRef.current = runningNow

  /**
   * Starts the run with `request` (the API call). Resolves true when the server accepted it, false when it was ignored
   * (one already in flight here) or refused with 409 (one already going: that run is followed). Other errors are rethrown
   * after the running state is cleared, so the caller can show them.
   */
  const start = useCallback(async (request: () => Promise<unknown>): Promise<boolean> => {
    if (inFlight.current || runningRef.current) return false
    inFlight.current = true
    setStarting(true)
    try {
      await request()
      sawRunning.current = true
      grace.current = startGrace
      setPollKey(k => k + 1)
      return true
    } catch (err) {
      if (statusOf(err) === 409) {
        grace.current = startGrace
        setPollKey(k => k + 1)
        return false
      }
      setStarting(false)
      throw err
    } finally {
      inFlight.current = false
    }
  }, [startGrace])

  return { status, running: runningNow, starting, checking, loadFailed, start, refresh }
}
