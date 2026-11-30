import { useCallback, useEffect, useRef, useState } from 'react'
import { systematicReviewApi } from '../../../api/systematicReview'
import type { SnowballRunRequest, SnowballStatus } from '../../../types/systematicReview'

const POLL_MS = 2000

const apiMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? fallback

/**
 * The state of citation chaining on the server, and the two things a student can do to it: start a run and stop one. The run is a
 * background job, so a run in flight survives a refresh or another device: the status is read on mount and polled while it runs.
 * `onFinished` fires once when a run this page saw running has ended, so the step can reload what it added.
 */
export function useSnowballRun(reviewId: string, onFinished: () => void) {
  const [status, setStatus] = useState<SnowballStatus | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  const [pollKey, setPollKey] = useState(0)
  const sawRunning = useRef(false)
  const finished = useRef(onFinished)
  useEffect(() => { finished.current = onFinished }, [onFinished])

  const refresh = useCallback(async (): Promise<SnowballStatus | null> => {
    try {
      const s = await systematicReviewApi.getSnowballStatus(reviewId)
      setStatus(s)
      setLoadFailed(false)
      return s
    } catch {
      setLoadFailed(true)
      return null
    }
  }, [reviewId])

  // One polling loop, restarted whenever a run is started, so a run begun on this page is watched until it ends.
  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      const s = await refresh()
      if (stopped || !s) return
      if (s.isRunning) {
        sawRunning.current = true
        timer = setTimeout(() => void tick(), POLL_MS)
      } else if (sawRunning.current) {
        sawRunning.current = false
        finished.current()
      }
    }
    void tick()
    return () => { stopped = true; clearTimeout(timer) }
  }, [refresh, pollKey])

  const start = useCallback(async (request?: SnowballRunRequest) => {
    setBusy(true)
    setStartError(null)
    try {
      const s = await systematicReviewApi.runSnowballSearch(reviewId, request)
      setStatus(s)
      sawRunning.current = s.isRunning
      setPollKey(k => k + 1)
    } catch (err) {
      setStartError(apiMessage(err, "Couldn't start citation chaining. Nothing was changed. Try again."))
    } finally {
      setBusy(false)
    }
  }, [reviewId])

  const stop = useCallback(async () => {
    setBusy(true)
    try {
      setStatus(await systematicReviewApi.stopSnowballSearch(reviewId))
    } catch (err) {
      setStartError(apiMessage(err, "Couldn't ask the search to stop. It will finish on its own."))
    } finally {
      setBusy(false)
    }
  }, [reviewId])

  return { status, loadFailed, busy, startError, start, stop, refresh }
}
