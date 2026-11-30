import { useEffect, useState } from 'react'

/** The value, delayed until it has stopped changing for `ms`. */
export function useDebouncedValue<T>(value: T, ms = 150): T {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}
