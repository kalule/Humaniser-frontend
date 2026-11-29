import { describe, expect, it } from 'vitest'
import { buildPrismaBoxes, layoutPrisma, modelBoxes, neighbourBox, NOT_REACHED } from './prismaLayout'
import { MIN_SVG_FONT_SIZE, estimateTextWidth } from './svgText'
import { prismaFlowFixture } from '../test/prismaFixture'

const text = (lines: { text: string }[]) => lines.map(l => l.text).join(' | ')

describe('buildPrismaBoxes', () => {
  it("prints the server's numbers in the PRISMA 2020 boxes", () => {
    const m = buildPrismaBoxes(prismaFlowFixture())
    expect(text(m.main.identified.lines)).toContain('(n = 100)')
    expect(text(m.main.identified.lines)).toContain('PubMed (n = 61)')
    expect(text(m.main.removed.lines)).toContain('Duplicates (DOI, PubMed or OpenAlex id) (n = 8)')
    expect(text(m.main.removed.lines)).toContain('Date filter (n = 5)')
    expect(text(m.main.screened.lines)).toContain('(n = 85)')
    expect(text(m.main.sought.lines)).toContain('(n = 16)')
    expect(text(m.main.notRetrieved.lines)).toContain('(n = 3)')
    expect(text(m.main.assessed.lines)).toContain('(n = 13)')
    expect(text(m.main.reportsExcluded.lines)).toContain('Wrong population (Adults) (n = 6)')
    expect(text(m.included.lines)).toContain('Studies included in review (n = 4)')
    expect(text(m.included.lines)).toContain('Reports of included studies (n = 5)')
  })

  it('does no arithmetic: boxes that do not add up are still printed exactly as the server sent them', () => {
    const flow = prismaFlowFixture()
    flow.boxes = flow.boxes.map(b => (b.id === 'assessed' ? { ...b, count: 999 } : b))
    expect(text(buildPrismaBoxes(flow).main.assessed.lines)).toContain('(n = 999)')
  })

  it('renders n = 0 for zero, and "Not yet reached" (greyed) for a stage with no data', () => {
    const zero = prismaFlowFixture()
    zero.boxes = zero.boxes.map(b => (b.id === 'notRetrieved' ? { ...b, count: 0 } : b))
    const m0 = buildPrismaBoxes(zero)
    expect(text(m0.main.notRetrieved.lines)).toContain('(n = 0)')
    expect(m0.main.notRetrieved.reached).toBe(true)

    const m = buildPrismaBoxes(prismaFlowFixture({}, { notReached: true }))
    expect(m.main.assessed.reached).toBe(false)
    expect(text(m.main.assessed.lines)).toContain(NOT_REACHED)
    expect(text(m.main.assessed.lines)).not.toContain('n = 0')
    expect(m.included.reached).toBe(false)
  })

  it('shows a failed or capped database next to its count', () => {
    expect(text(buildPrismaBoxes(prismaFlowFixture()).main.identified.lines)).toContain('Scopus (n = 0) — search failed')
  })

  it('has an other-methods branch only when the review used other methods', () => {
    expect(buildPrismaBoxes(prismaFlowFixture()).other).toBeNull()
    const m = buildPrismaBoxes(prismaFlowFixture({}, { other: true }))
    expect(m.other).not.toBeNull()
    expect(text(m.other!.identified.lines)).toContain('Citation searching (n = 14)')
    expect(text(m.included.lines)).toContain('From other methods (n = 2)')
  })

  it('gives every box an accessible name with its number', () => {
    const m = buildPrismaBoxes(prismaFlowFixture())
    expect(m.main.screened.label).toBe('Records screened: 85')
    expect(m.included.label).toBe('Studies included in review: 4, reports of included studies: 5')
  })

  it('marks a provisional diagram', () => {
    expect(buildPrismaBoxes(prismaFlowFixture({ complete: false })).notes.join(' ')).toContain('Provisional')
  })
})

describe('layoutPrisma', () => {
  for (const [name, f] of [['with other methods', prismaFlowFixture({}, { other: true })], ['databases only', prismaFlowFixture()]] as const) {
    it(`keeps every line readable and inside its box (${name})`, () => {
      const layout = layoutPrisma(buildPrismaBoxes(f))
      expect(layout.phases.map(p => p.label)).toEqual(['Identification', 'Screening', 'Included'])
      for (const box of layout.boxes) {
        expect(box.x + box.width).toBeLessThanOrEqual(layout.width)
        for (const line of box.lines) {
          expect(line.fontSize).toBeGreaterThanOrEqual(MIN_SVG_FONT_SIZE)
          const w = estimateTextWidth(line.text, line.fontSize, line.bold)
          const left = line.anchor === 'middle' ? line.x - w / 2 : line.x
          expect(left).toBeGreaterThanOrEqual(box.x)
          expect(left + w).toBeLessThanOrEqual(box.x + box.width)
          expect(line.y).toBeGreaterThan(box.y)
          expect(line.y).toBeLessThanOrEqual(box.y + box.height)
        }
      }
      for (const p of layout.phases) expect(estimateTextWidth(p.label, 13, true)).toBeLessThanOrEqual(p.height)
      for (const a of layout.boxes) for (const b of layout.boxes) {
        if (a === b) continue
        const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
        expect(overlap).toBe(false)
      }
    })
  }

  it('lays out 5 main boxes with 4 side boxes and connecting arrows', () => {
    const layout = layoutPrisma(buildPrismaBoxes(prismaFlowFixture()))
    expect(layout.boxes).toHaveLength(9)
    expect(layout.arrows).toHaveLength(4 + 4)
  })

  it('adds the other-methods column (8 boxes, its arrows, and the join into Included)', () => {
    const model = buildPrismaBoxes(prismaFlowFixture({}, { other: true }))
    const layout = layoutPrisma(model)
    expect(layout.boxes).toHaveLength(17)
    expect(modelBoxes(model)).toHaveLength(17)
    expect(layout.arrows).toHaveLength(8 + 4 + 3 + 1)
  })

  it('moves between boxes with the arrow keys the way the diagram reads', () => {
    const layout = layoutPrisma(buildPrismaBoxes(prismaFlowFixture()))
    expect(neighbourBox(layout, 'identified', 'ArrowDown')).toBe('screened')
    expect(neighbourBox(layout, 'identified', 'ArrowRight')).toBe('removed')
    expect(neighbourBox(layout, 'removed', 'ArrowLeft')).toBe('identified')
    expect(neighbourBox(layout, 'assessed', 'ArrowDown')).toBe('included')
    expect(neighbourBox(layout, 'identified', 'ArrowUp')).toBeNull()
  })
})
