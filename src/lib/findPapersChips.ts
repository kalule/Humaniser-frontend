import type { PaperSearchFilters } from '../types/webLibrary'

/** The recent searches to show: no blanks, no repeats (ignoring case), at most six. */
export function recentForDisplay(recent: string[], max = 6): string[] {
  const seen = new Set<string>()
  return recent.map(q => q.trim()).filter(q => q && !seen.has(q.toLowerCase()) && seen.add(q.toLowerCase())).slice(0, max)
}

export const TYPE_FILTER_LABELS: Record<NonNullable<PaperSearchFilters['type']>, string> = {
  article: 'Journal article',
  review: 'Review article',
  book: 'Book or chapter',
  conference: 'Conference paper',
  preprint: 'Preprint',
  thesis: 'Thesis',
}

/** One short label per active filter, in a fixed order, for the removable chips under the search bar. */
export function activeFilterLabels(f: PaperSearchFilters): { key: keyof PaperSearchFilters | 'years'; label: string }[] {
  const out: { key: keyof PaperSearchFilters | 'years'; label: string }[] = []
  if (f.yearFrom != null || f.yearTo != null) {
    out.push({ key: 'years', label: f.yearFrom != null && f.yearTo != null ? `Date: ${f.yearFrom}–${f.yearTo}` : f.yearFrom != null ? `Date: from ${f.yearFrom}` : `Date: up to ${f.yearTo}` })
  }
  if (f.type) out.push({ key: 'type', label: `Type: ${TYPE_FILTER_LABELS[f.type]}` })
  if (f.openAccess) out.push({ key: 'openAccess', label: 'Access: Open access' })
  if (f.minCitations != null && f.minCitations > 0) out.push({ key: 'minCitations', label: `Citations: ${f.minCitations}+` })
  if (f.field?.trim()) out.push({ key: 'field', label: `Subject: ${f.field.trim()}` })
  if (f.titleContains?.trim()) out.push({ key: 'titleContains', label: `Title: "${f.titleContains.trim()}"` })
  if (f.topic?.trim()) out.push({ key: 'topic', label: `Topic: ${f.topic.trim()}` })
  return out
}

/** The filters with one chip's worth removed. */
export function withoutFilter(f: PaperSearchFilters, key: keyof PaperSearchFilters | 'years'): PaperSearchFilters {
  const next = { ...f }
  if (key === 'years') { delete next.yearFrom; delete next.yearTo } else delete next[key]
  return next
}
