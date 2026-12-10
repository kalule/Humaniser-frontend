import { describe, expect, it } from 'vitest'
import { batchLimit, chargeable, chargedLine, countsInfo, creditNote, keepMatrix, relevanceGate, rereadOffer, sourceQuality, withChargeable } from './literatureReviewExtractInfo'
import type { Matrix, MatrixStudy } from './literatureMatrix'

describe('creditNote', () => {
  it('says what a source costs, what this run can cost at most, and what is left', () => {
    const n = creditNote({ creditsPerStudy: 3, count: 61, creditsLeft: 2450 })
    expect(n.line).toBe('3 credits per source. This run: up to 183 credits. You have 2,450 credits left this month.')
    expect(n.warning).toBeNull()
  })
  it('explains that an Unlimited plan is about words, not credits', () => {
    expect(creditNote({ creditsPerStudy: 3, count: 61, creditsLeft: 9000, unlimitedWords: true }).line).toContain('Your Professional plan covers words, not credits.')
  })
  it('warns, without blocking, when the run could cost more than is left', () => {
    const n = creditNote({ creditsPerStudy: 3, count: 61, creditsLeft: 120 })
    expect(n.warning).toBe('That is more than you have left. The run stops when credits run out, and a source it did not read is not charged.')
    expect(creditNote({ creditsPerStudy: 3, count: 40, creditsLeft: 120 }).warning).toBeNull()   // exactly enough
    expect(creditNote({ creditsPerStudy: 3, count: 1, creditsLeft: 0 }).warning).not.toBeNull()
  })
  it('is plain when the balance is not known', () => {
    const n = creditNote({ creditsPerStudy: 3, count: 1, creditsLeft: null })
    expect(n.line).toBe('3 credits per source. This run: up to 3 credits.')
    expect(n.warning).toBeNull()
  })
})

describe('batchLimit', () => {
  it('takes everything when it fits, and says nothing', () => {
    expect(batchLimit(61, 500, 300)).toEqual({ now: 61, later: 0, reason: null, blocked: false, note: null })
  })
  it('splits at the per-run limit and says so', () => {
    const b = batchLimit(600, 500, 1000)
    expect(b).toMatchObject({ now: 500, later: 100, reason: 'run', blocked: false })
    expect(b.note).toBe('Extracting 500 now, 100 in the next batch. One run covers up to 500 sources.')
  })
  it('splits at what is left of the daily allowance, which is the tighter limit here', () => {
    const b = batchLimit(400, 500, 300)
    expect(b).toMatchObject({ now: 300, later: 100, reason: 'day' })
    expect(b.note).toBe('Extracting 300 now, 100 in the next batch. Your daily limit leaves room for 300 more sources today.')
  })
  it('is blocked, with the reason, when today\'s allowance is used up', () => {
    const b = batchLimit(10, 500, 0)
    expect(b).toMatchObject({ now: 0, later: 10, blocked: true })
    expect(b.note).toContain("used today's allowance")
  })
  it('applies no limit it does not know, and is never blocked with nothing to extract', () => {
    expect(batchLimit(600, undefined, undefined)).toMatchObject({ now: 600, later: 0 })
    expect(batchLimit(600, 0, null)).toMatchObject({ now: 600, later: 0 })
    expect(batchLimit(0, 500, 0).blocked).toBe(false)
  })
})

describe('countsInfo', () => {
  it('reads "62 in the review · 61 can be extracted · 0 extracted" and explains a source with no identifier', () => {
    const c = countsInfo({ matrixId: 'm', poolSize: 62, inMatrix: 61, extracted: 0, notLinked: 1 })
    expect(c.summary).toBe('62 in the review · 61 can be extracted · 0 extracted')
    expect(c.explanation).toBe('1 source has no identifier (such as a DOI) to link it to a record, so it cannot be extracted.')
    expect(c.actionable).toBe(true)
  })
  it('explains sources that are the same work as another, which are read once', () => {
    const c = countsInfo({ matrixId: 'm', poolSize: 63, inMatrix: 61, extracted: 5, notLinked: 0 })
    expect(c.explanation).toBe('2 sources are the same work as another source and are read once.')
    expect(c.actionable).toBe(false)
  })
  it('explains both at once, and nothing when the counts agree', () => {
    expect(countsInfo({ matrixId: 'm', poolSize: 64, inMatrix: 61, extracted: 0, notLinked: 2 }).explanation)
      .toBe('2 sources have no identifier (such as a DOI) to link them to a record, so they cannot be extracted. 1 source is the same work as another source and is read once.')
    expect(countsInfo({ matrixId: 'm', poolSize: 61, inMatrix: 61, extracted: 0, notLinked: 0 }).explanation).toBeNull()
  })
  it('works before a matrix exists', () => {
    expect(countsInfo({ matrixId: null, poolSize: 62, inMatrix: 0, extracted: 0, notLinked: 1 }).summary).toBe('62 in the review · 61 can be extracted · 0 extracted')
  })
})

const row = (id: string, material: MatrixStudy['material']) => ({ id, material }) as MatrixStudy
describe('sourceQuality', () => {
  it('counts what the sources are made of, leaving out those taken out of the review', () => {
    const rows = [row('1', 'Abstract'), row('2', 'Abstract'), row('3', 'FullText'), row('4', 'Metadata'), row('5', 'Abstract')]
    expect(sourceQuality(rows)).toBe('3 abstract only · 1 full text · 1 details only')
    expect(sourceQuality(rows, new Set(['1', '4']))).toBe('2 abstract only · 1 full text')
    expect(sourceQuality([])).toBeNull()
  })
})

describe('relevanceGate', () => {
  it('names how many included papers were only partial matches, and is silent otherwise', () => {
    expect(relevanceGate(7)).toBe('7 included papers were only partial matches. Review them first?')
    expect(relevanceGate(1)).toBe('1 included paper was only a partial match. Review it first?')
    expect(relevanceGate(0)).toBeNull()
    expect(relevanceGate(undefined)).toBeNull()
  })
})

describe('rereadOffer', () => {
  const e = (ids: string[] | undefined, over = {}) => ({ rereadStudyIds: ids, creditsPerStudy: 3, maxStudiesPerRun: 500, studiesLeftToday: 300, ...over })

  it('is null when nothing predates a field', () => {
    expect(rereadOffer(e(undefined))).toBeNull()
    expect(rereadOffer(e([]))).toBeNull()
  })

  it('prices every source it will read and says what it keeps', () => {
    const o = rereadOffer(e(['a', 'b', 'c']))!
    expect(o.ids).toEqual(['a', 'b', 'c'])
    expect(o.credits).toBe(9)
    expect(o.label).toBe('Read 3 sources again · up to 9 credits')
    expect(o.line).toContain('keeps what you edited yourself')
    expect(rereadOffer(e(['a']))!.label).toBe('Read 1 source again · up to 3 credits')
  })

  it("stops at today's allowance and says the rest is a later batch", () => {
    const o = rereadOffer(e(['a', 'b', 'c'], { studiesLeftToday: 2 }))!
    expect(o.ids).toEqual(['a', 'b'])
    expect(o.later).toBe(1)
    expect(o.credits).toBe(6)
    expect(rereadOffer(e(['a'], { studiesLeftToday: 0 }))!.blocked).toBe(true)
  })
})

// G2/G3 (review 398a5e8f)

describe('chargeable', () => {
  const row = (id: string, material: MatrixStudy['material'], state: MatrixStudy['extractionState'] = 'NotExtracted') => ({ id, material, extractionState: state }) as MatrixStudy
  const rows = [row('a', 'Abstract'), row('b', 'Metadata'), row('c', 'FullText'), row('d', 'Abstract', 'Extracted'), row('e', 'Abstract')]
  it('counts the rows a run will send, with details-only rows free and extracted or hidden rows left out', () => {
    expect(chargeable(rows, null, 10, new Set(['e']))).toEqual({ charged: 2, free: 1 })
    expect(chargeable(rows, ['b', 'e'], 10, new Set())).toEqual({ charged: 1, free: 1 })
    expect(chargeable(rows, null, 2, new Set())).toEqual({ charged: 1, free: 1 })   // the run takes only its batch
    expect(chargeable(null, null, 2, new Set())).toBeNull()
  })
  it('re-prices the plan label from the chargeable rows', () => {
    const p = withChargeable({ label: 'Extract 3 sources · up to 9 credits', credits: 9 } as never, 2, 3)
    expect(p.label).toBe('Extract 3 sources · up to 6 credits')
    expect(p.credits).toBe(6)
  })
})

describe('chargedLine', () => {
  it('says what the finished run charged, and nothing while it runs or when the server did not say', () => {
    expect(chargedLine({ status: 'Completed', creditsCharged: 9 }, false)).toBe(' 9 credits charged.')
    expect(chargedLine({ status: 'Completed', creditsCharged: 0 }, false)).toBe(' Nothing was charged.')
    expect(chargedLine({ status: 'Running', creditsCharged: 3 }, true)).toBe('')
    expect(chargedLine({ status: 'Completed' }, false)).toBe('')
  })
})

describe('keepMatrix', () => {
  const m = (name: string, columns: unknown[] = [{ id: 'c1' }]) => ({ id: 'm1', name, columns }) as unknown as Matrix
  it('keeps the same object when nothing changed, and the same columns when only other fields changed', () => {
    const a = m('A')
    expect(keepMatrix(a, m('A'))).toBe(a)
    const b = keepMatrix(a, m('B'))
    expect(b.name).toBe('B')
    expect(b.columns).toBe(a.columns)
    const c = m('A', [{ id: 'c2' }])
    expect(keepMatrix(a, c)).toBe(c)
  })
})
