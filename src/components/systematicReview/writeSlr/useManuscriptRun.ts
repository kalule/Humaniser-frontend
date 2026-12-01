import { useCallback, useEffect, useRef, useState } from 'react'
import { systematicReviewApi } from '../../../api/systematicReview'
import type { ManuscriptStatus } from '../../../types/systematicReview'

const POLL_MS = 2000

/**
 * Whether the manuscript is being written on the server, how far it has got, and why the last attempt failed. The writing is a background
 * job, so one in flight survives a refresh: the status is read on mount and polled while it runs. `onFinished` fires once when a run this
 * page saw running has ended, so the step can reload the manuscript. `start` rejects with the server's error (409 readiness / PRISMA gates)
 * so the caller can show the specific blockers.
 */
export function useManuscriptRun(reviewId: string, onFinished: () => void) {
  const [status, setStatus] = useState<ManuscriptStatus | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [starting, setStarting] = useState(false)
  const [pollKey, setPollKey] = useState(0)
  const sawRunning = useRef(false)
  // Polls to allow for the queued job to mark itself running before "not running" is taken to mean it has finished.
  const waitingForStart = useRef(0)
  const finished = useRef(onFinished)
  useEffect(() => { finished.current = onFinished }, [onFinished])

  const refresh = useCallback(async (): Promise<ManuscriptStatus | null> => {
    try {
      const s = await systematicReviewApi.getManuscriptStatus(reviewId)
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
      if (s.generating) {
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

  const start = useCallback(async (acknowledgeIncomplete = false) => {
    setBusy(true)
    try {
      await systematicReviewApi.startManuscript(reviewId, acknowledgeIncomplete)
      sawRunning.current = true
      waitingForStart.current = 8
      setStarting(true)
      setPollKey(k => k + 1)
    } finally {
      setBusy(false)
    }
  }, [reviewId])

  /** True from the moment Write is pressed until the run ends, including the moment before the queued job reports itself running. */
  const running = starting || !!status?.generating
  return { status, running, loadFailed, busy, start, refresh }
}
