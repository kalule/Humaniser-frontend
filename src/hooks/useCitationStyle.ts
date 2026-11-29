import { useCallback, useState } from 'react'
import { useAuthStore } from '../store/authStore'
import { FORMAT_STYLES, type FormatStyle } from '../types/citation'

const key = (userId: string | null | undefined) => `citation-style:${userId ?? 'anon'}`

function read(userId: string | null | undefined): FormatStyle {
  try {
    const v = localStorage.getItem(key(userId)) as FormatStyle | null
    if (v && FORMAT_STYLES.includes(v)) return v
  } catch { /* storage blocked: fall through to the default */ }
  return 'apa7'
}

/** The chosen citation style, remembered per signed-in user in this browser. */
export function useCitationStyle(): [FormatStyle, (s: FormatStyle) => void] {
  const userId = useAuthStore((s) => s.user?.id)
  const [style, setStyle] = useState<FormatStyle>(() => read(userId))
  const set = useCallback((next: FormatStyle) => {
    setStyle(next)
    try { localStorage.setItem(key(userId), next) } catch { /* the choice still applies for this visit */ }
  }, [userId])
  return [style, set]
}
