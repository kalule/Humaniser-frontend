import { describe, expect, it } from 'vitest'
import { excludedByReason, screeningFlow, screeningFlowCsv } from './literatureReviewFlow'
import { coverageNote } from './literatureReviewCoverage'
import { screenFooter } from './literatureReviewScreenFlow'
import type { ProviderOutcome } from './literatureReview'

// The review this was written for: 397 papers, 61 + 310 + 4 + 22.
const counts = { NotScreened: 0, Included: 61, AwaitingFullText: 0, PotentiallyRelevant: 18, NotRelevant: 310, Excluded: 4, UnableToAssess: 4, Suggested: 0 }

describe('screeningFlow', () => {
  it('reads identified → duplicates removed → screened → excluded → included, and the rest is awaiting a decision', () => {
    const f = screeningFlow({ found: 420, unique: 397 }, counts)
    expect(f).toMatchObject({ identified: 420, duplicates: 23, screened: 397, excluded: 314, included: 61, awaiting: 22, reconciles: true, mismatch: null })
    expect(f.excluded + f.included + f.awaiting).toBe(f.screened)   // always adds up
  })
  it('counts an included paper that is waiting for full text as included, and an AI suggestion as not yet decided', () => {
    const f = screeningFlow({ found: 10, unique: 10 }, { ...counts, Included: 0, AwaitingFullText: 3, NotRelevant: 0, Excluded: 0, PotentiallyRelevant: 0, UnableToAssess: 0, Suggested: 7 })
    expect(f).toMatchObject({ screened: 10, included: 3, awaiting: 7 })
  })
  it('follows every decision: moving a paper from needs-decision to included changes both, and screened stays', () => {
    const before = screeningFlow({ found: 397, unique: 397 }, counts)
    const after = screeningFlow({ found: 397, unique: 397 }, { ...counts, PotentiallyRelevant: 17, Included: 62 })
    expect([before.screened, after.screened]).toEqual([397, 397])
    expect([before.included, after.included, before.awaiting, after.awaiting]).toEqual([61, 62, 22, 21])
  })
  it('never reports negative duplicates', () => {
    expect(screeningFlow({ found: 5, unique: 9 }, { Included: 5 }).duplicates).toBe(0)
  })
  it('says so, with the arithmetic, when identified minus duplicates is not what is in screening', () => {
    const f = screeningFlow({ found: 400, unique: 390 }, counts)
    expect(f.reconciles).toBe(false)
    expect(f.mismatch).toBe('400 identified − 10 duplicates = 390, but 397 papers are in screening (for example papers added by hand, or a search run again since).')
  })
  it('is all zeros for a review with no search and nothing screened', () => {
    expect(screeningFlow({ found: 0, unique: 0 }, {})).toMatchObject({ identified: 0, screened: 0, awaiting: 0, reconciles: true })
  })
})

describe('excludedByReason', () => {
  it('uses the reason labels, names the AI\'s own exclusions, and puts the most common first', () => {
    expect(excludedByReason({ AI: 310, TOPIC: 3, DATE: 1, ZZZ: 0, WEIRD: 2 }, { TOPIC: 'Not about the topic', DATE: 'Outside your date range' })).toEqual([
      { label: 'Judged not relevant by AI screening', count: 310 },
      { label: 'Not about the topic', count: 3 },
      { label: 'WEIRD', count: 2 },
      { label: 'Outside your date range', count: 1 },
    ])
  })
})

describe('screeningFlowCsv', () => {
  const flow = screeningFlow({ found: 420, unique: 397 }, counts)
  const csv = screeningFlowCsv(flow, [{ label: 'Judged not relevant by AI screening', count: 310 }, { label: 'Not about the topic', count: 4 }], new Date('2026-11-29T10:00:00Z'))
  it('lists every stage with its count, the reasons under excluded, and when it was made', () => {
    const lines = csv.replace('﻿', '').trim().split('\r\n')
    expect(lines[0]).toBe('"Stage","Count","Note"')
    expect(lines).toContain('"Records identified through database searching","420",""')
    expect(lines).toContain('"Duplicate records removed","23",""')
    expect(lines).toContain('"Records screened (title and abstract)","397",""')
    expect(lines).toContain('"Records excluded","314",""')
    expect(lines).toContain('"  Excluded: Judged not relevant by AI screening","310",""')
    expect(lines).toContain('"Records included","61","Includes papers awaiting full text"')
    expect(lines.some(l => l.startsWith('"Counts as at","2026-11-29T10:00:00.000Z"'))).toBe(true)
  })
  it('starts with a byte order mark, and a mismatch is written into the note', () => {
    expect(csv.charCodeAt(0)).toBe(0xFEFF)
    expect(screeningFlowCsv(screeningFlow({ found: 400, unique: 390 }, counts), [], new Date(0))).toContain('400 identified − 10 duplicates')
  })
  it('quotes every field, so a reason with a quote or comma stays one cell, and one that looks like a formula never starts a cell', () => {
    const out = screeningFlowCsv(flow, [{ label: '=HYPERLINK("x"), 1', count: 1 }], new Date(0))
    expect(out).toContain('"  Excluded: =HYPERLINK(""x""), 1","1",""')   // the label comes first, so the cell never begins with =
  })
})

const provider = (id: string, name: string, state: ProviderOutcome['state'], count = 0, message = ''): ProviderOutcome => ({ id, name, state, count, message })
const base = { providers: [provider('consensus', 'Consensus', 'Results', 148), provider('openalex', 'OpenAlex', 'Results', 200)], run: null, coverageStatus: 'High', dimensionsCoveredPct: 90, uncoveredDimensions: [] as string[] }

describe('coverageNote', () => {
  it('says nothing when nothing limited the search, and needs no tick', () => {
    expect(coverageNote(base)).toEqual({ reasons: [], text: null, needsAck: false, ackLabel: 'I understand the review may miss relevant studies: .' })
  })
  it('names a database that did not respond, and one that answered only some searches', () => {
    const n = coverageNote({ ...base, providers: [provider('consensus', 'Consensus', 'ProviderUnavailable', 0), provider('semanticscholar', 'Semantic Scholar', 'ProviderUnavailable', 64), provider('openalex', 'OpenAlex', 'Results', 200)] })
    expect(n.reasons).toEqual(['Consensus did not respond', 'Semantic Scholar answered only some searches'])
    expect(n.text).toBe('Consensus did not respond; Semantic Scholar answered only some searches. The review may miss relevant studies.')
    expect(n.needsAck).toBe(false)   // a note, not a tick: the server does not ask for one
  })
  it('names the result cap and the databases that reached it, like the brief\'s example', () => {
    const n = coverageNote({ ...base, providers: [provider('consensus', 'Consensus', 'ProviderUnavailable', 0), provider('openalex', 'OpenAlex', 'Results', 200)], run: { databases: { openalex: { limit: 148, calls: 5, callsAtLimit: 3 }, consensus: { limit: 148, calls: 0, callsAtLimit: 0 } } } })
    expect(n.text).toBe('Consensus did not respond; results were capped at 148 records per search for OpenAlex. The review may miss relevant studies.')
  })
  it('does not call a database capped when none of its searches reached the limit', () => {
    expect(coverageNote({ ...base, run: { databases: { openalex: { limit: 148, calls: 5, callsAtLimit: 0 } } } }).text).toBeNull()
  })
  it('lists different limits when they differ', () => {
    const n = coverageNote({ ...base, run: { databases: { consensus: { limit: 50, calls: 2, callsAtLimit: 2 }, openalex: { limit: 148, calls: 2, callsAtLimit: 1 } } } })
    expect(n.reasons).toEqual(['results were capped per search (Consensus at 50, OpenAlex at 148)'])
  })
  it('names a database the run never reached because the candidate limit came first, but not one that is simply unavailable', () => {
    const n = coverageNote({ ...base, providers: [provider('arxiv', 'arXiv', 'NotSearched', 0, 'arXiv was not searched in this run (the candidate limit was reached first). Search again to include it.'), provider('scopus', 'Scopus', 'NotSearched', 0, 'Needs an API key')] })
    expect(n.reasons).toEqual(['arXiv was not searched (the candidate limit was reached first)'])
  })
  it('needs a tick only when the server\'s rating is Low, with the missing dimensions in the words', () => {
    const n = coverageNote({ ...base, coverageStatus: 'Low', dimensionsCoveredPct: 25, uncoveredDimensions: ['Setting', 'Outcome', 'Population', 'Design'] })
    expect(n.needsAck).toBe(true)
    expect(n.reasons).toEqual(["only 25% of the topic's dimensions have papers (none yet for Setting, Outcome and Population and 1 more)"])
    expect(n.ackLabel).toBe("I understand the review may miss relevant studies: only 25% of the topic's dimensions have papers (none yet for Setting, Outcome and Population and 1 more).")
  })
  it('combines the reasons in one acknowledgement', () => {
    const n = coverageNote({ ...base, providers: [provider('consensus', 'Consensus', 'ProviderUnavailable', 0)], coverageStatus: 'Low', dimensionsCoveredPct: 30, uncoveredDimensions: [] })
    expect(n.ackLabel).toBe("I understand the review may miss relevant studies: Consensus did not respond; only 30% of the topic's dimensions have papers.")
  })
})

describe('Screen footer with a required acknowledgement', () => {
  const o = { canApprove: true, pendingInclusions: 5, sourceCount: 0, busy: false }
  it('is blocked until the acknowledgement is ticked, and says why', () => {
    expect(screenFooter({ ...o, needsAck: true, acked: false }).reason).toBe('Tick the box above before adding papers.')
    expect(screenFooter({ ...o, needsAck: true, acked: true }).reason).toBeNull()
  })
  it('is not asked for when nothing needs it, and does not block a plain continue', () => {
    expect(screenFooter(o).reason).toBeNull()
    expect(screenFooter({ ...o, pendingInclusions: 0, sourceCount: 5, needsAck: true, acked: false })).toMatchObject({ action: 'continue', reason: null })
  })
})
