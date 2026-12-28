import { useEffect, useState } from 'react'
import { researchApi } from '../api/research'

/** Whether design-first (Research:DesignFirst on the server) is on for the signed-in account. False until the server says so, and when it cannot be asked. */
export function useDesignFirst(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    let live = true
    Promise.resolve().then(() => researchApi.getClientSettings())
      .then(settings => { if (live) setOn(settings?.designFirst === true) })
      .catch(() => { /* stays off */ })
    return () => { live = false }
  }, [])
  return on
}
