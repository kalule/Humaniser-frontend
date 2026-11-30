/**
 * Pure helpers for the Systematic Review "Full text screening" step: what a decision rests on, finding words in a long text, and
 * grouping reports into studies. Mirrors the backend's reading of reports and studies (a study is one or more reports; a report
 * marked as a background source is kept but is not a study).
 */

export type FullTextBasis = 'FullText' | 'AbstractOnly' | 'None'

export function basisLabel(basis: FullTextBasis | undefined, source?: string | null): string {
  if (basis === 'FullText') return source && source !== 'Uploaded PDF' ? 'Full text (open-access copy)' : 'Full text'
  if (basis === 'AbstractOnly') return 'Abstract only'
  return 'No full text yet'
}

/** One sentence on what the decision will rest on, for the reviewer before they decide. */
export function basisNote(basis: FullTextBasis | undefined): string {
  if (basis === 'FullText') return 'You are deciding from the full text.'
  if (basis === 'AbstractOnly') return 'You chose to assess this record on its abstract only. It will be reported as assessed on the abstract.'
  return 'There is no full text yet. Upload the PDF, or choose to assess on the abstract, before deciding.'
}

/** At the full text stage the include button says what it rests on. */
export function includeLabel(basis: FullTextBasis | undefined): string {
  return basis === 'AbstractOnly' ? 'Include (abstract only)' : 'Include study'
}

// ── Finding words in the text ───────────────────────────────────────────────

export interface TextMatch { start: number; end: number }

export const MAX_MATCHES = 500

/** Case-insensitive literal matches of `query`, in order. Queries under two characters find nothing (they would match everywhere). */
export function findInText(text: string, query: string, max = MAX_MATCHES): { matches: TextMatch[]; capped: boolean } {
  const q = query.trim()
  if (q.length < 2 || !text) return { matches: [], capped: false }
  const hay = text.toLowerCase()
  const needle = q.toLowerCase()
  const matches: TextMatch[] = []
  let from = 0
  while (matches.length < max) {
    const i = hay.indexOf(needle, from)
    if (i < 0) return { matches, capped: false }
    matches.push({ start: i, end: i + needle.length })
    from = i + needle.length
  }
  return { matches, capped: hay.indexOf(needle, from) >= 0 }
}

export interface FindSegment { text: string; match: number | null }

/** The text split around the matches; `match` is the match's index so the active one can be styled and scrolled to. */
export function findSegments(text: string, matches: readonly TextMatch[]): FindSegment[] {
  if (matches.length === 0) return [{ text, match: null }]
  const out: FindSegment[] = []
  let cursor = 0
  matches.forEach((m, i) => {
    if (m.start > cursor) out.push({ text: text.slice(cursor, m.start), match: null })
    out.push({ text: text.slice(m.start, m.end), match: i })
    cursor = m.end
  })
  if (cursor < text.length) out.push({ text: text.slice(cursor), match: null })
  return out
}

// ── Reports and studies ─────────────────────────────────────────────────────

export interface ReportLike {
  paperId: string
  title: string
  studyGroupId: string | null
  evidenceRole: 'Direct' | 'Contextual'
}

export interface StudyGroup<T extends ReportLike> {
  /** The shared study group id, or null for a report that is its own study. */
  groupId: string | null
  reports: T[]
}

export interface GroupedReports<T extends ReportLike> {
  studies: StudyGroup<T>[]
  /** Reports kept as background sources: not studies, not counted. */
  background: T[]
  reportCount: number
  studyCount: number
}

export function groupReports<T extends ReportLike>(reports: readonly T[]): GroupedReports<T> {
  const background = reports.filter(r => r.evidenceRole === 'Contextual')
  const counted = reports.filter(r => r.evidenceRole !== 'Contextual')
  const byGroup = new Map<string, T[]>()
  const studies: StudyGroup<T>[] = []
  for (const r of counted) {
    if (r.studyGroupId) {
      const list = byGroup.get(r.studyGroupId)
      if (list) list.push(r)
      else { const g = [r]; byGroup.set(r.studyGroupId, g); studies.push({ groupId: r.studyGroupId, reports: g }) }
    } else studies.push({ groupId: null, reports: [r] })
  }
  return { studies, background, reportCount: counted.length, studyCount: studies.length }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
export const reportsAndStudies = (g: Pick<GroupedReports<ReportLike>, 'reportCount' | 'studyCount'>) =>
  `${plural(g.reportCount, 'report')}, ${plural(g.studyCount, 'study', 'studies')}`

// ── Exclusion reasons ───────────────────────────────────────────────────────

export function exclusionReasonRows(reasons: Record<string, number> | null | undefined): { reason: string; count: number }[] {
  return Object.entries(reasons ?? {}).filter(([, n]) => n > 0).map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason))
}
