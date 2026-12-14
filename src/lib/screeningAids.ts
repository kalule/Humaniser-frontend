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

const MAX_TERMS = 120
const MAX_PER_ITEM = 8
const MIN_WORD = 5

/**
 * Include terms for one criterion list. A list item is usually a short phrase, often with examples in brackets
 * ("Student engagement (e.g., participation, interaction)"). The phrase itself is marked when it appears, and so are its significant
 * words and each bracketed example, because an abstract rarely repeats a criterion word for word. Each item gives at most a few
 * terms, so one long item cannot crowd out the others.
 */
export function termsFromItems(items: readonly string[]): string[] {
  const out = new Set<string>()
  for (const raw of items) {
    const mine = new Set<string>()
    const add = (t: string) => { const v = t.trim().toLowerCase(); if (v.length >= 3) mine.add(v) }
    const item = raw.replace(/\be\.g\.,?|\bi\.e\.,?|\betc\.?/gi, ' ').trim()
    const bracketed = [...item.matchAll(/\(([^)]*)\)/g)].flatMap(m => m[1].split(/[,;/]/))
    const outside = item.replace(/\([^)]*\)/g, ' ')
    add(outside.replace(/\s+/g, ' '))
    for (const part of bracketed) add(part.replace(/\s+/g, ' '))
    for (const w of `${outside} ${bracketed.join(' ')}`.split(/[^\p{L}\p{N}*-]+/u)) {
      const word = w.replace(/^-+|-+$/g, '')
      if (word.replace(/\*/g, '').length >= MIN_WORD && !STOP_WORDS.has(word.toLowerCase())) add(word)
    }
    for (const t of [...mine].slice(0, MAX_PER_ITEM)) out.add(t)
  }
  return [...out].slice(0, MAX_TERMS)
}

// Words joining the parts of a criterion sentence. What follows a negating one describes something absent ("Repetition with no
// temporal spacing", "Studies without a spaced-versus-massed comparison"), so its presence in a record is no reason to exclude.
const NEGATING = new Set(['no', 'not', 'without', 'unrelated to', 'other than', 'except'])
const JOINING = /(?:^|\s+)(no|not|without|unrelated to|other than|except|as|with|where|whose|who|which|that|in|of|on|to|for|from|than|against|at|by|is|are|was|were|only|studied|delivered|occur|occurs)(?=\s+|$)/gi
const LISTING = /\s*(?:,|;|\/|\bor\b|\band\b|\bvs\.?|\bversus\b)\s*/i
// Trimmed from the ends of a phrase: articles, quantifiers, and words that say nothing about a record on their own.
const EDGE_WORDS = new Set(['the', 'a', 'an', 'any', 'all', 'only', 'its', 'their', 'study', 'studies', 'e.g.', 'i.e.', 'etc'])
// Too general to mark on their own, even as a listed alternative.
const GENERIC = new Set(['primary', 'secondary', 'outcome', 'outcomes', 'data', 'condition', 'conditions', 'participants', 'other',
  'design', 'designs', 'group', 'groups', 'sample', 'variable', 'variables', 'measure', 'measures', 'time', 'studies', 'study'])

const wordsOf = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}*-]+/u).map(w => w.replace(/^-+|-+$/g, '')).filter(Boolean)
const stem = (w: string) => w.replace(/\*$/, '').replace(/(?:ies)$/, 'y').replace(/(?:es|s)$/, '')

/** Words that describe the review's own topic: the research question and every Include list. An Exclude term made only of these is dropped. */
export function topicVocabulary(texts: readonly (string | null | undefined)[]): Set<string> {
  const v = new Set<string>()
  for (const t of texts) for (const w of wordsOf(t ?? '')) if (w.length >= 3 && !STOP_WORDS.has(w)) v.add(stem(w))
  return v
}

function phrasesOf(text: string): string[] {
  const out: string[] = []
  const parts = text.split(JOINING)
  // split with a capture group alternates [clause, joiner, clause, joiner, ...]
  for (let i = 0; i < parts.length; i += 2) {
    const before = i > 0 ? parts[i - 1].toLowerCase() : ''
    if (NEGATING.has(before)) continue
    const members = parts[i].split(LISTING).map(m => {
      const w = m.trim().split(/\s+/).filter(Boolean)
      while (w.length && EDGE_WORDS.has(w[0].toLowerCase())) w.shift()
      while (w.length && EDGE_WORDS.has(w[w.length - 1].toLowerCase())) w.pop()
      return w
    }).filter(w => w.length > 0)
    for (const w of members) {
      if (w.length >= 2 && w.length <= 4) out.push(w.join(' '))
      // A single word is marked only as one of several listed alternatives ("commentaries, and editorials").
      else if (w.length === 1 && members.length >= 2 && w[0].replace(/\*/g, '').length >= MIN_WORD
        && !STOP_WORDS.has(w[0].toLowerCase()) && !GENERIC.has(w[0].toLowerCase())) out.push(w[0])
    }
  }
  return out
}

/**
 * Exclude terms for one criterion list: phrases and listed alternatives, never every long word of a sentence (#118.5). An Exclude
 * criterion is usually a sentence ("Comparisons of spaced practice against no study"), and splitting it into words marked the review's
 * own topic (spaced, practice, students) as reasons to exclude. Terms made only of topic words are dropped, and so is anything a
 * negation describes as absent.
 */
export function excludeTermsFromItems(items: readonly string[], topic: ReadonlySet<string> = new Set()): string[] {
  const out = new Set<string>()
  for (const raw of items) {
    const mine = new Set<string>()
    const item = raw.replace(/\b(?:e\.g|i\.e)\.,?|\betc\.?/gi, ' ')
    const bracketed = [...item.matchAll(/\(([^)]*)\)/g)].map(m => m[1])
      // An aside ("if the protocol excludes them") is not a list of examples.
      .filter(b => /^\s*$/.test(b) === false && (b.split(/\s+/).filter(Boolean).length <= 4 || /[,;/]|\bor\b|\band\b|\bvs\b/i.test(b)))
    const outside = item.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
    // A leading negation ("No comparison condition at all") applies to the whole item.
    const candidates = /^(?:no|not|without)\b/i.test(outside) ? [] : phrasesOf(outside)
    for (const b of bracketed) candidates.push(...phrasesOf(b), ...(b.trim().split(/\s+/).length === 1 && b.trim().length >= MIN_WORD ? [b.trim()] : []))
    for (const c of candidates) {
      const v = c.trim().toLowerCase()
      if (v.length < 3) continue
      const significant = wordsOf(v).filter(w => !STOP_WORDS.has(w) && !EDGE_WORDS.has(w))
      if (significant.length === 0 || significant.every(w => topic.has(stem(w)))) continue
      mine.add(v)
    }
    for (const t of [...mine].slice(0, MAX_PER_ITEM)) out.add(t)
  }
  return [...out].slice(0, MAX_TERMS)
}

/** The terms to mark for a set of criteria: Include terms as before, Exclude terms as phrases with the review's topic removed. */
export function screeningTerms(
  criteria: readonly { include: readonly string[]; exclude: readonly string[] }[], researchQuestion?: string | null,
): { include: string[]; exclude: string[] } {
  const includeItems = criteria.flatMap(c => c.include)
  const topic = topicVocabulary([researchQuestion, ...includeItems])
  return { include: termsFromItems(includeItems), exclude: excludeTermsFromItems(criteria.flatMap(c => c.exclude), topic) }
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function termRegex(term: string): RegExp {
  const trunc = term.endsWith('*')
  // A plural and its singular match each other ("narrative reviews" marks "narrative review").
  const plural = !trunc && /\p{L}{3}/u.test(term) && /[a-z]$/i.test(term)
  const base = plural && /[^s]s$/i.test(term) ? term.slice(0, -1) : trunc ? term.slice(0, -1) : term
  const body = escapeRe(base).replace(/\s+/g, '\\s+')
  // Whole words (Unicode-aware); a trailing * matches any word ending.
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}${trunc ? '[\\p{L}\\p{N}]*' : plural ? '(?:e?s)?' : ''}(?![\\p{L}\\p{N}])`, 'giu')
}

/**
 * Splits text into plain, include and exclude segments, given the terms to mark (see {@link screeningTerms}). Longer matches win
 * over shorter ones that overlap them, and an Include term wins a tie (#118.5): a phrase the reviewer listed as a reason to include
 * is not shown as a reason to exclude.
 */
export function highlightSegments(text: string, include: readonly string[], exclude: readonly string[]): Segment[] {
  if (!text) return []
  const spans: { start: number; end: number; kind: Exclude<HighlightKind, 'plain'> }[] = []
  for (const [kind, terms] of [['include', include], ['exclude', exclude]] as const) {
    for (const term of new Set(terms.map(t => t.trim().toLowerCase()).filter(t => t.length >= 3))) {
      for (const m of text.matchAll(termRegex(term))) {
        if (m.index !== undefined && m[0].length > 0) spans.push({ start: m.index, end: m.index + m[0].length, kind })
      }
    }
  }
  if (spans.length === 0) return [{ text, kind: 'plain' }]
  spans.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start) || (a.kind === 'include' ? -1 : 1))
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

/** Batch sizes offered for reviewer-led suggestions (#118.6e). The server accepts 1 to AI_MAX_BATCH. */
export const AI_BATCH_CHOICES = [25, 50, 100, 200] as const
export const AI_MAX_BATCH = 500

export function aiScreeningEstimate(
  mode: 'AiAssisted' | 'ReviewerLedger', pending: number, creditsAvailable: number | null, batch: number = AI_BATCH_LEDGER,
): AiEstimate {
  const records = Math.max(0, mode === 'ReviewerLedger' ? Math.min(pending, batch) : pending)
  const credits = Math.max(AI_MIN_CREDITS, Math.ceil(records / AI_PAPERS_PER_CREDIT))
  return { records, credits, shortfall: creditsAvailable === null ? null : Math.max(0, credits - creditsAvailable) }
}

// ── Progress wording ────────────────────────────────────────────────────────

type ProgressCounts = Pick<ScreeningProgress, 'screened' | 'unresolved' | 'unscreened' | 'uniqueRecords'>

/** Records with an Include or Exclude decision. Uncertain records are not decided (#118.6b: they were counted both ways). */
export function decidedCount(p: Pick<ScreeningProgress, 'screened'>): number {
  return p.screened
}

/** "32 of 174 decided · 8 uncertain · 134 not screened": each record is counted once, and the parts add up to the total. */
export function progressText(p: ProgressCounts): string {
  const parts = [`${decidedCount(p)} of ${p.uniqueRecords} decided`]
  if (p.unresolved > 0) parts.push(`${p.unresolved} uncertain`)
  parts.push(`${p.unscreened} not screened`)
  return parts.join(' · ')
}

export function decisionAnnouncement(decision: string, p: ProgressCounts): string {
  const word = decision === 'Include' ? 'Included' : decision === 'Exclude' ? 'Excluded' : decision === 'Uncertain' ? 'Marked uncertain' : decision
  return `${word}. ${progressText(p)}.`
}
