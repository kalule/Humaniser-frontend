import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertCircle, Check, Loader2 } from 'lucide-react'

/**
 * Truthful autosave state for the Systematic Review workspace.
 *
 * Before 2026-11-29 the header read a page-local "last saved" time that only a child's onSaved() set, so every freshly loaded
 * review said "Not saved yet" although everything on screen came from the server. Now the state is derived from the writes
 * themselves: a loaded review with no pending writes is simply saved.
 */

export type SaveState = 'idle' | 'saving' | 'saved' | 'unsaved' | 'error'

export interface SaveTracker {
  state: SaveState
  savedAt: Date | null
  /** Runs a write, reflecting it in the indicator. Rethrows so the caller can still react to a failure. */
  track: <T>(write: () => Promise<T>) => Promise<T>
  /** A field has been edited but not written yet (the write happens on blur). */
  markDirty: () => void
  /** A step saved through its own code path (steps that do not use track yet). */
  markSaved: () => void
  /** Repeats the last failed write. */
  retry: () => void
}

export function useSaveTrackerState(): SaveTracker {
  const [state, setState] = useState<SaveState>('idle')
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const inflight = useRef(0)
  const failed = useRef<(() => Promise<unknown>) | null>(null)

  const track = useCallback(async <T,>(write: () => Promise<T>): Promise<T> => {
    inflight.current += 1
    setState('saving')
    try {
      const result = await write()
      inflight.current -= 1
      failed.current = null
      if (inflight.current === 0) { setSavedAt(new Date()); setState('saved') }
      return result
    } catch (err) {
      inflight.current -= 1
      failed.current = write
      setState('error')
      throw err
    }
  }, [])

  const markDirty = useCallback(() => setState(s => (s === 'saving' || s === 'error' ? s : 'unsaved')), [])
  const markSaved = useCallback(() => { setSavedAt(new Date()); setState('saved') }, [])
  const retry = useCallback(() => {
    const write = failed.current
    if (write) void track(write).catch(() => {})
  }, [track])

  return useMemo(() => ({ state, savedAt, track, markDirty, markSaved, retry }), [state, savedAt, track, markDirty, markSaved, retry])
}

const noop: SaveTracker = {
  state: 'idle', savedAt: null, track: write => write(), markDirty: () => {}, markSaved: () => {}, retry: () => {},
}

const SaveTrackerContext = createContext<SaveTracker>(noop)

export function SaveTrackerProvider({ value, children }: { value: SaveTracker; children: ReactNode }) {
  return <SaveTrackerContext.Provider value={value}>{children}</SaveTrackerContext.Provider>
}

export const useSaveTracker = () => useContext(SaveTrackerContext)

function relative(date: Date, now: number): string {
  const sec = Math.round((now - date.getTime()) / 1000)
  if (sec < 10) return 'just now'
  if (sec < 60) return `${sec}s ago`
  const min = Math.round(sec / 60)
  if (min < 60) return `${min} min ago`
  return `${Math.round(min / 60)}h ago`
}

/** The header's save line. Announced politely; the error carries its own Retry. */
export function SaveStatus({ tracker }: { tracker: SaveTracker }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (tracker.state !== 'saved') return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [tracker.state, tracker.savedAt])

  let content: ReactNode
  switch (tracker.state) {
    case 'saving':
      content = <><Loader2 size={13} className="animate-spin" aria-hidden /> Saving…</>
      break
    case 'unsaved':
      content = <>Unsaved changes</>
      break
    case 'error':
      content = (
        <>
          <AlertCircle size={13} className="text-red-700" aria-hidden />
          <span className="text-red-800">Couldn't save your last change.</span>
          <button type="button" onClick={tracker.retry} className="font-medium text-purple-deep underline outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 rounded">
            Retry
          </button>
        </>
      )
      break
    case 'saved':
      content = <><Check size={13} className="text-green-700" aria-hidden /> Saved {tracker.savedAt ? relative(tracker.savedAt, now) : ''}</>
      break
    default:
      content = <><Check size={13} className="text-green-700" aria-hidden /> All changes saved</>
  }
  return (
    <p role="status" aria-live="polite" data-testid="save-status" className="mt-1 flex items-center gap-1.5 text-[12px] text-slate-700">
      {content}
    </p>
  )
}
