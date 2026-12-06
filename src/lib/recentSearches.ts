export const RECENT_SEARCHES_KEY = 'research_library_recent_searches'
const MAX_RECENT = 5

export function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((q): q is string => typeof q === 'string') : []
  } catch { return [] }
}

/** Replaces the whole list (used to put cleared searches back). Storage being unavailable is not an error. */
export function writeRecentSearches(list: string[]): void {
  try { localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list.slice(0, MAX_RECENT))) } catch { /* recent searches just won't persist */ }
}

/** Newest first, no repeats (ignoring case), at most five. */
export function saveRecentSearch(query: string): void {
  const existing = loadRecentSearches().filter(q => q.toLowerCase() !== query.toLowerCase())
  writeRecentSearches([query, ...existing])
}

export function removeRecentSearch(query: string): string[] {
  const next = loadRecentSearches().filter(q => q !== query)
  writeRecentSearches(next)
  return next
}

export function clearRecentSearches(): void {
  try { localStorage.removeItem(RECENT_SEARCHES_KEY) } catch { /* nothing to clear */ }
}
