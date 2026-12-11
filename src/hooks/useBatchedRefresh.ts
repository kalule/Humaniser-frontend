import { useCallback, useEffect, useRef } from 'react'

/**
 * Batches frequent "something changed" calls into one refresh: it runs `wait` ms after the last call, but never later than
 * `maxWait` ms after the first unrefreshed call, so fast keyboard screening still sees its counts move (C5). A refresh still
 * pending when the component unmounts runs then, rather than being dropped.
 */
export function useBatchedRefresh(run: () => void, wait = 2500, maxWait = 5000) {
  const timer = useRef<number | null>(null)
  const firstAt = useRef<number | null>(null)
  const runRef = useRef(run)
  runRef.current = run

  const flush = useCallback(() => {
    if (timer.current != null) window.clearTimeout(timer.current)
    timer.current = null
    firstAt.current = null
    runRef.current()
  }, [])

  useEffect(() => () => { if (timer.current != null) flush() }, [flush])

  return useCallback(() => {
    const now = Date.now()
    if (firstAt.current == null) firstAt.current = now
    const delay = Math.max(0, Math.min(wait, firstAt.current + maxWait - now))
    if (timer.current != null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, delay)
  }, [wait, maxWait, flush])
}
