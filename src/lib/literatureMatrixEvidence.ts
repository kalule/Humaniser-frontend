// The Review evidence sub-step's view of the matrix: which columns show by default, how a value is flagged, what an unextracted row looks like,
// and when the table should hint that it scrolls sideways. Pure, so it is tested without rendering.

import { flagLabel, type MatrixCell, type MatrixColumn, type MatrixStudy } from './literatureMatrix'

// ── Columns ──────────────────────────────────────────────────────────────────────────────────────────────

export type ColumnMode = 'essential' | 'all'

/**
 * The six columns a student checks first: Aim, Context, Method (the methodology column), Sample, Findings and Limitations. The other
 * eight (research questions, theory, data collection, analysis, outcomes, recommendations, future research, relevance) are one click away.
 */
export const ESSENTIAL_KEYS = ['aim', 'context', 'design', 'sample', 'findings', 'limitations'] as const

/** The columns to show for a mode, in the matrix's own order. A matrix that lacks all six essentials (a custom one) shows everything. */
export function columnsForMode(columns: readonly MatrixColumn[], mode: ColumnMode): MatrixColumn[] {
  if (mode === 'all') return [...columns]
  const essential = columns.filter(c => (ESSENTIAL_KEYS as readonly string[]).includes(c.key))
  return essential.length > 0 ? essential : [...columns]
}

export function columnModeLabels(columns: readonly MatrixColumn[]): { essential: string; all: string; canToggle: boolean } {
  const essential = columnsForMode(columns, 'essential').length
  return {
    essential: `Essential (${essential})`,
    all: `All ${columns.length} columns`,
    // Nothing to choose between when the essentials are everything there is.
    canToggle: essential < columns.length,
  }
}

// ── A value, and what to doubt about it ─────────────────────────────────────────────────────────────────

export interface CellFlags {
  /** The model said it was not sure. */
  lowConfidence: boolean
  /** A value was proposed but its passage could not be confirmed in the text ("Check this"). */
  unsupported: boolean
  /** Why the code distrusted it, in words, or null. */
  flagText: string | null
  /** The researcher wrote or corrected this value. */
  edited: boolean
  /** Anything above that deserves a look before the value is relied on. */
  needsCheck: boolean
}

export function cellFlags(cell: MatrixCell | undefined | null): CellFlags {
  if (!cell) return { lowConfidence: false, unsupported: false, flagText: null, edited: false, needsCheck: false }
  const edited = cell.edited || cell.status === 'UserSupplied'
  // The researcher's own value is not the model's, so the model's doubts do not apply to it.
  const lowConfidence = !edited && (cell.confidence ?? '').toLowerCase() === 'low'
  const unsupported = !edited && cell.status === 'Uncertain'
  const flagText = edited ? null : flagLabel(cell.flag)
  return { lowConfidence, unsupported, flagText, edited, needsCheck: lowConfidence || unsupported || flagText !== null }
}

// ── Rows ─────────────────────────────────────────────────────────────────────────────────────────────────

/** A row with nothing extracted (and nothing entered by hand): shown as one muted line, not a "Not extracted" pill in every column. */
export function isUnextracted(row: Pick<MatrixStudy, 'extractionState' | 'cells'>): boolean {
  return row.extractionState !== 'Extracted' && !row.cells.some(c => c.value)
}

export function unextractedText(row: Pick<MatrixStudy, 'extractionState'>): string {
  switch (row.extractionState) {
    case 'Queued': return 'waiting to be analysed'
    case 'Failed': return 'could not be analysed'
    default: return 'not extracted yet'
  }
}

// ── Scrolling sideways ───────────────────────────────────────────────────────────────────────────────────

export interface ScrollMetrics { scrollLeft: number; clientWidth: number; scrollWidth: number }

/** 'more' while there is table off the right edge, so the page can say so; 'none' when it all fits or the end is reached. */
export function scrollCue(m: ScrollMetrics): 'more' | 'none' {
  const hidden = m.scrollWidth - m.clientWidth
  return hidden > 8 && m.scrollLeft < hidden - 8 ? 'more' : 'none'
}
