import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { normaliseTopic, TOPIC_MAX_LENGTH } from '../lib/researchStart'

/** The `?topic=` value a homepage handoff carried, cleaned and capped; null when absent or blank. */
export function readTopicParam(params: URLSearchParams): string | null {
  const raw = params.get('topic')
  if (raw === null) return null
  const topic = normaliseTopic(raw).slice(0, TOPIC_MAX_LENGTH)
  return topic.length > 0 ? topic : null
}

/**
 * Reads `?topic=` once (the homepage research input's handoff), then removes it from the address bar so a
 * refresh or a shared link does not reopen the form. The caller opens its own "new" form with the value;
 * nothing is created or run from it.
 */
export function useTopicPrefill(): string | null {
  const [params, setParams] = useSearchParams()
  const [topic] = useState(() => readTopicParam(params))
  useEffect(() => {
    if (!params.has('topic')) return
    const next = new URLSearchParams(params)
    next.delete('topic')
    setParams(next, { replace: true })
  }, [params, setParams])
  return topic
}
