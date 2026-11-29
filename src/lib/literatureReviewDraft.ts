import type { Evidence, OutlineSection, Section, Theme } from './literatureReview'

// Pure rules for the Draft step (step 5). No React, no network: everything the page shows about credits, length, staleness and
// review progress is decided here so it can be tested.

export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many)

/** Written in code from stored records, with no model call and no charge (backend: LitReviewMethods.Kind, LitReviewAppraisal.Kind). */
export const UNCHARGED_KINDS: ReadonlySet<string> = new Set(['Methods', 'Evidence'])
export const isCharged = (kind: string) => !UNCHARGED_KINDS.has(kind)

const written = (s: Section) => s.status === 'Drafted' || s.status === 'Edited'

// ── Credits ─────────────────────────────────────────────────────────────────────────────────────────────

export interface CreditSummary {
  /** Sections with text. */
  writtenCount: number
  /** Written by the model from evidence, so charged. */
  charged: Section[]
  /** Written in code (search and selection, source characteristics): never charged. */
  generated: Section[]
  /** No text yet because there was no usable evidence or the call failed: nothing charged. */
  needAttention: Section[]
  credits: number
  /** The one statement the page shows. */
  text: string
}

/** What was drafted and what it cost, from the sections themselves. creditsPerSection is the server's rate (4). */
export function creditSummary(sections: Section[], creditsPerSection: number, unlimited: boolean): CreditSummary {
  const done = sections.filter(written)
  const charged = done.filter(s => isCharged(s.kind))
  const generated = done.filter(s => !isCharged(s.kind))
  const needAttention = sections.filter(s => s.status === 'Failed' || (s.status === 'NotDrafted' && s.failureReason))
  const credits = charged.length * creditsPerSection
  const parts: string[] = []
  if (done.length > 0) {
    parts.push(`${charged.length} ${plural(charged.length, 'section')} written from your evidence${unlimited ? ' (included in your plan)' : ` (${credits} credits)`}.`)
  }
  if (generated.length > 0) {
    parts.push(`${generated.length} ${plural(generated.length, 'section was', 'sections were')} generated from your search and source records and ${plural(generated.length, 'was', 'were')} not charged: ${generated.map(s => s.title).join('; ')}.`)
  }
  if (needAttention.length > 0) {
    parts.push(`${needAttention.length} ${plural(needAttention.length, 'section')} could not be written and ${plural(needAttention.length, 'was', 'were')} not charged: ${needAttention.map(s => s.title).join('; ')}.`)
  }
  return { writtenCount: done.length, charged, generated, needAttention, credits, text: parts.join(' ') }
}

/** The credit part of a button or dialog: "Included in your plan" on Unlimited, else "4 credits". */
export const costLabel = (credits: number, unlimited: boolean) => (unlimited ? 'Included in your plan' : `${credits} ${plural(credits, 'credit')}`)

// ── Word counts ─────────────────────────────────────────────────────────────────────────────────────────

export type WordState = 'within' | 'over' | 'under' | 'none'
/** A section more than this far from its target is flagged. */
export const WORD_TOLERANCE = 0.25

/** Methods and source characteristics are as long as the records make them, so they are never flagged. */
export function wordState(section: Pick<Section, 'wordCount' | 'targetWords' | 'kind' | 'status'>, accepted = false): WordState {
  if (section.status === 'NotDrafted' || section.status === 'Failed' || section.wordCount === 0) return 'none'
  if (!isCharged(section.kind) || accepted) return 'within'
  const ratio = section.wordCount / Math.max(section.targetWords, 1)
  return ratio > 1 + WORD_TOLERANCE ? 'over' : ratio < 1 - WORD_TOLERANCE ? 'under' : 'within'
}

export function wordLabel(s: Pick<Section, 'wordCount' | 'targetWords'>) {
  return `${s.wordCount.toLocaleString()} ${plural(s.wordCount, 'word')} · target ~${s.targetWords.toLocaleString()}`
}

export function wordTotals(sections: Section[]) {
  return { words: sections.reduce((n, s) => n + s.wordCount, 0), target: sections.reduce((n, s) => n + s.targetWords, 0) }
}

export const WORD_TARGET_HELP = 'The target is the review length you chose in Scope, shared out across the outline sections by weight and rounded to 10. You can change a section’s target with Edit outline. A section more than 25% over or under is flagged; the search and source sections follow your records and are not.'

// ── Navigator state ─────────────────────────────────────────────────────────────────────────────────────

export type SectionState = 'notDrafted' | 'noEvidence' | 'drafted' | 'edited' | 'stale' | 'reviewed'

export function sectionState(s: Section, o: { stale?: boolean; reviewed?: boolean }): SectionState {
  if (s.status === 'NotDrafted' || s.status === 'Failed') return s.failureReason ? 'noEvidence' : 'notDrafted'
  if (o.stale) return 'stale'
  if (o.reviewed) return 'reviewed'
  return s.status === 'Edited' ? 'edited' : 'drafted'
}

export const STATE_LABEL: Record<SectionState, string> = {
  notDrafted: 'Not written', noEvidence: 'No evidence', drafted: 'Drafted', edited: 'Edited by you', stale: 'Stale', reviewed: 'Reviewed',
}

export function footerSummary(sections: Section[], reviewed: ReadonlySet<string>, stale: ReadonlySet<string>): string {
  const done = sections.filter(written)
  const rev = done.filter(s => reviewed.has(s.code)).length
  const parts = [`${rev} of ${sections.length} ${plural(sections.length, 'section')} reviewed`]
  if (stale.size > 0) parts.push(`${stale.size} stale`)
  return parts.join(' · ')
}

// ── Staleness and review marks (kept in this browser: the server has no fields for them yet) ─────────────

/** The server tracks stale, reviewed and accepted length (and keeps history) once its sections carry these fields. */
export const serverTracked = (sections: Section[]) => sections.length > 0 && sections.every(s => s.stale !== undefined)

/** Text for reading a section's history: citation tokens as author-year, nothing else changed. */
export function plainText(text: string, label: (sourceId: string, narrative: boolean) => string): string {
  return text.replace(/\{\{cite:([^}]+)\}\}/g, (_, v: string) => {
    if (v.startsWith('unknown:')) return `[${v.slice(8)}]`
    const narrative = v.startsWith('n:')
    return `(${label(narrative ? v.slice(2) : v, narrative)})`
  })
}

/** "29 Nov, 10:42" for a history row. */
export function whenLabel(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export const sectionSignature = (o: Pick<OutlineSection, 'title' | 'purpose' | 'themeIds' | 'targetWords'>) =>
  JSON.stringify([o.title, o.purpose ?? '', [...(o.themeIds ?? [])].sort(), o.targetWords])

export type Baselines = Record<string, string>

/**
 * A section is stale when the outline entry it was written from has since changed. The baseline is recorded the first time a written
 * section is seen and again after each regeneration; sections written before this existed adopt the current outline as theirs.
 */
export function staleCodes(outline: OutlineSection[], sections: Section[], baselines: Baselines): Set<string> {
  const stale = new Set<string>()
  const byCode = new Map(outline.map(o => [o.code, o]))
  for (const s of sections) {
    const o = byCode.get(s.code)
    const base = baselines[s.code]
    if (o && written(s) && base !== undefined && base !== sectionSignature(o)) stale.add(s.code)
  }
  return stale
}

export function adoptBaselines(outline: OutlineSection[], sections: Section[], baselines: Baselines): Baselines {
  const next = { ...baselines }
  for (const o of outline) {
    const s = sections.find(x => x.code === o.code)
    if (o.code && s && written(s) && next[o.code] === undefined) next[o.code] = sectionSignature(o)
  }
  return next
}

const key = (reviewId: string, what: string) => `lr-draft:${what}:${reviewId}`
function read<T>(reviewId: string, what: string, fallback: T): T {
  try { const v = localStorage.getItem(key(reviewId, what)); return v ? (JSON.parse(v) as T) : fallback } catch { return fallback }
}
function write(reviewId: string, what: string, value: unknown) {
  try { localStorage.setItem(key(reviewId, what), JSON.stringify(value)) } catch { /* private window or blocked storage: the marks last for this visit only */ }
}
export const loadReviewed = (id: string) => new Set(read<string[]>(id, 'reviewed', []))
export const saveReviewed = (id: string, v: ReadonlySet<string>) => write(id, 'reviewed', [...v])
export const loadBaselines = (id: string) => read<Baselines>(id, 'baselines', {})
export const saveBaselines = (id: string, v: Baselines) => write(id, 'baselines', v)
export const loadAccepted = (id: string) => new Set(read<string[]>(id, 'accepted', []))
export const saveAccepted = (id: string, v: ReadonlySet<string>) => write(id, 'accepted', [...v])

/** The cost of regenerating every stale section: only charged kinds cost. */
export function staleCost(sections: Section[], stale: ReadonlySet<string>, creditsPerSection: number) {
  const list = sections.filter(s => stale.has(s.code))
  return { count: list.length, credits: list.filter(s => isCharged(s.kind)).length * creditsPerSection, edited: list.filter(s => s.status === 'Edited') }
}

// ── Display text ────────────────────────────────────────────────────────────────────────────────────────

const PROPER = ['South Africa', 'South African', 'Africa', 'African', 'Sub-Saharan', 'Europe', 'European', 'Asia', 'Asian', 'America', 'American', 'United Kingdom', 'United States', 'COVID-19', 'HIV', 'AIDS', 'UK', 'USA', 'OECD', 'WHO']
const PROPER_RE = new RegExp(`\\b(${PROPER.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'gi')
const properByLower = new Map(PROPER.map(p => [p.toLowerCase(), p]))

/** Display only; the stored title is untouched. Capitalises the first letter and known proper nouns in a title that was cased in lower case. */
export function displayTitle(title: string): string {
  const t = title.trim()
  if (!t) return t
  const fixed = t.replace(PROPER_RE, m => properByLower.get(m.toLowerCase()) ?? m)
  return fixed.charAt(0).toUpperCase() + fixed.slice(1)
}

/** The verified quotes a source has in the themes a section draws on; the best evidence available for what a chip stands for. */
export function quotesFor(themes: Theme[], themeIds: string[], sourceId: string, max = 3): Evidence[] {
  const out: Evidence[] = []
  for (const t of themes) {
    if (!themeIds.includes(t.id)) continue
    for (const p of t.points) {
      if (!p.verified) continue
      for (const e of p.evidence) if (e.source === sourceId && e.quote && !out.some(x => x.quote === e.quote)) out.push(e)
    }
  }
  return out.slice(0, max)
}
