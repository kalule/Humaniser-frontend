import { describe, expect, it } from 'vitest'
import { buildCitationIndex, dedupeByDoi, mergeSourceRows } from './deepResearchView'
import {
  academicFailureDetails, againstItems, dedupeNotices, headerStatus, keyFindingGroups, metaLine, noticeLine, resultsToc, statusBannerLine, unresearchedNote,
} from './deepResearchResultsView'
import { BOTTOM_LINE, referenceReport, referenceRows, referenceSession } from '../test/deepResearchReferenceFixture'

const groups = dedupeByDoi(mergeSourceRows(referenceRows))
const numbers = buildCitationIndex(groups, referenceReport, []).numbers

describe('one status label', () => {
  it('maps the session to one of the agreed labels', () => {
    expect(headerStatus('Completed', 0).label).toBe('Complete')
    expect(headerStatus('Completed', 2).label).toBe('Partly answered')
    expect(headerStatus('Stopped', 2).label).toBe('Stopped early: budget reached')
    expect(headerStatus('Failed', 0).label).toBe('Failed')
    expect(headerStatus('Cancelled', 0).label).toBe('Cancelled')
  })
  it('adds a one-line banner for a run that stopped, failed or was cancelled, and none for a completed one', () => {
    expect(statusBannerLine({ status: 'Completed', statusReason: null, completionNote: null })).toBeNull()
    expect(statusBannerLine({ status: 'Stopped', statusReason: 'Stopped: source limit reached', completionNote: null })?.text).toContain('source limit')
    expect(statusBannerLine({ status: 'Failed', statusReason: null, completionNote: 'It broke.' })).toEqual({ text: 'It broke.', tone: 'danger' })
    expect(statusBannerLine({ status: 'Cancelled', statusReason: null, completionNote: null })?.text).toContain('stopped')
  })
})

describe('"Keep in mind" notices', () => {
  const p = 'A finding was discarded because it was not backed by accepted evidence (no evidence provenance).'
  it('shows three identical notices as one line with the count', () => {
    const n = dedupeNotices([p, p, p])
    expect(n).toHaveLength(1)
    expect(noticeLine(n[0])).toBe('3 findings were discarded because they lacked evidence provenance.')
  })
  it('keeps a single notice as it was written, and counts any other repeat without rewording it', () => {
    expect(noticeLine(dedupeNotices([p])[0])).toBe(p)
    expect(noticeLine(dedupeNotices(['Region mismatch.', 'region mismatch', 'Region mismatch.'])[0])).toBe('Region mismatch (3 times).')
  })
  it('keeps different notices apart, in the order they came, and skips blanks', () => {
    expect(dedupeNotices(['B.', ' ', 'A.', 'B.']).map(n => n.text)).toEqual(['B.', 'A.'])
  })
})

describe('key findings', () => {
  it('shows a finding once: one that repeats the bottom line is left out', () => {
    const out = keyFindingGroups(referenceReport, null, groups, numbers, BOTTOM_LINE)
    const texts = out.flatMap(g => g.items.map(i => i.text))
    expect(texts).not.toContain(BOTTOM_LINE)
    expect(texts).toContain('Microfinance is the provision of small loans to people without access to banks.')
  })
  it('never shows a finding without a citation chip', () => {
    const uncited = { ...referenceReport, sections: [{ questionId: 'q1', heading: 'H', sufficiency: 'Sufficient', claims: [{ text: 'No source.', sourceIds: [] }, { text: 'Ghost source.', sourceIds: ['ghost'] }] }] }
    expect(keyFindingGroups(uncited, null, groups, numbers, null)).toEqual([])
  })
  it('groups by question, with the question as the heading', () => {
    const out = keyFindingGroups(referenceReport, null, groups, numbers, BOTTOM_LINE)
    expect(out.map(g => g.heading)).toEqual(['What is microfinance?', 'Does microfinance change women’s income?'])
  })
})

describe('evidence that points the other way', () => {
  const items = againstItems(referenceReport, groups, numbers, keyFindingGroups(referenceReport, null, groups, numbers, BOTTOM_LINE))
  it('merges contradicting and no-effect sources into one list, each with its chip', () => {
    expect(items.map(i => i.kind)).toEqual(['Contradicts', 'Contradicts', 'No effect', 'No effect', 'No effect', 'No effect'])
    expect(items.every(i => i.chips.length > 0)).toBe(true)
  })
  it('never shows "Found no effect on: <question>"; with no statement of its own it shows the title and year', () => {
    expect(items.some(i => /Found no effect on/i.test(i.text ?? ''))).toBe(false)
    const n1 = items.find(i => i.chips[0].id === 'n1')!
    expect(n1.text).toBeNull()
    expect(n1).toMatchObject({ title: 'Paper n1', year: 2020 })
  })
  it('uses the source’s own quote for a no-effect item when it has one', () => {
    const withQuote = referenceRows.map(r => (r.id === 'n1' ? { ...r, quote: 'The loans did not change household income.' } : r))
    const g = dedupeByDoi(mergeSourceRows(withQuote))
    const out = againstItems(referenceReport, g, numbers, [])
    expect(out.find(i => i.chips[0].id === 'n1')!.text).toBe('The loans did not change household income.')
  })
  it('refers to a contradicting sentence by its chip when Key findings already quotes it', () => {
    const findings = [{ key: 'q', heading: 'H', items: [{ text: 'Reported findings that disagree: income fell after borrowing.', chips: [] }] }]
    const out = againstItems(referenceReport, groups, numbers, findings)
    expect(out.find(i => i.chips[0].id === 'x1')!.inFindings).toBe(true)
    expect(out.find(i => i.chips[0].id === 'x2')!.inFindings).toBe(false)
  })
})

describe('the rest', () => {
  it('unresearched questions say "Not researched yet" only when they were not reached', () => {
    expect(unresearchedNote({ verdict: 'NotResearched' })).toBe('Not researched yet')
    expect(unresearchedNote({ verdict: 'NoEvidence', verdictLabel: 'No relevant sources' })).toBe('No relevant sources')
  })
  it('lists only the sections that exist', () => {
    expect(resultsToc({ findings: false, against: false, byQuestion: true, gaps: false, method: true }).map(t => t.label)).toEqual(['Bottom line', 'Evidence by question', 'How this was researched'])
    expect(resultsToc({ findings: true, against: true, byQuestion: true, gaps: true, method: true }).map(t => t.label))
      .toEqual(['Bottom line', 'Key findings', 'Evidence against', 'Evidence by question', 'Gaps', 'How this was researched'])
  })
  it('splits a validator dump into lines for the technical block', () => {
    const dump = '[BackgroundAsEffect] The background cites an effect. [DuplicateSentence] A sentence repeats. (and 6 more)'
    expect(academicFailureDetails(dump)).toEqual(['[BackgroundAsEffect] The background cites an effect.', '[DuplicateSentence] A sentence repeats. (and 6 more)'])
    expect(academicFailureDetails(null)).toEqual([])
  })
  it('writes the meta line from what the session says, and counts the cited sources from the one selector', () => {
    expect(metaLine(referenceSession(), 12)).toBe('Deep · 28 Nov 2026 · 12 sources cited · 5 credits used')
    expect(metaLine({ depth: null, updatedAt: '', creditsUsed: 0 }, 1)).toBe('1 source cited · No credits used')
  })
})
