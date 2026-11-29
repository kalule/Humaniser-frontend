// Triage on the Screen sub-step: what a paper's decision is, the keyboard shortcuts that make one, where focus goes next, and how a title and
// the search terms are shown. Pure, so it is tested without rendering.

import type { ScreeningItem } from './literatureReview'

// ── The reviewer's decision on one paper ─────────────────────────────────────────────────────────────────

export type DecisionKind = 'include' | 'fulltext' | 'exclude'

/**
 * The reviewer's own decision, or null when the paper's state comes from the AI or the date range. The AI's verdict is shown by its own
 * label; the decision control only ever shows what the reviewer chose, so it never claims a choice they did not make.
 */
export function studentDecision(item: Pick<ScreeningItem, 'state' | 'explanation'>): DecisionKind | null {
  if (item.state === 'AwaitingFullText') return 'fulltext'
  if (item.state === 'Excluded') return 'exclude'
  if (item.state === 'Included' && item.explanation.startsWith('Included by you')) return 'include'
  return null
}

export const DECISION_LABELS: Record<DecisionKind, string> = { include: 'Include', fulltext: 'Needs full text', exclude: 'Exclude' }

/** What the Include option is called on a paper that is currently set aside: Restore puts it back. */
export const includeLabel = (item: Pick<ScreeningItem, 'state'>) => item.state === 'Excluded' || item.state === 'NotRelevant' ? 'Restore' : 'Include'

// ── Keyboard shortcuts ───────────────────────────────────────────────────────────────────────────────────

export type TriageAction = DecisionKind | 'undo' | 'next' | 'prev' | 'abstract'

export const SHORTCUTS: { key: string; label: string; action: TriageAction }[] = [
  { key: 'I', label: 'include', action: 'include' },
  { key: 'F', label: 'needs full text', action: 'fulltext' },
  { key: 'E', label: 'exclude', action: 'exclude' },
  { key: 'U', label: 'undo', action: 'undo' },
  { key: 'J', label: 'next', action: 'next' },
  { key: 'K', label: 'previous', action: 'prev' },
  { key: 'Space', label: 'abstract', action: 'abstract' },
]

export interface KeyLike {
  key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean; repeat?: boolean
  /** The event's target: a DOM element, or anything shaped like one (a test passes a plain object). */
  target?: unknown
}

interface ElementLike { tagName?: string; isContentEditable?: boolean }
const asElement = (t: unknown): ElementLike | null => (t && typeof t === 'object' ? (t as ElementLike) : null)

const TYPING = new Set(['INPUT', 'TEXTAREA', 'SELECT'])
const INTERACTIVE = new Set(['BUTTON', 'A', 'SUMMARY', 'INPUT', 'TEXTAREA', 'SELECT'])

/** True while the reviewer is typing or choosing in a field, where a letter is a letter and never a shortcut. */
export function isTypingTarget(target: unknown): boolean {
  const el = asElement(target)
  if (!el) return false
  return TYPING.has((el.tagName ?? '').toUpperCase()) || el.isContentEditable === true
}

/**
 * The action a key press stands for, or null. Never while typing, never with Ctrl, Meta, Alt or Shift (so the browser's and the
 * screen reader's own shortcuts keep working), never on a held-down key (one press is one decision), and Space only on the page itself,
 * because on a button or a link Space already means "press it".
 */
export function shortcutFor(e: KeyLike): TriageAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat) return null
  if (isTypingTarget(e.target)) return null
  const key = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toLowerCase() : e.key
  if (key === 'Space') return INTERACTIVE.has((asElement(e.target)?.tagName ?? '').toUpperCase()) ? null : 'abstract'
  switch (key) {
    case 'i': return 'include'
    case 'f': return 'fulltext'
    case 'e': return 'exclude'
    case 'u': return 'undo'
    case 'j': return 'next'
    case 'k': return 'prev'
    case 'a': return 'abstract'
    default: return null
  }
}

// ── Where focus goes ─────────────────────────────────────────────────────────────────────────────────────

/** The paper one step from the current one in the list's order. Stays put at either end, and starts at the first when none is focused. */
export function moveFocus(ids: readonly string[], current: string | null, dir: 1 | -1): string | null {
  if (ids.length === 0) return null
  const at = current === null ? -1 : ids.indexOf(current)
  if (at < 0) return ids[dir === 1 ? 0 : ids.length - 1]
  return ids[Math.min(ids.length - 1, Math.max(0, at + dir))]
}

/** After a decision, the next paper in the list; the previous one when it was the last; null when it was the only one. */
export function afterDecision(ids: readonly string[], decided: string): string | null {
  const at = ids.indexOf(decided)
  if (at < 0) return ids[0] ?? null
  return ids[at + 1] ?? ids[at - 1] ?? null
}

// ── What is said out loud ────────────────────────────────────────────────────────────────────────────────

const DECIDED_VERB: Record<DecisionKind, string> = { include: 'Included', fulltext: 'Marked as needing full text:', exclude: 'Excluded' }

/** The polite live-region line for a decision, naming the paper and where focus went. */
export function decisionAnnouncement(kind: DecisionKind, title: string, nextTitle: string | null): string {
  return `${DECIDED_VERB[kind]} ${title}.${nextTitle ? ` Next: ${nextTitle}.` : ''}`
}

// ── Titles and search terms ──────────────────────────────────────────────────────────────────────────────

const SMALL_WORDS = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'by', 'for', 'and', 'or', 'nor', 'but', 'as', 'with', 'from', 'into', 'vs', 'via'])
const KEEP_UPPER = new Set(['AI', 'ICT', 'HIV', 'AIDS', 'COVID', 'COVID-19', 'US', 'USA', 'UK', 'EU', 'UN', 'WHO', 'SA', 'GDP', 'CEO', 'HR', 'IT', 'NHS', 'STEM', 'SMES', 'SME', 'LGBTQ', 'II', 'III', 'IV'])

/**
 * Source data often gives titles in capitals. A title with letters but no lower-case at all is shown in title case, with the common
 * acronyms kept. Anything with any lower-case letter is the author's own casing and is left exactly as it is.
 */
export function displayTitle(title: string): string {
  const letters = title.replace(/[^\p{L}]/gu, '')
  if (letters.length < 6 || letters !== letters.toUpperCase() || letters === letters.toLowerCase()) return title
  let first = true
  return title.replace(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu, word => {
    const upper = word.toUpperCase()
    const lead = first
    first = false
    if (KEEP_UPPER.has(upper)) return upper === 'SMES' ? 'SMEs' : upper
    const lower = word.toLowerCase()
    if (!lead && SMALL_WORDS.has(lower)) return lower
    // Capitalise after a hyphen or apostrophe-free boundary too ("cross-sectional" -> "Cross-Sectional").
    return lower.replace(/(^|-)(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase())
  })
}

/** The words of a search worth marking: two letters or more, no repeats, longest first so a longer word is marked before its own prefix. */
export function highlightTerms(search: string): string[] {
  const words = search.toLowerCase().split(/[\s,;]+/).map(w => w.replace(/^["'(]+|["')]+$/g, '')).filter(w => w.length >= 2)
  return [...new Set(words)].sort((a, b) => b.length - a.length)
}

export interface TextPart { text: string; hit: boolean }

/** The text cut into parts, the parts that match a term (any case) flagged. No term, or no match, gives the whole text as one part. */
export function splitHighlights(text: string, terms: readonly string[]): TextPart[] {
  if (!text || terms.length === 0) return [{ text, hit: false }]
  const escaped = terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const pattern = new RegExp(`(${escaped.join('|')})`, 'giu')
  const parts: TextPart[] = []
  let last = 0
  for (const m of text.matchAll(pattern)) {
    const at = m.index ?? 0
    if (at > last) parts.push({ text: text.slice(last, at), hit: false })
    parts.push({ text: m[0], hit: true })
    last = at + m[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last), hit: false })
  return parts.length ? parts : [{ text, hit: false }]
}
