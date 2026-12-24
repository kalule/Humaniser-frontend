import type { ReviewStage, SystematicReview } from '../types/systematicReview'

// The list endpoint carries status + paperCount only (no stage or included count), so the
// vocabulary is limited to what those two fields can honestly say.
export type ReviewListStatus = ReviewStage | 'InProgress'
export type StatusFilter = 'all' | 'inProgress' | 'complete'
export type ReviewSort = 'updated' | 'created' | 'title'

export const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'inProgress', label: 'In progress' },
  { value: 'complete', label: 'Complete' },
]

export function listStatus(r: Pick<SystematicReview, 'status' | 'paperCount' | 'stage'>): ReviewListStatus {
  if (r.status === 'Completed') return 'Complete'
  if (r.stage) return r.stage // the backend's furthest-step stage; fall back to coarse status for older backends
  return r.paperCount === 0 ? 'NeedsSearch' : 'InProgress'
}

export function matchesStatusFilter(r: Pick<SystematicReview, 'status' | 'paperCount' | 'stage'>, f: StatusFilter): boolean {
  if (f === 'all') return true
  return f === 'complete' ? listStatus(r) === 'Complete' : listStatus(r) !== 'Complete'
}

export function parseStatusFilter(v: string | null): StatusFilter {
  return v === 'inProgress' || v === 'complete' ? v : 'all'
}

export function parseSort(v: string | null): ReviewSort {
  return v === 'created' || v === 'title' ? v : 'updated'
}

export function relativeTime(iso: string, now: Date = new Date()): string {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const mins = Math.floor((now.getTime() - t) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`
  const years = Math.floor(days / 365)
  return `${years} year${years === 1 ? '' : 's'} ago`
}

export interface PicoFields { population: string; intervention: string; comparison: string; outcome: string }

function isPluralSubject(phrase: string): boolean {
  const head = phrase.split(/\b(?:in|for|of|with|on|to|by|among|during|using)\b/i)[0].trim().toLowerCase()
  if (!head) return false
  if (/\band\b/.test(head)) return true
  const lastWord = head.split(/\s+/).pop() ?? ''
  if (!lastWord.endsWith('s')) return false
  return !/(?:ss|us|is|ness|less|ous|sis)$/.test(lastWord)
}

/** Composes a PICO question; needs population, intervention and outcome (comparison is optional). */
export function composePicoQuestion(p: PicoFields): string {
  const pop = p.population.trim(), int = p.intervention.trim(), cmp = p.comparison.trim(), out = p.outcome.trim()
  if (!pop || !int || !out) return ''
  const aux = isPluralSubject(int) ? 'do' : 'does'
  return `In ${pop}, ${aux} ${int}${cmp ? ` compared with ${cmp}` : ''} affect ${out}?`
}
