import type { DeepResearchReport, DeepResearchReportClaim, DeepResearchSession, EvidenceQuestion } from '../api/deepResearch'
import { findGroup, hasEvidence, idsOf, previewQuote, sourceFacts, stripSeparators, verdictOf, type SourceGroup } from './deepResearchView'

// What the declutter pass shows on the completed results page, as pure functions so each rule can be tested on its own.
// Nothing here writes, scores or rephrases evidence: it only chooses what to show once, what to fold away, and what to call it.

// ── one status label ────────────────────────────────────────────────────────────────────────

export type HeaderTone = 'neutral' | 'warning' | 'danger'

/**
 * The single label in the header. Why a run is only partly answered (unresearched questions, abstract-only sources) is said
 * under "Keep in mind", not in a second pill.
 */
export function headerStatus(status: DeepResearchSession['status'], unanswered: number): { label: string; tone: HeaderTone } {
  switch (status) {
    case 'Completed': return unanswered > 0 ? { label: 'Partly answered', tone: 'neutral' } : { label: 'Complete', tone: 'neutral' }
    case 'Stopped': return { label: 'Stopped early: budget reached', tone: 'warning' }
    case 'Failed': return { label: 'Failed', tone: 'danger' }
    case 'Cancelled': return { label: 'Cancelled', tone: 'neutral' }
    case 'NeedsReview': return { label: 'Needs review: results off-topic', tone: 'danger' }
    default: return { label: 'Running', tone: 'neutral' }
  }
}

/** The one-line banner above the answer for a run that did not finish normally. Null for a completed run. */
export function statusBannerLine(session: Pick<DeepResearchSession, 'status' | 'statusReason' | 'completionNote'>): { text: string; tone: HeaderTone } | null {
  const text = session.completionNote ?? session.statusReason ?? null
  switch (session.status) {
    case 'Stopped': return { text: text ?? 'The research stopped early because it reached its budget. Everything found so far is kept.', tone: 'warning' }
    case 'Failed': return { text: text ?? 'The research hit a problem before it could finish.', tone: 'danger' }
    case 'Cancelled': return { text: text ?? 'You stopped this research. Everything found so far is kept.', tone: 'neutral' }
    default: return null
  }
}

// ── "Keep in mind": the same notice once, with a count ───────────────────────────────────────

export interface Notice { text: string; count: number }

const normNotice = (s: string): string => stripSeparators(s).toLowerCase().replace(/\s+/g, ' ').replace(/[.!]+$/, '')
const PROVENANCE = /^an? finding (?:was|were) discarded because it was not backed by accepted evidence \(no evidence provenance\)$/

/** Identical notices become one entry with a count; first-seen order is kept. */
export function dedupeNotices(lines: (string | null | undefined)[]): Notice[] {
  const byKey = new Map<string, Notice>()
  for (const raw of lines) {
    const text = stripSeparators(raw)
    if (!text) continue
    const key = normNotice(text)
    const have = byKey.get(key)
    if (have) have.count += 1
    else byKey.set(key, { text, count: 1 })
  }
  return [...byKey.values()]
}

/** One line for a notice: the plain text once, or a count when it repeated. */
export function noticeLine(n: Notice): string {
  if (n.count <= 1) return n.text
  if (PROVENANCE.test(normNotice(n.text))) return `${n.count} findings were discarded because they lacked evidence provenance.`
  return `${n.text.replace(/[.!]+$/, '')} (${n.count} times).`
}

export const NOTICE_LINES_SHOWN = 3

// ── citation chips ──────────────────────────────────────────────────────────────────────────

export interface Chip { id: string; n: number; title: string; quote: string | null }

/** The citation chips for a list of source ids: one per paper, in citation order. Ids with no citation number show nothing. */
export function chipsFor(sourceIds: string[], groups: SourceGroup[], numbers: Map<string, number>): Chip[] {
  const out: Chip[] = []
  for (const raw of sourceIds) {
    const g = findGroup(groups, raw)
    const id = g?.id ?? raw
    const n = numbers.get(id)
    if (!n || out.some(c => c.id === id)) continue
    out.push({ id, n, title: g?.title ?? '', quote: previewQuote(g) })
  }
  return out.sort((a, b) => a.n - b.n)
}

const normText = (s: string): string => s.toLowerCase().replace(/[‘’“”"'`]/g, '').replace(/[\s….,;:]+/g, ' ').trim()

// ── key findings ────────────────────────────────────────────────────────────────────────────

export interface FindingItem { text: string; chips: Chip[] }
export interface FindingGroup { key: string; heading: string | null; items: FindingItem[] }

/**
 * Findings grouped by question, each with its chips. A finding with no resolvable citation is not shown. A finding whose
 * text is the bottom line is left out here, because the answer block already shows it.
 */
export function keyFindingGroups(
  report: DeepResearchReport | null | undefined,
  result: DeepResearchSession['result'] | null | undefined,
  groups: SourceGroup[], numbers: Map<string, number>, bottomLine: string | null,
): FindingGroup[] {
  const bottom = bottomLine ? normText(bottomLine) : null
  const item = (text: string, ids: string[]): FindingItem | null => {
    const chips = chipsFor(ids, groups, numbers)
    const clean = stripSeparators(text)
    if (!clean || chips.length === 0 || (bottom && normText(clean) === bottom)) return null
    return { text: clean, chips }
  }
  if (report) {
    return report.sections
      .map(s => ({ key: s.questionId, heading: s.heading, items: s.claims.map(c => item(c.text, c.sourceIds)).filter((x): x is FindingItem => !!x) }))
      .filter(g => g.items.length > 0)
  }
  const questions = result?.questions ?? []
  const byQuestion = new Map<string, FindingGroup>()
  for (const f of result?.keyFindings ?? []) {
    const it = item(f.statement, [...f.supportingSourceIds, ...f.contradictingSourceIds])
    if (!it) continue
    const q = questions.find(x => x.id === f.evidenceQuestionId)
    const g = byQuestion.get(f.evidenceQuestionId) ?? { key: f.evidenceQuestionId, heading: q?.question ?? null, items: [] }
    g.items.push(it)
    byQuestion.set(f.evidenceQuestionId, g)
  }
  return [...byQuestion.values()]
}

export const KEY_FINDINGS_SHOWN = 5

// ── evidence that points the other way ──────────────────────────────────────────────────────

export interface AgainstItem {
  key: string
  kind: 'Contradicts' | 'No effect'
  /** The sentence to show, or null when there is nothing of the source's own to say. */
  text: string | null
  /** The source's own quote, when it differs from `text`. */
  quote: string | null
  /** Shown only as title + year when there is neither text nor quote. */
  title: string
  year: number | null
  chips: Chip[]
  /** The same words are already in Key findings, so only the chips are shown here. */
  inFindings: boolean
}

/** "Found no effect on: <question>" says nothing the source said, so it is treated as no text at all. */
const CONTENTLESS_NULL = /^found no effect on:/i

/** The report's contradicting and null-result claims as one list; falls back to the source list when there is no report. */
export function againstItems(
  report: DeepResearchReport | null | undefined,
  groups: SourceGroup[], numbers: Map<string, number>, findings: FindingGroup[],
): AgainstItem[] {
  const findingText = findings.flatMap(g => g.items.map(i => normText(i.text)))
  const inFindings = (s: string | null): boolean => { if (!s) return false; const n = normText(s); return n.length > 0 && findingText.some(f => f === n || f.includes(n)) }
  const make = (kind: AgainstItem['kind'], claim: DeepResearchReportClaim, i: number): AgainstItem | null => {
    const chips = chipsFor(claim.sourceIds, groups, numbers)
    if (chips.length === 0) return null
    const g = findGroup(groups, chips[0].id)
    const own = previewQuote(g)
    const text = kind === 'No effect' && CONTENTLESS_NULL.test(claim.text.trim()) ? null : stripSeparators(claim.text) || null
    const quote = own && (!text || normText(own) !== normText(text)) ? own : null
    return { key: `${kind}-${i}-${chips[0].id}`, kind, text: text ?? quote, quote: text ? quote : null, title: g?.title ?? chips[0].title, year: g?.year ?? null, chips, inFindings: inFindings(text ?? quote) }
  }
  if (report) {
    return [
      ...report.conflicts.map((c, i) => make('Contradicts', c, i)),
      ...(report.noEffect ?? []).map((c, i) => make('No effect', c, i)),
    ].filter((x): x is AgainstItem => !!x)
  }
  const fromList = (kind: AgainstItem['kind'], stance: 'Contradicts' | 'NoEffect', polarity: 'Contradicts' | 'Null') =>
    groups.filter(g => g.links.some(l => l.decision === 'Accepted' && (l.stance ? l.stance === stance : l.polarity === polarity))).map((g, i): AgainstItem | null => {
      const chips = chipsFor([g.id], groups, numbers)
      const q = previewQuote(g)
      return { key: `${kind}-${i}-${g.id}`, kind, text: q, quote: null, title: g.title, year: g.year, chips, inFindings: inFindings(q) }
    }).filter((x): x is AgainstItem => !!x)
  return [...fromList('Contradicts', 'Contradicts', 'Contradicts'), ...fromList('No effect', 'NoEffect', 'Null')]
}

// ── evidence by question ────────────────────────────────────────────────────────────────────

/** Questions with accepted evidence get an accordion row; the rest are listed once, muted. */
export function splitQuestions(questions: EvidenceQuestion[]): { researched: EvidenceQuestion[]; unresearched: EvidenceQuestion[] } {
  return { researched: questions.filter(hasEvidence), unresearched: questions.filter(q => !hasEvidence(q)) }
}

/** What a muted line says for a question without evidence: "Not researched yet" only when it truly was not reached. */
export function unresearchedNote(q: Pick<EvidenceQuestion, 'verdict' | 'verdictLabel'>): string {
  return verdictOf(q) === 'NotResearched' ? 'Not researched yet' : (q.verdictLabel ?? 'No relevant sources')
}

/** The quote for a source under one question, else any quote on file. Null when there is none. */
export function quoteUnder(g: SourceGroup, questionId: string): string | null {
  return g.links.find(l => l.questionId === questionId && l.decision === 'Accepted' && l.quote)?.quote ?? previewQuote(g)
}

// ── navigation ──────────────────────────────────────────────────────────────────────────────

export const SECTION = {
  bottom: 'bottom-line', findings: 'key-findings', against: 'evidence-against', byQuestion: 'evidence-by-question',
  gaps: 'gaps', method: 'how-researched', references: 'references', academic: 'academic-report',
} as const

export interface TocItem { id: string; label: string }

export function resultsToc(has: { findings: boolean; against: boolean; byQuestion: boolean; gaps: boolean; method: boolean }): TocItem[] {
  return [
    { id: SECTION.bottom, label: 'Bottom line' },
    ...(has.findings ? [{ id: SECTION.findings, label: 'Key findings' }] : []),
    ...(has.against ? [{ id: SECTION.against, label: 'Evidence against' }] : []),
    ...(has.byQuestion ? [{ id: SECTION.byQuestion, label: 'Evidence by question' }] : []),
    ...(has.gaps ? [{ id: SECTION.gaps, label: 'Gaps' }] : []),
    ...(has.method ? [{ id: SECTION.method, label: 'How this was researched' }] : []),
  ]
}

// ── the full academic report failing ────────────────────────────────────────────────────────

export const ACADEMIC_FAILURE_LINE = 'The report didn’t pass automatic checks and wasn’t saved.'

/**
 * The validator's message split into its lines ("[Code] message"), for the collapsed technical block. The main view only ever
 * shows ACADEMIC_FAILURE_LINE. Nothing here is logged.
 */
export function academicFailureDetails(error: string | null | undefined): string[] {
  const text = (error ?? '').trim()
  if (!text) return []
  const parts = text.split(/(?=\[[A-Za-z][A-Za-z0-9]*\])/).map(s => s.trim()).filter(Boolean)
  return parts.length > 0 ? parts : [text]
}

// ── the meta line ───────────────────────────────────────────────────────────────────────────

const DEPTH_WORD: Record<string, string> = { summary: 'Summary', standard: 'Standard', deep: 'Deep' }

/** "Deep · 30 Nov 2026 · 12 sources cited · 5 credits used", leaving out whatever the session does not say. */
export function metaLine(session: Pick<DeepResearchSession, 'depth' | 'updatedAt' | 'creditsUsed'>, citedCount: number): string {
  const when = session.updatedAt ? new Date(session.updatedAt) : null
  const date = when && !Number.isNaN(when.getTime()) ? when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
  const credits = session.creditsUsed == null ? '' : session.creditsUsed === 0 ? 'No credits used' : `${session.creditsUsed} credit${session.creditsUsed === 1 ? '' : 's'} used`
  return [
    session.depth ? (DEPTH_WORD[session.depth] ?? session.depth) : '', date,
    `${citedCount} source${citedCount === 1 ? '' : 's'} cited`, credits,
  ].filter(Boolean).join(' · ')
}

// ── a source's labels ───────────────────────────────────────────────────────────────────────

/** The labels a source row shows: only exceptions, as plain text. A supporting source has none. */
export function exceptionLabels(g: SourceGroup, questionId?: string): string[] {
  const f = sourceFacts(g, questionId)
  return [f.stance === 'disagrees' ? 'Contradicts' : '', f.stance === 'noEffect' ? 'No effect' : '', g.bucket === 'used' && g.coverage === 'Abstract' ? 'Abstract only' : ''].filter(Boolean)
}

/** True when a source is saved to the references under any of the ids it answers to. */
export const isSaved = (g: SourceGroup, addedIds: Set<string>): boolean => idsOf(g).some(id => addedIds.has(id))
