import type { PrismaBoxData, PrismaFlowData } from '../types/prisma'
import { estimateTextWidth, wrapText } from './svgText'

// PRISMA 2020 flow diagram (Page et al., BMJ 2021;372:n71), "new systematic reviews which included searches of databases,
// registers and other sources" template.
//
// Two pure steps, testable without a DOM:
//   1. buildPrismaBoxes: decide what each box SAYS. It only formats the boxes the server computed (Prisma2020.cs): it does no
//      arithmetic at all, so the figure cannot drift from the numbers table, the snapshots or the generated Methods/Results.
//   2. layoutPrisma: decide where each box GOES, wrapping its text to the box width.

/** The flow as the API returns it. Kept under its historical name for existing callers. */
export type PrismaFlowExtended = PrismaFlowData

export type PrismaLineKind = 'heading' | 'count' | 'detail' | 'muted'

export interface PrismaLine {
  text: string
  kind: PrismaLineKind
}

export type PrismaBoxId = string

export interface PrismaBox {
  id:      PrismaBoxId
  lines:   PrismaLine[]
  /** False when the stage has not been reached: drawn greyed, with "Not yet reached" instead of a number. */
  reached: boolean
  /** Accessible name, e.g. "Records screened: 1,284". */
  label:   string
}

const BRANCH_IDS = ['identified', 'removed', 'screened', 'excluded', 'sought', 'notRetrieved', 'assessed', 'reportsExcluded'] as const
type BranchId = (typeof BRANCH_IDS)[number]
export type PrismaBranchBoxes = Record<BranchId, PrismaBox>

export interface PrismaModel {
  main:     PrismaBranchBoxes
  /** Only when the review used other methods (citation searching, or legacy imported papers). */
  other:    PrismaBranchBoxes | null
  included: PrismaBox
  notes:    string[]
}

export const NOT_REACHED = 'Not yet reached'

export const formatCount = (value: number) => value.toLocaleString('en-US')
const n = (value: number) => `(n = ${formatCount(value)})`
const otherId = (id: BranchId) => `other${id[0].toUpperCase()}${id.slice(1)}`

/** Lines under a count that are not part of it (records still pending, unresolved) read as notes, not as sub-counts. */
const ANNOTATION_KEYS = new Set(['pending', 'unresolved'])

function sourceSuffix(flow: PrismaFlowData, source: string): string {
  const log = flow.searchLog?.find(l => l.source === source)
  if (!log) return ''
  const parts: string[] = []
  if (log.failedRuns > 0) parts.push(log.failedRuns === log.runs ? 'search failed' : `${log.failedRuns} of ${log.runs} searches failed`)
  if (log.capped && log.cap) parts.push(`capped at ${formatCount(log.cap)} per search`)
  return parts.length > 0 ? ` — ${parts.join('; ')}` : ''
}

function boxFrom(flow: PrismaFlowData, data: PrismaBoxData | undefined, id: string): PrismaBox {
  if (!data) return { id, lines: [{ text: NOT_REACHED, kind: 'muted' }], reached: false, label: `${id}: ${NOT_REACHED}` }
  const reached = data.count !== null && data.count !== undefined
  const lines: PrismaLine[] = []
  const baseId = data.branch === 'other' ? `${id[5].toLowerCase()}${id.slice(6)}` : id

  if (baseId === 'identified') {
    lines.push({ text: `${data.label}:`, kind: 'heading' })
    lines.push(reached ? { text: n(data.count!), kind: 'count' } : { text: NOT_REACHED, kind: 'muted' })
    if (reached) for (const l of data.breakdown) lines.push({ text: `${l.label} ${n(l.count)}${sourceSuffix(flow, l.key)}`, kind: 'detail' })
  } else if (baseId === 'removed') {
    lines.push({ text: `${data.label}:`, kind: 'heading' })
    lines.push(reached ? { text: n(data.count!), kind: 'count' } : { text: NOT_REACHED, kind: 'muted' })
    if (reached) for (const l of data.breakdown) lines.push({ text: `${l.label} ${n(l.count)}`, kind: 'detail' })
  } else {
    lines.push({ text: data.label, kind: 'heading' })
    lines.push(reached ? { text: n(data.count!), kind: 'count' } : { text: NOT_REACHED, kind: 'muted' })
    if (reached) {
      for (const l of data.breakdown) {
        lines.push({ text: `${l.label} ${n(l.count)}`, kind: ANNOTATION_KEYS.has(l.key) ? 'muted' : 'detail' })
      }
    }
  }
  const label = `${data.label}${data.branch === 'other' ? ' (other methods)' : ''}: ${reached ? formatCount(data.count!) : NOT_REACHED}`
  return { id, lines, reached, label }
}

function includedBox(data: PrismaBoxData | undefined): PrismaBox {
  if (!data || data.count === null || data.count === undefined) {
    return {
      id: 'included', reached: false, label: `Studies included in review: ${NOT_REACHED}`,
      lines: [{ text: 'Studies included in review', kind: 'heading' }, { text: NOT_REACHED, kind: 'muted' }],
    }
  }
  const studies = data.studies ?? data.count
  const lines: PrismaLine[] = [
    { text: `Studies included in review ${n(studies)}`, kind: 'heading' },
    { text: `Reports of included studies ${n(data.count)}`, kind: 'count' },
  ]
  for (const l of data.breakdown) lines.push({ text: `${l.label} ${n(l.count)}`, kind: 'detail' })
  return {
    id: 'included', reached: true, lines,
    label: `Studies included in review: ${formatCount(studies)}, reports of included studies: ${formatCount(data.count)}`,
  }
}

export function buildPrismaBoxes(flow: PrismaFlowData): PrismaModel {
  const byId = new Map((flow.boxes ?? []).map(b => [b.id, b]))
  const branch = (other: boolean) => Object.fromEntries(BRANCH_IDS.map(id => {
    const key = other ? otherId(id) : id
    return [id, boxFrom(flow, byId.get(key), key)]
  })) as PrismaBranchBoxes

  const notes: string[] = []
  if (!flow.complete && flow.reconciled) notes.push('Provisional: screening was not complete when these counts were generated.')
  if (flow.searchLogIncomplete) notes.push('Per-database counts are records added to the review; raw hit counts were not recorded for these searches.')

  return {
    main: branch(false),
    other: flow.hasOtherMethods ? branch(true) : null,
    included: includedBox(byId.get('included')),
    notes,
  }
}

/** Every box of the model in reading order (main branch, other branch, included). */
export function modelBoxes(model: PrismaModel): PrismaBox[] {
  return [...BRANCH_IDS.map(id => model.main[id]), ...(model.other ? BRANCH_IDS.map(id => model.other![id]) : []), model.included]
}

// ── Layout ───────────────────────────────────────────────────────────────────

export const PRISMA_FONT = {
  heading: 12,
  count:   12,
  detail:  11,
  muted:   11,
  phase:   13,
  note:    11,
} as const

const LINE_GAP = 1.35
const PAD_X = 10
const PAD_Y = 9

export interface LaidOutLine {
  text:     string
  kind:     PrismaLineKind
  x:        number
  y:        number   // baseline
  fontSize: number
  bold:     boolean
  anchor:   'start' | 'middle'
}

export interface LaidOutBox {
  id:      PrismaBoxId
  x:       number
  y:       number
  width:   number
  height:  number
  lines:   LaidOutLine[]
  reached: boolean
  label:   string
}

export interface PrismaArrow {
  points: [number, number][]
}

export interface PrismaPhase {
  label: string
  x:     number
  y:     number
  width: number
  height: number
}

export interface PrismaLayout {
  width:   number
  height:  number
  boxes:   LaidOutBox[]
  arrows:  PrismaArrow[]
  phases:  PrismaPhase[]
  notes:   LaidOutLine[]
}

const MARGIN = 16
const PHASE_W = 30
const PHASE_GAP = 14
const MAIN_W = 300
const SIDE_W = 300
const COL_GAP = 56
const ROW_GAP = 34
const PHASE_SEP = 10
const BRANCH_GAP = 40

function wrapBox(box: PrismaBox, width: number, centred: boolean): { lines: Omit<LaidOutLine, 'x' | 'y'>[]; height: number } {
  const inner = width - PAD_X * 2
  const out: Omit<LaidOutLine, 'x' | 'y'>[] = []
  for (const line of box.lines) {
    const fontSize = PRISMA_FONT[line.kind]
    const bold = line.kind === 'heading'
    // Detail lines are indented under their count line.
    const indent = line.kind === 'detail' && !centred ? 12 : 0
    for (const text of wrapText(line.text, inner - indent, fontSize, bold)) {
      out.push({ text, kind: line.kind, fontSize, bold, anchor: centred ? 'middle' : 'start' })
    }
  }
  const height = PAD_Y * 2 + out.reduce((s, l) => s + l.fontSize * LINE_GAP, 0)
  return { lines: out, height }
}

function place(box: PrismaBox, x: number, y: number, width: number, height: number, wrapped: ReturnType<typeof wrapBox>, centred: boolean): LaidOutBox {
  // Vertically centre the text block inside a box that may be taller than its own content.
  let cursor = y + (height - (wrapped.height - PAD_Y * 2)) / 2
  const lines = wrapped.lines.map(l => {
    const lh = l.fontSize * LINE_GAP
    const baseline = cursor + lh * 0.75
    cursor += lh
    const indent = l.kind === 'detail' && !centred ? 12 : 0
    return { ...l, x: centred ? x + width / 2 : x + PAD_X + indent, y: baseline }
  })
  return { id: box.id, x, y, width, height, lines, reached: box.reached, label: box.label }
}

export function layoutPrisma(model: PrismaModel): PrismaLayout {
  const mainX = MARGIN + PHASE_W + PHASE_GAP
  const sideX = mainX + MAIN_W + COL_GAP
  const otherX = sideX + SIDE_W + BRANCH_GAP
  const otherSideX = otherX + MAIN_W + COL_GAP
  const width = (model.other ? otherSideX + SIDE_W : sideX + SIDE_W) + MARGIN

  const boxes: LaidOutBox[] = []
  const arrows: PrismaArrow[] = []
  const rowSpans: { top: number; bottom: number }[] = []

  // Each row: main box + side box, and the same pair for the other-methods branch when it exists.
  const pairs: [BranchId, BranchId][] = [['identified', 'removed'], ['screened', 'excluded'], ['sought', 'notRetrieved'], ['assessed', 'reportsExcluded']]
  // Identification | Screening (rows 1-3) | Included
  const phaseOfRow = [0, 1, 1, 1, 2]
  const phaseLabels = ['Identification', 'Screening', 'Included']
  const minRowHeight = (i: number) => {
    const single = phaseOfRow.filter(p => p === phaseOfRow[i]).length === 1
    return single ? estimateTextWidth(phaseLabels[phaseOfRow[i]], PRISMA_FONT.phase, true) + 20 : 52
  }

  let y = MARGIN
  const mainColumn: LaidOutBox[] = []
  const otherColumn: LaidOutBox[] = []
  pairs.forEach(([mainId, sideId], i) => {
    if (i > 0 && phaseOfRow[i] !== phaseOfRow[i - 1]) y += PHASE_SEP
    const centred = i > 0
    const items: { box: PrismaBox; x: number; w: number; centred: boolean; column?: LaidOutBox[]; side?: boolean }[] = [
      { box: model.main[mainId], x: mainX, w: MAIN_W, centred, column: mainColumn },
      { box: model.main[sideId], x: sideX, w: SIDE_W, centred: false, side: true },
    ]
    if (model.other) {
      items.push(
        { box: model.other[mainId], x: otherX, w: MAIN_W, centred, column: otherColumn },
        { box: model.other[sideId], x: otherSideX, w: SIDE_W, centred: false, side: true },
      )
    }
    const wrapped = items.map(it => wrapBox(it.box, it.w, it.centred))
    // Boxes in a row share a height so connecting arrows meet both mid-edge.
    const h = Math.max(...wrapped.map(w => w.height), minRowHeight(i))
    items.forEach((it, k) => {
      const laid = place(it.box, it.x, y, it.w, h, wrapped[k], it.centred)
      boxes.push(laid)
      it.column?.push(laid)
      if (it.side) arrows.push({ points: [[it.x - COL_GAP, y + h / 2], [it.x, y + h / 2]] })
    })
    rowSpans.push({ top: y, bottom: y + h })
    y += h + ROW_GAP
  })

  // Included row.
  y += PHASE_SEP
  const iw = wrapBox(model.included, MAIN_W, true)
  const ih = Math.max(iw.height, minRowHeight(4))
  const included = place(model.included, mainX, y, MAIN_W, ih, iw, true)
  boxes.push(included)
  mainColumn.push(included)
  rowSpans.push({ top: y, bottom: y + ih })
  y += ih + ROW_GAP

  const down = (column: LaidOutBox[]) => {
    for (let i = 0; i < column.length - 1; i++) {
      const a = column[i]
      const b = column[i + 1]
      arrows.push({ points: [[a.x + a.width / 2, a.y + a.height], [a.x + a.width / 2, b.y]] })
    }
  }
  down(mainColumn)
  if (model.other) {
    down(otherColumn)
    // Reports from other methods that pass full-text assessment join "Studies included in review".
    const last = otherColumn[otherColumn.length - 1]
    const midY = included.y + included.height / 2
    arrows.push({ points: [[last.x + last.width / 2, last.y + last.height], [last.x + last.width / 2, midY], [included.x + included.width, midY]] })
  }

  const phases: PrismaPhase[] = phaseLabels.map((label, p) => {
    const spans = rowSpans.filter((_, i) => phaseOfRow[i] === p)
    const top = spans[0].top
    const bottom = spans[spans.length - 1].bottom
    return { label, x: MARGIN, y: top, width: PHASE_W, height: bottom - top }
  })

  let height = y - ROW_GAP + MARGIN
  const notes: LaidOutLine[] = []
  if (model.notes.length > 0) {
    height += 4
    for (const note of model.notes) {
      for (const text of wrapText(note, width - MARGIN * 2, PRISMA_FONT.note)) {
        height += PRISMA_FONT.note * LINE_GAP
        notes.push({ text, kind: 'muted', x: MARGIN, y: height - PRISMA_FONT.note * 0.35, fontSize: PRISMA_FONT.note, bold: false, anchor: 'start' })
      }
    }
    height += MARGIN / 2
  }

  return { width, height, boxes, arrows, phases, notes }
}

/**
 * The box reached from `fromId` by an arrow key: the nearest box whose centre lies in that direction, preferring boxes in the
 * same row or column. Lets keyboard users walk the diagram the way it reads.
 */
export function neighbourBox(layout: PrismaLayout, fromId: string, key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'): string | null {
  const from = layout.boxes.find(b => b.id === fromId)
  if (!from) return layout.boxes[0]?.id ?? null
  const cx = (b: LaidOutBox) => b.x + b.width / 2
  const cy = (b: LaidOutBox) => b.y + b.height / 2
  let best: { id: string; score: number } | null = null
  for (const b of layout.boxes) {
    if (b.id === from.id) continue
    const dx = cx(b) - cx(from)
    const dy = cy(b) - cy(from)
    const primary = key === 'ArrowRight' ? dx : key === 'ArrowLeft' ? -dx : key === 'ArrowDown' ? dy : -dy
    const cross = key === 'ArrowRight' || key === 'ArrowLeft' ? Math.abs(dy) : Math.abs(dx)
    if (primary <= 1) continue
    const score = primary + cross * 2
    if (!best || score < best.score) best = { id: b.id, score }
  }
  return best?.id ?? null
}
