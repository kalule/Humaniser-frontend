// Pure helpers for the Literature Review "Scope" step: title, year and length rules, and the recommended-type hand-off.

export const TARGET_PRESETS = [1500, 3000, 5000] as const
export const MIN_YEAR = 1900

/** The title a review gets from its question: the question itself, cut at a word boundary to fit the 200-character field. */
export function autoTitle(question: string, max = 200): string {
  const q = question.replace(/\s+/g, ' ').trim()
  if (q.length <= max) return q
  const cut = q.slice(0, max)
  const space = cut.lastIndexOf(' ')
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trim()
}

/**
 * True while the title is still the generated one (empty, or the question as first saved), so a changed question may carry it along.
 * A title the student has edited never matches, so it is never overwritten.
 */
export function isAutoTitle(title: string, savedQuestion: string): boolean {
  const t = title.trim()
  return t === '' || t === savedQuestion.trim() || t === autoTitle(savedQuestion)
}

export interface YearErrors { from?: string; to?: string }

/** Validates the two optional year fields (text as typed). */
export function validateYears(from: string, to: string, now = new Date().getFullYear()): YearErrors {
  const max = now + 1
  const errors: YearErrors = {}
  const check = (v: string): { n: number | null; error?: string } => {
    const s = v.trim()
    if (!s) return { n: null }
    if (!/^\d{4}$/.test(s)) return { n: null, error: 'Enter a four-digit year, for example 2015.' }
    const n = Number(s)
    if (n < MIN_YEAR || n > max) return { n: null, error: `Enter a year between ${MIN_YEAR} and ${max}.` }
    return { n }
  }
  const f = check(from)
  const t = check(to)
  if (f.error) errors.from = f.error
  if (t.error) errors.to = t.error
  if (f.n !== null && t.n !== null && f.n > t.n) errors.to = 'The end year must be the same as or after the start year.'
  return errors
}

/** Null when the length is acceptable, else the message. Empty means "use the default". */
export function validateTargetWords(value: string, min: number, max: number): string | null {
  const s = value.trim()
  if (!s) return `Enter a length between ${min.toLocaleString('en-US')} and ${max.toLocaleString('en-US')} words.`
  const n = Number(s)
  if (!Number.isInteger(n) || n < min || n > max) return `Enter a length between ${min.toLocaleString('en-US')} and ${max.toLocaleString('en-US')} words.`
  return null
}

export const INCLUDE_EXAMPLES = ['Peer-reviewed journal articles', 'Empirical studies', 'Published in English']
export const EXCLUDE_EXAMPLES = ['Opinion pieces', 'Conference abstracts only', 'Studies outside the sector']

// ── Recommended type hand-off (the create form knows it; the review does not store it) ───────────────────

const REC_PREFIX = 'literatureReview.recommendedType.'

/** "Narrative" and "Thematic" are the same choice. */
export const sameReviewType = (a: string | null | undefined, b: string | null | undefined): boolean => {
  const n = (t: string | null | undefined) => (t === 'Narrative' ? 'Thematic' : t)
  return !!a && !!b && n(a) === n(b)
}

export function saveRecommendedType(reviewId: string, type: string): void {
  try { sessionStorage.setItem(REC_PREFIX + reviewId, type) } catch { /* storage unavailable */ }
}

export function readRecommendedType(reviewId: string): string | null {
  try { return sessionStorage.getItem(REC_PREFIX + reviewId) } catch { return null }
}

// ── Remembered "Advanced options" state ──────────────────────────────────────────────────────────────────

const ADV_KEY = 'literatureReview.scope.advancedOpen'
export function readAdvancedOpen(): boolean {
  try { return localStorage.getItem(ADV_KEY) === '1' } catch { return false }
}
export function writeAdvancedOpen(open: boolean): void {
  try { localStorage.setItem(ADV_KEY, open ? '1' : '0') } catch { /* storage unavailable */ }
}
