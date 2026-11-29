// The PRISMA-style counts at the top of the Screen sub-step: identified, duplicates removed, screened, excluded, included. Pure, so the arithmetic
// and the export are tested. "Identified" and "duplicates" come from the search; the rest follow the reviewer's decisions as they are made.

import type { ScreeningState } from './literatureReview'

export interface ScreeningFlow {
  /** Records found by the database searches, before duplicates were removed. */
  identified: number
  duplicates: number
  /** Papers in screening: what the search left after duplicates, however far the reviewer has got. */
  screened: number
  /** Set aside by the reviewer, the AI or the date range. */
  excluded: number
  /** Included, or included and awaiting full text. */
  included: number
  /** Screened but not yet included or excluded (needs a decision, an AI suggestion, or not screened yet). */
  awaiting: number
  /** identified − duplicates equals screened. False means something entered screening that the search did not report (or the reverse). */
  reconciles: boolean
  mismatch: string | null
}

const n = (counts: Partial<Record<ScreeningState, number>>, s: ScreeningState) => counts[s] ?? 0

/**
 * `found` and `unique` are the search's own figures. screened, excluded and included are counted from the papers' current states, so they move with
 * every decision, and awaiting is what is left of screened, so the three always add up to it.
 */
export function screeningFlow(search: { found: number; unique: number }, counts: Partial<Record<ScreeningState, number>>): ScreeningFlow {
  const screened = (Object.values(counts) as number[]).reduce((a, b) => a + b, 0)
  const excluded = n(counts, 'Excluded') + n(counts, 'NotRelevant')
  const included = n(counts, 'Included') + n(counts, 'AwaitingFullText')
  const identified = Math.max(0, search.found)
  // The same rule the Sources step uses: duplicates are what the search found beyond its unique records, never negative.
  const duplicates = Math.max(0, identified - Math.min(search.unique, identified))
  const reconciles = identified - duplicates === screened
  return {
    identified, duplicates, screened, excluded, included,
    awaiting: Math.max(0, screened - excluded - included),
    reconciles,
    mismatch: reconciles ? null
      : `${identified.toLocaleString('en-US')} identified − ${duplicates.toLocaleString('en-US')} duplicates = ${(identified - duplicates).toLocaleString('en-US')}, but ${screened.toLocaleString('en-US')} papers are in screening (for example papers added by hand, or a search run again since).`,
  }
}

export interface ReasonCount { label: string; count: number }

/** The reasons papers were excluded, most common first. A code with no label is shown by its code, and the AI's own exclusions are named as such. */
export function excludedByReason(byCode: Record<string, number>, labels: Record<string, string>): ReasonCount[] {
  return Object.entries(byCode)
    .filter(([, count]) => count > 0)
    .map(([code, count]) => ({ label: code === 'AI' ? 'Judged not relevant by AI screening' : labels[code] ?? code, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
}

// Same rule as the exclusions CSV: quote every field, and neutralise a leading =, +, - or @ so a spreadsheet never runs text as a formula.
const cell = (value: string | number) => {
  const text = String(value)
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return `"${safe.replace(/"/g, '""')}"`
}

/** The counts as a CSV a supervisor can read next to the review, with the reasons under "excluded". Starts with a byte order mark so Excel reads it as UTF-8. */
export function screeningFlowCsv(flow: ScreeningFlow, reasons: readonly ReasonCount[], at: Date): string {
  const rows: (string | number)[][] = [
    ['Stage', 'Count', 'Note'],
    ['Records identified through database searching', flow.identified, ''],
    ['Duplicate records removed', flow.duplicates, ''],
    ['Records screened (title and abstract)', flow.screened, ''],
    ['Records excluded', flow.excluded, ''],
    ...reasons.map(r => [`  Excluded: ${r.label}`, r.count, ''] as (string | number)[]),
    ['Records included', flow.included, 'Includes papers awaiting full text'],
    ['Not yet decided', flow.awaiting, 'Needs your decision, an AI suggestion not yet included, or not screened yet'],
    ['Counts as at', at.toISOString(), flow.mismatch ?? ''],
  ]
  return '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n'
}
