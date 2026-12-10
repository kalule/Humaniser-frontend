import { describe, expect, it } from 'vitest'
import type { PoolSource, SynthesisPoint, Theme, ThemeSource } from './literatureReview'
import {
  applyOverlay, chipLabel, countLine, coverage, fixPointMessage, groupAdjacent, isIncluded, moveItem, quoteLocation, runStage, showStance,
  themeCheck, themesFooter,
} from './literatureReviewThemes'

const src = (id: string, extra: Partial<ThemeSource> = {}): ThemeSource => ({ literatureId: id, title: `Paper ${id}`, authors: 'A B', year: 2024, stance: 'Supports', ...extra })
const pt = (id: string, verified: boolean, kind = 'Agreement'): SynthesisPoint => ({ id, kind, text: `Point ${id}`, sourceIds: [], evidence: [], verified, failureReason: verified ? null : 'x' })
const theme = (id: string, over: Partial<Theme> = {}): Theme => ({
  id, title: `Theme ${id}`, summary: null, sortOrder: 0, origin: 'Ai', verificationState: 'Verified', failureReason: null,
  sources: [src('a'), src('b')], points: [pt(`${id}1`, true)], includeInOutline: true, ...over,
})
const poolSource = (id: string): PoolSource => ({ id, title: `Paper ${id}`, authors: 'A B', year: 2024, journal: null, doi: null, evidenceLevel: 'AbstractOnly', origin: 'Search' })

describe('themeCheck', () => {
  it('is a bare "Checked" only when every point passed', () => {
    expect(themeCheck(theme('t')).label).toBe('Checked')
  })
  it('shows how many points were excluded instead of a bare "Checked"', () => {
    const c = themeCheck(theme('t', { points: [pt('1', true), pt('2', false), pt('3', false)] }))
    expect(c.label).toBe('Checked · 2 points excluded')
    expect(c.state).toBe('partial')
    expect(themeCheck(theme('t', { points: [pt('1', true), pt('2', false)] })).label).toBe('Checked · 1 point excluded')
  })
  it('needs review when no point passed or the theme itself failed', () => {
    expect(themeCheck(theme('t', { points: [pt('1', false)] })).label).toBe('Needs review')
    expect(themeCheck(theme('t', { verificationState: 'Failed' })).state).toBe('review')
  })
})

describe('wording', () => {
  it('repairs the stored "are not word for word" grammar', () => {
    expect(fixPointMessage("A quote from John et al. (2024) are not word for word in that source's passages.")).toBe("A quote from John et al. (2024) is not word for word in that source's passages.")
    expect(fixPointMessage("A quote from Lampaki and Amirul (2026) are not word for word in that source's passages.")).toContain('(2026) is not word for word')
    expect(fixPointMessage("A quote from S1 is not word for word in that source's passages.")).toContain('is not')
    expect(fixPointMessage(null)).toBe('')
  })
  it('count line mentions excluded points only when there are some', () => {
    expect(countLine([theme('a'), theme('b', { verificationState: 'Failed' })])).toBe('2 themes · 1 checked')
    expect(countLine([theme('a', { points: [pt('1', true), pt('2', false), pt('3', false)] }), theme('b')])).toBe('2 themes · 2 checked · 2 points excluded')
  })
  it('names a quote location from its field key', () => {
    expect(quoteLocation('study_design')).toBe('Study design')
    expect(quoteLocation('')).toBe('Extracted passage')
  })
  it('groups back-to-back points of one kind under one label', () => {
    const g = groupAdjacent([pt('1', true, 'TheoryDifference'), pt('2', true, 'TheoryDifference'), pt('3', true, 'Agreement'), pt('4', true, 'TheoryDifference')])
    expect(g.map(x => [x.kind, x.points.length])).toEqual([['TheoryDifference', 2], ['Agreement', 1], ['TheoryDifference', 1]])
  })
})

describe('chips', () => {
  it('uses the server label (the surname) and falls back to the first author for an older server', () => {
    expect(chipLabel(src('a', { label: 'Mamokhere (2024)', authors: 'Mamokhere John, N. Mabunda' }))).toBe('Mamokhere (2024)')
    expect(chipLabel(src('a', { authors: 'Smith, J., Jones, A.', year: 2020 }))).toBe('Smith (2020)')
  })
  it('shows a stance only when it is not "supports"', () => {
    expect(showStance('Supports')).toBe(false)
    expect(showStance('Contradicts')).toBe(true)
    expect(showStance('Mixed')).toBe(true)
  })
})

describe('coverage', () => {
  const ok = (id: string) => ({ id: `p-${id}`, kind: 'Finding', text: 't', sourceIds: [id], evidence: [{ source: id, field: 'findings', quote: 'q' }], verified: true, failureReason: null })
  const bad = (id: string, why: string) => ({ ...ok(id), verified: false, evidence: [], failureReason: why })

  it('counts only sources with a checked point in a checked theme, and lists the rest with a reason', () => {
    const themes = [
      theme('1', { sources: [src('a'), src('b')], points: [ok('a'), bad('b', 'A quote is not word for word.')] }),
      theme('2', { sources: [src('c')], verificationState: 'Failed', points: [ok('c')] }),
    ]
    const gaps = [{ gapType: 'Unplaced', sourceIds: ['d'], justification: 'its only result is a protocol aim' }, { gapType: 'Insufficient', sourceIds: ['e'], justification: 'x' }]
    const c = coverage(themes, ['a', 'b', 'c', 'd', 'e'].map(poolSource), gaps)
    expect(c.used).toBe(1)
    expect(c.total).toBe(5)
    expect(c.unused.map(s => s.id)).toEqual(['b', 'c', 'd', 'e'])
    expect(c.reasons).toEqual({
      b: 'No point from it passed the checks: A quote is not word for word.',
      c: 'No point from it passed the checks: its theme did not pass its checks',
      d: 'Not placed in a theme: its only result is a protocol aim',
      e: 'In no theme. A source that has not been extracted cannot be used until it is.',
    })
  })
})

describe('runStage', () => {
  const r = (stage: string | null, done = 0, total = 0) => ({ stage, done, total })
  it('names the stage and gives a count only where it means something', () => {
    expect(runStage(r('Reading extracted sources', 21, 21)).label).toBe('Reading 21 extracted sources')
    expect(runStage(r('Grouping into themes'))).toMatchObject({ key: 'grouping', index: 1, detail: null })
    expect(runStage(r('Verifying quotes', 22, 30))).toMatchObject({ key: 'verifying', index: 2, detail: '22 of 30 points passed so far' })
    expect(runStage(r('Finding themes across sources')).key).toBe('grouping')
    expect(runStage(r('Queued')).key).toBe('queued')
  })
})

describe('themesFooter', () => {
  const none = { running: false, outlineBuilt: false, busy: false }
  it('is disabled with a reason until a theme that passed is included', () => {
    expect(themesFooter(null, none).disabledReason).toBe('Find themes first.')
    expect(themesFooter([theme('a', { verificationState: 'Failed', includeInOutline: false })], none).disabledReason).toMatch(/No theme has passed/)
    expect(themesFooter([theme('a', { includeInOutline: false })], none).disabledReason).toMatch(/Include in outline/)
    expect(themesFooter([theme('a')], { ...none, running: true }).disabledReason).toMatch(/still being found/)
    expect(themesFooter([theme('a')], none).disabledReason).toBeNull()
  })
  it('summarises the outline and flips to "Continue to drafting" once built', () => {
    const f = themesFooter([theme('a', { points: [pt('1', true), pt('2', false)] }), theme('b'), theme('c', { includeInOutline: false })], none)
    expect(f.summary).toBe('2 themes in outline · 1 point excluded')
    expect(f.primaryLabel).toBe('Build the outline')
    expect(themesFooter([theme('a')], { ...none, outlineBuilt: true }).primaryLabel).toBe('Continue to drafting')
  })
  it('treats a theme from an older server as included when it passed', () => {
    expect(isIncluded({ verificationState: 'Verified' })).toBe(true)
    expect(isIncluded({ verificationState: 'Failed' })).toBe(false)
  })
})

describe('moveItem and overlay', () => {
  it('moves an item and leaves the array alone for a no-op', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a'])
    const same = ['a', 'b']
    expect(moveItem(same, 1, 1)).toBe(same)
    expect(moveItem(same, 0, 5)).toBe(same)
  })
  it('shows a pending delete as gone and a pending merge as one theme with both sources', () => {
    const a = theme('a', { sources: [src('1'), src('2')] })
    const b = theme('b', { sources: [src('2'), src('3')], points: [pt('b1', true)] })
    const c = theme('c')
    expect(applyOverlay([a, b, c], { deleted: ['c'], merges: [] }).map(t => t.id)).toEqual(['a', 'b'])
    const merged = applyOverlay([a, b, c], { deleted: [], merges: [{ baseId: 'a', otherId: 'b' }] })
    expect(merged.map(t => t.id)).toEqual(['a', 'c'])
    expect(merged[0].sources.map(s => s.literatureId)).toEqual(['1', '2', '3'])
    expect(merged[0].points).toHaveLength(2)
  })
})
