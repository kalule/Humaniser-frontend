import { useCallback, useEffect, useState } from 'react'
import { useAuthStore } from '../store/authStore'
import type { ResearchDocument } from '../types/webLibrary'

// Per-user Research Library preferences kept in this browser: which papers have been read, which duplicate flags were
// dismissed, and how dense the list is. The server stores none of this yet (backend gap), so it does not follow the user
// to another device. It is keyed by user id because the library itself is never cached across accounts.

export type LibraryDensity = 'compact' | 'abstracts'

export interface LibraryPrefs {
  /** Papers added before this moment count as read unless marked otherwise, so a long-standing library does not open as 483 unread. */
  baseline: string
  /** paper id → true (read) / false (unread). Only what the user, or opening a paper, has changed. */
  read: Record<string, boolean>
  dupDismissed: string[]
  density: LibraryDensity
}

const keyFor = (userId: string | undefined) => `web-library-prefs:${userId ?? 'anonymous'}`

export function loadPrefs(userId: string | undefined, now = new Date()): LibraryPrefs {
  const fresh: LibraryPrefs = { baseline: now.toISOString(), read: {}, dupDismissed: [], density: 'compact' }
  try {
    const raw = localStorage.getItem(keyFor(userId))
    if (!raw) return fresh
    const p = JSON.parse(raw) as Partial<LibraryPrefs>
    return {
      baseline: typeof p.baseline === 'string' ? p.baseline : fresh.baseline,
      read: p.read && typeof p.read === 'object' ? p.read : {},
      dupDismissed: Array.isArray(p.dupDismissed) ? p.dupDismissed : [],
      density: p.density === 'abstracts' ? 'abstracts' : 'compact',
    }
  } catch { return fresh }
}

function savePrefs(userId: string | undefined, prefs: LibraryPrefs) {
  try { localStorage.setItem(keyFor(userId), JSON.stringify(prefs)) } catch { /* storage can be blocked; the page still works for this visit */ }
}

export const isPaperRead = (doc: Pick<ResearchDocument, 'id' | 'createdAt'>, prefs: LibraryPrefs): boolean =>
  prefs.read[doc.id] ?? doc.createdAt <= prefs.baseline

export function useLibraryPrefs() {
  const userId = useAuthStore(s => s.user?.id)
  const [prefs, setPrefs] = useState<LibraryPrefs>(() => loadPrefs(userId))
  // A different account gets its own preferences.
  useEffect(() => { setPrefs(loadPrefs(userId)) }, [userId])

  const update = useCallback((fn: (p: LibraryPrefs) => LibraryPrefs) => {
    setPrefs(prev => { const next = fn(prev); savePrefs(userId, next); return next })
  }, [userId])

  // The baseline is written the first time, so "added before today" stays fixed from then on.
  useEffect(() => { try { if (!localStorage.getItem(keyFor(userId))) savePrefs(userId, prefs) } catch { /* see savePrefs */ } }, [userId, prefs])

  return {
    prefs,
    isRead: useCallback((doc: Pick<ResearchDocument, 'id' | 'createdAt'>) => isPaperRead(doc, prefs), [prefs]),
    setRead: useCallback((ids: string[], read: boolean) => update(p => ({ ...p, read: { ...p.read, ...Object.fromEntries(ids.map(id => [id, read])) } })), [update]),
    dismissDuplicate: useCallback((id: string) => update(p => p.dupDismissed.includes(id) ? p : { ...p, dupDismissed: [...p.dupDismissed, id] }), [update]),
    setDensity: useCallback((density: LibraryDensity) => update(p => ({ ...p, density })), [update]),
  }
}
