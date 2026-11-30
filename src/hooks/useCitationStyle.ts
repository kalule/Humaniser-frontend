import { useCallback, useEffect, useState } from 'react'
import { useAuthStore } from '../store/authStore'
import { FORMAT_STYLES, type FormatStyle } from '../types/citation'

const key = (userId: string | null | undefined) => `citation-style:${userId ?? 'anon'}`
// Every place that cites (the generator, the Cite popover, the group Cite dialog) reads this one setting, so a change in one
// is announced to the others that are mounted, and other tabs hear it through the browser's own storage event.
const CHANGED = 'citation-style-changed'

function read(userId: string | null | undefined): FormatStyle {
  try {
    const v = localStorage.getItem(key(userId)) as FormatStyle | null
    if (v && FORMAT_STYLES.includes(v)) return v
  } catch { /* storage blocked: fall through to the default */ }
  return 'apa7'
}

/** The chosen citation style, remembered per signed-in user in this browser and shared by everything that cites. */
export function useCitationStyle(): [FormatStyle, (s: FormatStyle) => void] {
  const userId = useAuthStore((s) => s.user?.id)
  const [style, setStyle] = useState<FormatStyle>(() => read(userId))

  useEffect(() => {
    setStyle(read(userId))
    const sync = () => setStyle(read(userId))
    const onChanged = (e: Event) => { const d = (e as CustomEvent<{ userId: string | null | undefined; style: FormatStyle }>).detail; setStyle(d?.userId === userId ? d.style : read(userId)) }
    const onStorage = (e: StorageEvent) => { if (e.key === null || e.key === key(userId)) sync() }
    window.addEventListener(CHANGED, onChanged)
    window.addEventListener('storage', onStorage)
    return () => { window.removeEventListener(CHANGED, onChanged); window.removeEventListener('storage', onStorage) }
  }, [userId])

  const set = useCallback((next: FormatStyle) => {
    setStyle(next)
    try { localStorage.setItem(key(userId), next) } catch { /* the choice still applies for this visit */ }
    window.dispatchEvent(new CustomEvent(CHANGED, { detail: { userId, style: next } }))
  }, [userId])
  return [style, set]
}
