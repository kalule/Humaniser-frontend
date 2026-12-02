// What a signed-out visitor asked for on the homepage (a topic and what to do with it), kept across
// register or login so they land where they were heading. One redirect rule, `postAuthDestination`,
// is used by every way of signing in (email login, register, Google), so none of them can drift.
//
// Stored in sessionStorage: it belongs to this tab's sign-up journey, and is dropped after PENDING_INTENT_TTL_MS
// so an abandoned topic never hijacks a later login. Storage can be unavailable (private mode, blocked
// site data); every access is guarded and the router state `from` still carries the destination then.

export const PENDING_INTENT_KEY = 'humaniser.pendingIntent'
export const PENDING_INTENT_TTL_MS = 2 * 60 * 60 * 1000

export interface PendingIntent {
  /** An /app path, e.g. /app/proposal-studio?topic=... */
  target: string
  savedAt: number
}

/** Only in-app destinations are followed after sign-in, so a crafted link can never send someone off-site. */
export function isSafeAppPath(path: unknown): path is string {
  if (typeof path !== 'string') return false
  if (path.startsWith('//') || path.includes('\\')) return false
  return path === '/app' || path.startsWith('/app/') || path.startsWith('/app?')
}

function storage(): Storage | null {
  try { return globalThis.sessionStorage ?? null } catch { return null }
}

export function savePendingIntent(target: string, now = Date.now()): void {
  if (!isSafeAppPath(target)) return
  try { storage()?.setItem(PENDING_INTENT_KEY, JSON.stringify({ target, savedAt: now } satisfies PendingIntent)) } catch { /* storage full or blocked */ }
}

export function readPendingIntent(now = Date.now()): PendingIntent | null {
  let raw: string | null = null
  try { raw = storage()?.getItem(PENDING_INTENT_KEY) ?? null } catch { return null }
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<PendingIntent>
    if (!isSafeAppPath(parsed.target) || typeof parsed.savedAt !== 'number') return null
    if (now - parsed.savedAt > PENDING_INTENT_TTL_MS || parsed.savedAt > now + 60_000) return null
    return { target: parsed.target, savedAt: parsed.savedAt }
  } catch { return null }
}

export function clearPendingIntent(): void {
  try { storage()?.removeItem(PENDING_INTENT_KEY) } catch { /* nothing to clear */ }
}

/**
 * Where a user goes once signed in: the homepage intent if one is waiting, else the protected page that
 * sent them to log in (router state `from`), else the app. Pure: reading does not clear the intent.
 */
export function postAuthDestination(routerState: unknown, now = Date.now()): string {
  const intent = readPendingIntent(now)
  if (intent) return intent.target
  const from = (routerState as { from?: unknown } | null)?.from
  return isSafeAppPath(from) ? from : '/app'
}
