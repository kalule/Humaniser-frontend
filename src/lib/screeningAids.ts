import type { ScreeningProgress } from '../types/screeningLedger'

/**
 * Small pure helpers for the Title and abstract screening step: marking the student's own Include / Exclude terms in a record,
 * the real cost of an AI suggestion run, and plain progress wording.
 */

// ── Highlighting ────────────────────────────────────────────────────────────

export type HighlightKind = 'plain' | 'include' | 'exclude'
export interface Segment { text: string; kind: HighlightKind }

// Words too common in criteria wording to be worth marking on their own.
const STOP_WORDS = new Set([
  'about', 'after', 'among', 'based', 'before', 'between', 'could', 'during', 'either', 'every', 'having', 'other', 'others', 'since',
  'study', 'studies', 'their', 'there', 'these', 'those', 'through', 'under', 'using', 'which', 'while', 'whose', 'where', 'with',
  'without', 'within', 'would', 'that', 'this', 'than', 'then', 'from', 'into', 'such', 'only', 'also', 'both', 'each', 'more', 'most',
])

const MAX_TERMS = 60
const MIN_WORD = 5

/**
 * Terms to mark for one criterion list. A list item is usually a short phrase, often with examples in brackets
 * ("Student engagement (e.g., participation, interaction)"). The phrase itself is marked when it appears, and so are its significant
 * words and each bracketed example, because an abstract rarely repeats a criterion word for word.
 */
export function termsFromItems(items: readonly string[]): string[] {
  const out = new Set<string>()
  const add = (t: string) => { const v = t.trim().toLowerCase(); if (v.length >= 3) out.add(v) }
  for (const raw of items) {
    const item = raw.replace(/\be\.g\.,?|\bi\.e\.,?|\betc\.?/gi, ' ').trim()
    const bracketed = [...item.matchAll(/\(([^)]*)\)/g)].flatMap(m => m[1].split(/[,;/]/))
    const outside = item.replace(/\([^)]*\)/g, ' ')
    add(outside.replace(/\s+/g, ' '))
    for (const part of bracketed) add(part.replace(/\s+/g, ' '))
    for (const w of `${outside} ${bracketed.join(' ')}`.split(/[^\p{L}\p{N}*-]+/u)) {
      const word = w.replace(/^-+|-+$/g, '')
      if (word.replace(/\*/g, '').length >= MIN_WORD && !STOP_WORDS.has(word.toLowerCase())) add(word)
    }
  }
  return [...out].slice(0, MAX_TERMS)
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function termRegex(term: string): RegExp {
  const trunc = term.endsWith('*')
  const body = escapeRe(trunc ? term.slice(0, -1) : term).replace(/\s+/g, '\\s+')
  // Whole words (Unicode-aware); a trailing * matches any word ending.
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}${trunc ? '[\\p{L}\\p{N}]*' : ''}(?![\\p{L}\\p{N}])`, 'giu')
}

/**
 * Splits text into plain, include and exclude segments. Longer matches win over shorter ones that overlap them, and an Exclude
 * term wins a tie, so a term that appears in both lists is never presented as reassuring.
 */
export function highlightSegments(text: string, include: readonly string[], exclude: readonly string[]): Segment[] {
  if (!text) return []
  const spans: { start: number; end: number; kind: Exclude<HighlightKind, 'plain'> }[] = []
  for (const [kind, items] of [['include', include], ['exclude', exclude]] as const) {
    for (const term of termsFromItems(items)) {
      for (const m of text.matchAll(termRegex(term))) {
        if (m.index !== undefined && m[0].length > 0) spans.push({ start: m.index, end: m.index + m[0].length, kind })
      }
    }
  }
  if (spans.length === 0) return [{ text, kind: 'plain' }]
  spans.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start) || (a.kind === 'exclude' ? -1 : 1))
  const out: Segment[] = []
  let cursor = 0
  for (const s of spans) {
    if (s.start < cursor) continue
    if (s.start > cursor) out.push({ text: text.slice(cursor, s.start), kind: 'plain' })
    out.push({ text: text.slice(s.start, s.end), kind: s.kind })
    cursor = s.end
  }
  if (cursor < text.length) out.push({ text: text.slice(cursor), kind: 'plain' })
  return out
}

// ── AI suggestion cost ──────────────────────────────────────────────────────
// Mirrors CreditCosts.PerPaperScreeningCredits on the server: one credit per 10 records, never below the minimum. In reviewer-led
// screening the AI only works on the next records in the suggested order, at most AI_BATCH_LEDGER of them.

export const AI_MIN_CREDITS = 8
export const AI_PAPERS_PER_CREDIT = 10
export const AI_BATCH_LEDGER = 100

export interface AiEstimate {
  records: number
  credits: number
  /** null when the plan has no limit. */
  shortfall: number | null
}

export function aiScreeningEstimate(mode: 'AiAssisted' | 'ReviewerLedger', pending: number, creditsAvailable: number | null): AiEstimate {
  const records = Math.max(0, mode === 'ReviewerLedger' ? Math.min(pending, AI_BATCH_LEDGER) : pending)
  const credits = Math.max(AI_MIN_CREDITS, Math.ceil(records / AI_PAPERS_PER_CREDIT))
  return { records, credits, shortfall: creditsAvailable === null ? null : Math.max(0, credits - creditsAvailable) }
}

// ── Progress wording ────────────────────────────────────────────────────────

export function decidedCount(p: Pick<ScreeningProgress, 'screened' | 'unresolved' | 'conflicts'>): number {
  return p.screened + p.unresolved + p.conflicts
}

export function progressText(p: Pick<ScreeningProgress, 'screened' | 'unresolved' | 'conflicts' | 'uniqueRecords'>): string {
  return `${decidedCount(p)} of ${p.uniqueRecords} decided`
}

export function decisionAnnouncement(decision: string, p: Pick<ScreeningProgress, 'screened' | 'unresolved' | 'conflicts' | 'uniqueRecords'>): string {
  const word = decision === 'Include' ? 'Included' : decision === 'Exclude' ? 'Excluded' : decision === 'Uncertain' ? 'Marked uncertain' : decision
  return `${word}. ${progressText(p)}.`
}
