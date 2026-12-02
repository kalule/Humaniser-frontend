// What the Extract sub-step tells the student before they spend anything: what the cost is and what they have left, how many sources one
// run can take, why the counts differ, and what the sources are made of. Pure, so the wording and the arithmetic are tested.

import type { Extraction } from './literatureReview'
import type { MatrixStudy } from './literatureMatrix'

const sources = (n: number) => `${n} ${n === 1 ? 'source' : 'sources'}`
const credits = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'credit' : 'credits'}`

// ── Cost ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface CreditNote { line: string; warning: string | null }

/**
 * The credit figure explained. Credits are charged on every plan against the monthly credit limit (Unlimited covers words, not credits),
 * so the line says what a source costs, what this run can cost at most, and what is left. A source with no text to read costs nothing, which
 * is why every figure is "up to".
 */
export function creditNote(o: { creditsPerStudy: number; count: number; creditsLeft: number | null; unlimitedWords?: boolean }): CreditNote {
  const max = o.count * o.creditsPerStudy
  let line = `${credits(o.creditsPerStudy)} per source. This run: up to ${credits(max)}.`
  if (o.creditsLeft !== null) line += ` You have ${credits(Math.max(0, o.creditsLeft))} left this month.`
  if (o.unlimitedWords) line += ' Your Professional plan covers words, not credits.'
  const short = o.creditsLeft !== null && max > Math.max(0, o.creditsLeft)
  return { line, warning: short ? 'That is more than you have left. The run stops when credits run out, and a source it did not read is not charged.' : null }
}

// ── One run's limits ─────────────────────────────────────────────────────────────────────────────────────

export interface BatchLimit {
  /** Sources this run will take. */
  now: number
  /** Sources left for a later run. */
  later: number
  /** What set the limit, or null when everything fits. */
  reason: 'run' | 'day' | null
  /** Nothing can run now (today's allowance is used up). */
  blocked: boolean
  /** "Extracting 300 now, 100 in the next batch." with the reason, or null. */
  note: string | null
}

/** A run takes at most `maxPerRun` sources and the user at most `leftToday` more today. 0 or unknown (null) means no limit is known. */
export function batchLimit(count: number, maxPerRun: number | null | undefined, leftToday: number | null | undefined): BatchLimit {
  const perRun = maxPerRun && maxPerRun > 0 ? maxPerRun : Infinity
  const today = leftToday === null || leftToday === undefined ? Infinity : Math.max(0, leftToday)
  const limit = Math.min(perRun, today)
  const now = Math.min(count, limit)
  const later = count - now
  const reason = later === 0 ? null : today <= perRun ? 'day' : 'run'
  const blocked = count > 0 && now === 0
  let note: string | null = null
  if (blocked) note = "You have used today's allowance of sources. Come back tomorrow; nothing is charged for the ones not read."
  else if (later > 0) {
    note = `Extracting ${now} now, ${later} in the next batch. ${reason === 'day'
      ? `Your daily limit leaves room for ${now} more ${now === 1 ? 'source' : 'sources'} today.`
      : `One run covers up to ${Math.round(perRun)} sources.`}`
  }
  return { now, later, reason, blocked, note }
}

// ── Why the counts differ, and what the sources are made of ─────────────────────────────────────────────

export interface CountsInfo {
  summary: string
  /** Why "in the review" and "can be extracted" differ, or null when they do not. */
  explanation: string | null
  /** True when the explanation is about sources the reviewer can still do something about at the Screen step. */
  actionable: boolean
}

export function countsInfo(e: Pick<Extraction, 'poolSize' | 'inMatrix' | 'extracted' | 'notLinked' | 'matrixId'>): CountsInfo {
  const ready = e.matrixId ? e.inMatrix : e.poolSize - e.notLinked
  const parts: string[] = []
  if (e.notLinked > 0) parts.push(`${sources(e.notLinked)} ${e.notLinked === 1 ? 'has' : 'have'} no identifier (such as a DOI) to link ${e.notLinked === 1 ? 'it' : 'them'} to a record, so ${e.notLinked === 1 ? 'it' : 'they'} cannot be extracted.`)
  // Two included papers that are the same work share one record and are read once.
  const merged = e.matrixId ? e.poolSize - e.inMatrix - e.notLinked : 0
  if (merged > 0) parts.push(`${sources(merged)} ${merged === 1 ? 'is' : 'are'} the same work as another source and ${merged === 1 ? 'is' : 'are'} read once.`)
  return {
    summary: `${e.poolSize} in the review · ${ready} can be extracted · ${e.extracted} extracted`,
    explanation: parts.length ? parts.join(' ') : null,
    actionable: e.notLinked > 0,
  }
}

/** "41 abstract only · 20 full text", counted over the sources that will be extracted (those taken out of the review are not). */
export function sourceQuality(rows: readonly MatrixStudy[], hidden: ReadonlySet<string> = new Set()): string | null {
  const shown = rows.filter(r => !hidden.has(r.id))
  if (shown.length === 0) return null
  const abstract = shown.filter(r => r.material === 'Abstract').length
  const full = shown.filter(r => r.material === 'FullText').length
  const details = shown.filter(r => r.material === 'Metadata').length
  const parts = [`${abstract} abstract only`, `${full} full text`]
  if (details > 0) parts.push(`${details} details only`)
  return parts.join(' · ')
}

// ── The relevance gate ───────────────────────────────────────────────────────────────────────────────────

/** Shown before spending when included papers were only partial matches. It never blocks extraction. */
export function relevanceGate(partialInReview: number | undefined): string | null {
  if (!partialInReview || partialInReview <= 0) return null
  return `${partialInReview} included ${partialInReview === 1 ? 'paper was' : 'papers were'} only ${partialInReview === 1 ? 'a partial match' : 'partial matches'}. Review ${partialInReview === 1 ? 'it' : 'them'} first?`
}

// ── Reading studies again for fields added since ─────────────────────────────────────────────────────────

export interface RereadOffer {
  /** The matrix rows this run reads again: all of them, or as many as one run and today's allowance allow. */
  ids: string[]
  /** Sources left for a later run. */
  later: number
  credits: number
  label: string
  /** What it does and does not do, before anything is spent. */
  line: string
  blocked: boolean
  note: string | null
}

/**
 * The offer to read already-extracted sources again because the matrix gained evidence fields after they were read (design facts, mediators
 * and moderators tested and supported). Null when no source is in that position. It reads the whole source again, so the line says what
 * happens to what the researcher already edited, and the same one-run and daily limits as the ordinary Extract apply.
 */
export function rereadOffer(e: Pick<Extraction, 'rereadStudyIds' | 'creditsPerStudy' | 'maxStudiesPerRun' | 'studiesLeftToday'>): RereadOffer | null {
  const all = e.rereadStudyIds ?? []
  if (all.length === 0) return null
  const limit = batchLimit(all.length, e.maxStudiesPerRun, e.studiesLeftToday)
  const ids = all.slice(0, limit.now)
  const credits = ids.length * e.creditsPerStudy
  return {
    ids, later: limit.later, credits, blocked: limit.blocked, note: limit.note,
    label: `Read ${sources(ids.length)} again · up to ${credits.toLocaleString('en-US')} credits`,
    line: `${sources(all.length)} already extracted ${all.length === 1 ? 'was' : 'were'} read before new evidence fields existed (design facts, and which mediators and moderators were tested and which were supported). `
      + 'Reading a source again fills them. It reads every field of that source again, keeps what you edited yourself, and costs the same as a first read.',
  }
}
