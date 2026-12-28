import { afterEach, describe, expect, it } from 'vitest'
import type { AlignmentIssue, CitationFlag, ProjectSection, SectionStatus } from '../types/research'
import { buildOutline, guidedParamsFor, outlineProgress, sectionFlags, THESIS_UNLOCK_REASON, THESIS_PLACEHOLDER_TITLE } from './documentOutline'
import { readStoredView, resolveView, storeView } from './researchAgentView'

let order = 0
function section(code: string, status: SectionStatus = 'NotStarted', extra: Partial<ProjectSection> = {}): ProjectSection {
  return {
    code, displayCode: code, title: `Title ${code}`, order: order++, content: '', status, wordCount: 0,
    generatedAt: null, lastEditedAt: null, citationsPendingVerification: false, generationError: null,
    hasUnusedMethodologyAnchor: false, isUnderReferenced: false, citationTarget: 0, resolvedCitationCount: 0,
    citationShortfallRetryAttempted: false, citationTargetResolution: 'exempt', methodologyReviewAdvisory: null,
    requiresReReview: false, reReviewReason: null, isApplicableForMethodology: true, notApplicableReason: null,
    isMethodologyStale: false, methodologyStaleReason: null, lockedBy: null, ...extra,
  }
}

function flag(sectionCode: string, extra: Partial<CitationFlag> = {}): CitationFlag {
  return {
    id: `f-${sectionCode}`, sectionCode, doi: '', citationRawText: '(Braun & Clarke, 2006)', claimSentence: '',
    mismatchTypes: ['ClaimContentMismatch'], confidence: 0.8, status: 'Open', createdAt: '', ...extra,
  }
}

describe('buildOutline', () => {
  it('lays a compact proposal out under the compact headings, unnumbered, with Methodology as one heading', () => {
    const sections = [section('0.0'), section('1.0', 'Draft', { title: 'Introduction' }), section('1.2', 'Draft', { title: 'Background' }),
      section('2.0', 'Draft', { title: 'Literature Review' }), section('3.1'), section('3.2'), section('4.1'), section('4.2'),
      section('5.1'), section('5.5'), section('5.7a'), section('5.12'), section('6.1'), section('6.2'), section('6.3')]
    const outline = buildOutline(sections, 'Proposal', 'Compact')
    expect(outline.map(c => c.title)).toEqual(['Abstract', 'Introduction and Background', 'Literature Review',
      'Problem Statement and Rationale', 'Research Questions and Objectives', 'Methodology', 'Limitations',
      'Work Plan and Timeline', 'Budget and Resources', 'Dissemination', THESIS_PLACEHOLDER_TITLE])
    expect(outline.filter(c => !c.lockedReason).every(c => c.number === null && c.unnumbered)).toBe(true)
    expect(outline[1].sections.map(s => s.code)).toEqual(['1.0', '1.2'])
    expect(outline[1].leadCode).toBeUndefined()
    // A one-section heading with the section's own title does not repeat it.
    expect(outline[2].leadCode).toBe('2.0')
    expect(outline[5].sections.map(s => s.code)).toEqual(['5.1', '5.5', '5.7a'])
  })

  it('is compact by default for a proposal, and a thesis keeps its chapters', () => {
    const sections = [section('1.0'), section('1.2'), section('5.1')]
    expect(buildOutline(sections, 'Proposal')[0].title).toBe('Introduction and Background')
    expect(buildOutline(sections, 'Proposal', null)[0].unnumbered).toBe(true)
    expect(buildOutline(sections, 'Thesis', 'Compact')[0].key).toBe('chapter-1')
    expect(buildOutline(sections, 'Proposal', 'Detailed')[0].key).toBe('chapter-1')
  })

  it('puts a section the compact table does not place in an appendix rather than dropping it', () => {
    const outline = buildOutline([section('1.0'), section('7.4')], 'Proposal', 'Compact')
    expect(outline.find(c => c.key === 'appendix')?.sections.map(s => s.code)).toEqual(['7.4'])
  })

  it('groups by reader-facing chapter in presentation order and titles chapters from their N.0 section', () => {
    const sections = [section('0.0'), section('1.0'), section('1.2'), section('3.1'), section('3.2'), section('2.0')]
    const outline = buildOutline(sections, 'Proposal', 'Detailed')
    expect(outline.map(c => c.key).slice(0, 4)).toEqual(['abstract', 'chapter-1', 'chapter-2', 'chapter-3'])
    expect(outline[1].title).toBe('Title 1.0')
    expect(outline[1].leadCode).toBe('1.0')
    expect(outline[3].title).toBe('Problem Statement and Justification')
    expect(outline[3].leadCode).toBeUndefined()
    expect(outline[3].sections.map(s => s.code)).toEqual(['3.1', '3.2'])
  })

  it('names chapters without an N.0 section, and keeps an N.0 title such as thesis Results', () => {
    const outline = buildOutline([section('4.1'), section('5.1'), section('6.0', 'NotStarted', { title: 'Results' }), section('9.1')], 'Thesis')
    expect(outline.filter(c => c.number !== null).map(c => [c.title, c.leadCode])).toEqual([
      ['Research Questions and Objectives', undefined], ['Methodology', undefined], ['Results', '6.0'], ['Chapter 9', undefined],
    ])
  })

  it('shows Results, Discussion and Conclusion as one locked row for a proposal', () => {
    const locked = buildOutline([section('1.0')], 'Proposal', 'Detailed').filter(c => c.lockedReason)
    expect(locked.map(c => c.title)).toEqual([THESIS_PLACEHOLDER_TITLE])
    expect(locked.every(c => c.sections.length === 0 && c.lockedReason === THESIS_UNLOCK_REASON)).toBe(true)
  })

  it('uses the real thesis sections, and puts relocated proposal sections in an appendix', () => {
    const outline = buildOutline([section('5.12'), section('6.0'), section('6.1', 'Draft', { displayCode: 'A.1' })], 'Thesis')
    expect(outline.some(c => c.lockedReason)).toBe(false)
    expect(outline.find(c => c.number === 6)?.sections.map(s => s.code)).toEqual(['6.0'])
    expect(outline.at(-1)).toMatchObject({ key: 'appendix', sections: [expect.objectContaining({ code: '6.1' })] })
  })
})

describe('outlineProgress', () => {
  it('counts applicable sections only', () => {
    expect(outlineProgress([section('1.0', 'Approved', { content: 'Approved text.' }), section('1.2', 'Draft'),
      section('4.4', 'NotStarted', { isApplicableForMethodology: false })])).toEqual({ approved: 1, total: 2 })
  })

  it('does not count an approval with no text', () => {
    expect(outlineProgress([section('1.0', 'Approved', { content: '' }), section('1.2', 'Draft')])).toEqual({ approved: 0, total: 2 })
  })
})

describe('sectionFlags', () => {
  it('does not show an error left from before approval on an approved section', () => {
    const s = section('3.2', 'Approved', { content: 'Text.', generationError: 'Held for review: claim support has not been verified for the current draft' })
    expect(sectionFlags(s, [], []).map(f => f.kind)).not.toContain('interrupted')
  })

  it('collects open citation flags, alignment issues, re-review notices and interrupted runs', () => {
    const s = section('5.2', 'Draft', { generationError: 'Generation timed out — please try again.', requiresReReview: true, reReviewReason: 'Research State moved back.' })
    const issues: AlignmentIssue[] = [{ sectionCode: '5.2', issue: 'Abstract says 12 participants.', suggestion: '', source: 'LlmJudged' },
      { sectionCode: '5.3', issue: 'Other section.', suggestion: '', source: 'LlmJudged' }]
    const flags = sectionFlags(s, [flag('5.2'), flag('5.2', { id: 'closed', status: 'Dismissed' })], issues)
    expect(flags.map(f => f.kind)).toEqual(['interrupted', 'alignment', 'alignment', 'citation'])
    expect(flags[3].message).toBe('(Braun & Clarke, 2006): the source may not support the claim.')
  })

  it('words every server flag type, and merges one-flag-per-source duplicates of a grouped citation', () => {
    const raw = '(Klishi, 2024; Mabunda, Mukonza and Mudzanani, 2023; Musabayana, 2024)'
    const flags = sectionFlags(section('5.4', 'Draft'), [
      flag('5.4', { id: 'a', citationRawText: raw, mismatchTypes: ['OverusedAcrossDocument'], sourceAuthors: 'Mabunda, T., Mukonza, R.', sourceYear: 2023 }),
      flag('5.4', { id: 'b', citationRawText: raw, mismatchTypes: ['OverusedAcrossDocument'], sourceAuthors: 'Musabayana, G.', sourceYear: 2024 }),
      flag('5.4', { id: 'c', citationRawText: raw, mismatchTypes: ['WeaklySupported'], sourceAuthors: 'Klishi, A.', sourceYear: 2024 }),
      flag('5.4', { id: 'd', citationRawText: '(Zunckel, 2018)', mismatchTypes: ['Overstated'] }),
    ], [])
    expect(flags.map(f => f.message)).toEqual([
      `${raw}: the source is also cited in several other sections. Sources concerned: Mabunda (2023), Musabayana (2024).`,
      `${raw}: the source only weakly supports the claim. Sources concerned: Klishi (2024).`,
      '(Zunckel, 2018): the claim says more than the source shows.',
    ])
    expect(flags.some(f => f.message.includes('needs checking'))).toBe(false)
  })

  it('names each flagged claim, its source and why, under the one message', () => {
    const [grouped] = sectionFlags(section('2.0', 'Draft'), [
      flag('2.0', { id: 'a', claimSentence: 'Prices rose.', sourceAuthors: 'Braun, V.', sourceYear: 2006, sourceTitle: 'On prices', llmReasoning: 'The paper is about wages.', coverage: 'RelevantFullText' }),
      flag('2.0', { id: 'b', claimSentence: 'Demand fell.', coverage: 'Abstract' }),
      flag('2.0', { id: 'c', claimSentence: '  ' }),
    ], [])
    expect(grouped.claims).toEqual([
      { flagId: 'a', claim: 'Prices rose.', source: 'Braun (2006) · On prices', reason: 'The paper is about wages.', keepReason: null },
      { flagId: 'b', claim: 'Demand fell.', source: null, reason: 'The source may not support the claim.', keepReason: expect.stringMatching(/abstract only/) },
    ])
    expect(sectionFlags(section('2.0', 'Draft', { requiresReReview: true, reReviewReason: 'Changed' }), [], [])[0].claims).toBeUndefined()
  })

  it('shows a run hold as it is worded, not as an interrupted generation', () => {
    const held = 'Held for review: claim support has not been verified for the current draft'
    const flags = sectionFlags(section('3.2', 'Edited', { content: 'Text.', generationError: held }), [], [])
    expect(flags).toEqual([expect.objectContaining({ kind: 'interrupted', message: held })])
  })

  it('reports a stop by the student as stopped, not as a failure', () => {
    const flags = sectionFlags(section('3.2', 'Draft', { generationError: 'Stopped before the draft was finished. The partial text is kept for you to review.' }), [], [])
    expect(flags).toEqual([expect.objectContaining({ kind: 'stopped', message: 'Stopped before the draft was finished. The partial text is kept for you to review.' })])
  })

  it('does not report an old error while the section is being rewritten', () => {
    expect(sectionFlags(section('1.0', 'Generating', { generationError: 'old' }), [], [])).toEqual([])
  })
})

describe('guidedParamsFor', () => {
  it('opens proposal sections by step and thesis sections by code', () => {
    expect(guidedParamsFor('5.7a')).toEqual({ step: expect.any(String) })
    expect(guidedParamsFor('6.0')).toEqual({ section: '6.0' })
  })
})

describe('research agent view preference', () => {
  afterEach(() => localStorage.clear())

  it('defaults to guided, remembers per user, and lets ?view= win', () => {
    expect(readStoredView('u1')).toBe('guided')
    storeView('u1', 'document')
    expect(readStoredView('u1')).toBe('document')
    expect(readStoredView('u2')).toBe('guided')
    expect(resolveView('guided', 'u1')).toBe('guided')
    expect(resolveView('nonsense', 'u1')).toBe('document')
  })
})
