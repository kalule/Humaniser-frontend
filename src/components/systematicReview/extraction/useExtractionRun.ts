import { useCallback, useEffect, useRef, useState } from 'react'
import { systematicReviewApi } from '../../../api/systematicReview'
import type { ExtractionRunStatus } from '../../../types/systematicReview'

const POLL_MS = 2000

const apiMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? fallback

/**
 * The state of data extraction on the server and the two things a student can do to it: start a run and stop one. The run is a
 * background job, so one in flight survives a refresh: the status is read on mount and polled while it runs. `onFinished` fires
 * once when a run this page saw running has ended, so the step can reload the table.
 */
export function useExtractionRun(reviewId: string, onFinished: () => void) {
  const [status, setStatus] = useState<ExtractionRunStatus | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  const [pollKey, setPollKey] = useState(0)
  const [starting, setStarting] = useState(false)
  const sawRunning = useRef(false)
  // Polls to allow for the queued job to mark itself running before "not running" is taken to mean it has finished.
  const waitingForStart = useRef(0)
  const finished = useRef(onFinished)
  useEffect(() => { finished.current = onFinished }, [onFinished])

  const refresh = useCallback(async (): Promise<ExtractionRunStatus | null> => {
    try {
      const s = await systematicReviewApi.getExtractionRunStatus(reviewId)
      setStatus(s)
      setLoadFailed(false)
      return s
    } catch {
      setLoadFailed(true)
      return null
    }
  }, [reviewId])

  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      const s = await refresh()
      if (stopped || !s) return
      if (s.isRunning) {
        sawRunning.current = true
        waitingForStart.current = 0
        setStarting(false)
        timer = setTimeout(() => void tick(), POLL_MS)
      } else if (waitingForStart.current > 0) {
        waitingForStart.current -= 1
        timer = setTimeout(() => void tick(), 1000)
      } else {
        setStarting(false)
        if (sawRunning.current) {
          sawRunning.current = false
          finished.current()
        }
      }
    }
    void tick()
    return () => { stopped = true; clearTimeout(timer) }
  }, [refresh, pollKey])

  const start = useCallback(async () => {
    setBusy(true)
    setStartError(null)
    try {
      await systematicReviewApi.runExtraction(reviewId)
      // The job marks itself running a moment after it is queued; poll until it says so, then until it ends.
      sawRunning.current = true
      waitingForStart.current = 8
      setStarting(true)
      setPollKey(k => k + 1)
    } catch (err) {
      setStartError(apiMessage(err, "Couldn't start data extraction. Nothing was charged. Try again."))
    } finally {
      setBusy(false)
    }
  }, [reviewId])

  const stop = useCallback(async () => {
    setBusy(true)
    try {
      await systematicReviewApi.stopExtraction(reviewId)
    } catch (err) {
      setStartError(apiMessage(err, "Couldn't ask the run to stop. It will finish on its own."))
    } finally {
      setBusy(false)
    }
  }, [reviewId])

  /** True from the moment Run is pressed until the run ends, including the moment before the queued job reports itself running. */
  const running = starting || !!status?.isRunning
  return { status, running, loadFailed, busy, startError, start, stop, refresh }
}
