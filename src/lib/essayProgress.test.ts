import { describe, expect, it } from 'vitest'
import {
  essaySourceFacts, essayCoverageState, essayCtaLabel, essayPartStatus, essayPhase, essayStageDetail, essayStageLabel, essayTimeEstimate,
  joinNames, nextEssayPhase, parseEssayCoverage, parseEssayParts, parseEssaySearch, providerLabel, visibleSources,
} from './essayProgress'

describe('essayStageLabel', () => {
  it('numbers the research steps and uses the counts the backend reports', () => {
    expect(essayStageLabel('planning-question')).toBe('Step 1 of 5 · Breaking your question into parts…')
    expect(essayStageLabel('searching-sources:9')).toBe('Step 2 of 5 · Searching academic databases (9 searches)…')
    expect(essayStageLabel('assessing-evidence:62')).toBe('Step 3 of 5 · Checking 62 sources against each part of your question…')
    expect(essayStageLabel('searching-gaps:2')).toBe('Step 4 of 5 · Looking for more evidence on 2 parts still missing…')
    expect(essayStageLabel('building-outline')).toBe('Step 5 of 5 · Planning your sections…')
  })

  it('handles one item, a missing count and a stage outside the numbered steps', () => {
    expect(essayStageLabel('searching-sources:1')).toContain('(1 search)')
    expect(essayStageLabel('assessing-evidence')).toBe('Step 3 of 5 · Checking sources against each part of your question…')
    expect(essayStageLabel('searching-gaps:abc')).toBe('Step 4 of 5 · Looking for more evidence on the parts still missing…')
    expect(essayStageLabel('checking-thesis')).toBe('Checking your thesis against the evidence found…')
  })

  it('distinguishes review, actual repair and finalisation', () => {
    expect(essayStageLabel('checking-claims')).toBe('Checking claims and citations…')
    expect(essayStageLabel('reviewing-answer')).toBe('Checking your argument…')
    expect(essayStageLabel('repairing-draft-format')).toBe('Repairing draft format…')
    expect(essayStageLabel('expanding-draft')).toBe('Developing the draft to your word count…')
    expect(essayStageLabel('searching-more-sources:2')).toBe('Finding more sources for your word count (2 searches)…')
    expect(essayPhase('searching-more-sources:2')).toBe(1)
    expect(essayPhase('expanding-draft')).toBe(2)
    expect(essayStageLabel('repairing-passages')).toBe('Repairing affected passages…')
    expect(essayStageLabel('validating-repair')).toBe('Validating the repaired passages…')
    expect(essayStageLabel('finalising')).toBe('Finalising your essay…')
  })

  it('leaves every other stage to the caller', () => {
    expect(essayStageLabel('drafting')).toBeNull()
    expect(essayStageLabel(null)).toBeNull()
    expect(essayStageLabel('')).toBeNull()
  })
})

describe('essay phases', () => {
  // Regression 2026-11-20: "drafting" has no essay label and fell back to phase 0, so mid-run the modal showed
  // "Understanding your question" again and looked restarted.
  it('puts every stage after research in the writing phase', () => {
    expect(essayPhase('planning-question')).toBe(0)
    expect(essayPhase('assessing-evidence:12')).toBe(1)
    expect(essayPhase('drafting')).toBe(2)
    expect(essayPhase('repairing-draft-format')).toBe(2)
    expect(essayPhase('incomplete')).toBe(2)
    expect(essayPhase(null)).toBeNull()
  })

  it('never moves back', () => {
    expect(nextEssayPhase(2, 'planning-question')).toBe(2)
    expect(nextEssayPhase(1, 'drafting')).toBe(2)
    expect(nextEssayPhase(1, null)).toBe(1)
    expect(nextEssayPhase(0, 'searching-sources:3')).toBe(1)
  })
})

describe('essayStageDetail (the status line under the current phase)', () => {
  it('uses the counts the stage carries', () => {
    expect(essayStageDetail('searching-sources:9')).toBe('Running 9 searches across academic databases…')
    expect(essayStageDetail('searching-sources:1')).toBe('Running 1 search across academic databases…')
    expect(essayStageDetail('assessing-evidence:18')).toBe('Checking 18 sources against your question…')
    expect(essayStageDetail('searching-gaps:2')).toBe('Searching again for 2 parts that need more evidence…')
    expect(essayStageDetail('searching-gaps:1')).toBe('Searching again for the part that needs more evidence…')
  })

  it('says the same thing without a number when the count is missing or not a number', () => {
    expect(essayStageDetail('searching-sources')).toBe('Searching academic databases…')
    expect(essayStageDetail('assessing-evidence:abc')).toBe('Checking sources against your question…')
    expect(essayStageDetail('searching-gaps')).toBe('Searching again for the parts that need more evidence…')
    expect(essayStageDetail('searching-gaps:0')).toBe('Searching again for the parts that need more evidence…')
  })

  it('describes planning and outlining plainly', () => {
    expect(essayStageDetail('planning-question')).toBe('Breaking your question into the parts it asks you to answer…')
    expect(essayStageDetail('building-outline')).toBe('Planning your sections from the evidence found…')
  })

  it('keeps the existing wording for later stages and drops the step prefix', () => {
    expect(essayStageDetail('checking-claims')).toBe('Checking claims and citations…')
    expect(essayStageDetail('checking-thesis')).toBe('Checking your thesis against the evidence found…')
    expect(essayStageDetail('checking-claims')).not.toMatch(/^Step /)
  })

  it('returns null for an unknown or empty stage so the caller keeps its own label', () => {
    expect(essayStageDetail('drafting')).toBeNull()
    expect(essayStageDetail('something-new:4')).toBeNull()
    expect(essayStageDetail('')).toBeNull()
    expect(essayStageDetail(null)).toBeNull()
    expect(essayStageDetail(undefined)).toBeNull()
  })
})

describe('parts of the question and their coverage', () => {
  it('shows "supported" only for the backend state "supported"', () => {
    expect(essayCoverageState('supported')).toBe('supported')
    expect(essayCoverageState('partial')).toBe('partial')
    expect(essayCoverageState('unsupported')).toBe('unsupported')
    for (const other of ['conflicting', 'Supported', 'strong', '', null, undefined, 1, {}])
      expect(essayCoverageState(other)).toBe('unknown')
  })

  it('says what is happening to a part before its first assessment, following the stage', () => {
    expect(essayPartStatus('unknown', null, 'planning-question', 0)).toEqual({ text: 'Waiting', tone: 'waiting' })
    expect(essayPartStatus('unknown', null, null, 0)).toEqual({ text: 'Waiting', tone: 'waiting' })
    expect(essayPartStatus('unknown', null, 'searching-sources:6', 1)).toEqual({ text: 'Searching', tone: 'active' })
    expect(essayPartStatus('unknown', null, 'finding-landmark-studies', 1)).toEqual({ text: 'Searching', tone: 'active' })
    expect(essayPartStatus('unknown', null, 'assessing-evidence:24', 1)).toEqual({ text: 'Checking sources', tone: 'active' })
    expect(essayPartStatus('unknown', null, 'drafting', 2)).toEqual({ text: 'Not assessed', tone: 'waiting' })
  })

  it('gives the assessed state with its source count, and "searching again" only during the gap search', () => {
    expect(essayPartStatus('supported', 3, 'building-outline', 1)).toEqual({ text: 'Evidence found (3 sources)', tone: 'supported' })
    expect(essayPartStatus('supported', 1, null, 1).text).toBe('Evidence found (1 source)')
    expect(essayPartStatus('supported', null, null, 1).text).toBe('Evidence found') // older server: no count
    expect(essayPartStatus('supported', 0, null, 1).text).toBe('Evidence found')
    expect(essayPartStatus('partial', 2, 'building-outline', 1)).toEqual({ text: 'Some evidence found (2 sources)', tone: 'partial' })
    expect(essayPartStatus('partial', 2, 'searching-gaps:2', 1)).toEqual({ text: 'Some evidence (2 sources) · searching for more', tone: 'active' })
    expect(essayPartStatus('unsupported', 0, 'building-outline', 1)).toEqual({ text: 'Little evidence found so far', tone: 'unsupported' })
    expect(essayPartStatus('unsupported', 0, 'searching-gaps:1', 1)).toEqual({ text: 'Searching again for evidence', tone: 'active' })
    // A supported part stays supported whatever runs next.
    expect(essayPartStatus('supported', 4, 'searching-gaps:2', 1).tone).toBe('supported')
  })

  it('never words a part state as an alarm or as something to select', () => {
    const texts = (['supported', 'partial', 'unsupported', 'unknown'] as const).flatMap(state =>
      [null, 'planning-question', 'searching-sources:4', 'assessing-evidence:9', 'searching-gaps:2', 'drafting'].flatMap(stage =>
        [0, 1, 2].map(phase => essayPartStatus(state, 2, stage, phase).text)))
    for (const text of texts) expect(text).not.toMatch(/fail|error|missing|warning|not checked yet/i)
  })

  it('reads a parts list and drops malformed entries', () => {
    expect(parseEssayParts([{ id: 'C1', label: ' Causes of the rise ' }, { id: '', label: 'x' }, { id: 'C2' }, 'junk', null, { id: 'C3', label: 'Effects' }]))
      .toEqual([{ id: 'C1', label: 'Causes of the rise' }, { id: 'C3', label: 'Effects' }])
    expect(parseEssayParts('not a list')).toBeNull()
    expect(parseEssayParts(undefined)).toBeNull()
  })

  it('reads a coverage list and maps every state safely', () => {
    expect(parseEssayCoverage([{ id: 'C1', state: 'supported', sources: 3 }, { id: 'C2', state: 'conflicting', sources: -1 }, { id: 'C3', sources: 1.5 }, { state: 'supported' }]))
      .toEqual([{ id: 'C1', state: 'supported', sources: 3 }, { id: 'C2', state: 'unknown', sources: null }, { id: 'C3', state: 'unknown', sources: null }])
    expect(parseEssayCoverage({ C1: 'supported' })).toBeNull()
  })
})

describe('search summary and live activity', () => {
  it('reads the search frame and rejects a malformed one', () => {
    expect(parseEssaySearch({ found: 72, providers: ['OpenAlex', ' ', 4, 'SemanticScholar'] })).toEqual({ found: 72, providers: ['OpenAlex', 'SemanticScholar'] })
    expect(parseEssaySearch({ found: 5 })).toEqual({ found: 5, providers: [] })
    for (const bad of [null, 'x', { found: -1 }, { found: 2.5 }, { providers: ['OpenAlex'] }]) expect(parseEssaySearch(bad)).toBeNull()
  })

  it('names databases the way students read them', () => {
    expect(providerLabel('SemanticScholar')).toBe('Semantic Scholar')
    expect(providerLabel('openalex')).toBe('OpenAlex')
    expect(providerLabel('Crossref')).toBe('Crossref')
    expect(providerLabel('SomeNewIndex')).toBe('Some New Index')
    expect(joinNames(['A'])).toBe('A')
    expect(joinNames(['A', 'B'])).toBe('A and B')
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C')
  })

  it('lists what the search found and how many passed, only once each is known', () => {
    expect(essaySourceFacts(null, 0)).toEqual([])
    const search = { found: 72, providers: ['OpenAlex', 'SemanticScholar', 'Crossref'] }
    expect(essaySourceFacts(search, 0)).toEqual(['Found 72 sources in OpenAlex, Semantic Scholar and Crossref'])
    expect(essaySourceFacts(search, 18)).toEqual(['Found 72 sources in OpenAlex, Semantic Scholar and Crossref', '18 sources passed checking'])
    expect(essaySourceFacts({ found: 1, providers: [] }, 0)).toEqual(['Found 1 source'])
    expect(essaySourceFacts(null, 1)).toEqual(['1 source passed checking']) // older server: no search frame
  })
})

describe('essayCtaLabel', () => {
  it('names the stage actually running, never "Writing" before the draft stage', () => {
    expect(essayCtaLabel(null, false)).toBe('Starting…')
    expect(essayCtaLabel('planning-question', false)).toBe('Understanding your question…')
    expect(essayCtaLabel('searching-sources:6', false)).toBe('Searching for sources…')
    expect(essayCtaLabel('assessing-evidence:24', false)).toBe('Checking sources…')
    expect(essayCtaLabel('searching-gaps:2', false)).toBe('Searching for more evidence…')
    expect(essayCtaLabel('building-outline', false)).toBe('Planning your sections…')
    expect(essayCtaLabel('drafting', false)).toBe('Writing your essay…')
    expect(essayCtaLabel('checking-claims', false)).toBe('Checking citations…')
    expect(essayCtaLabel('drafting', true)).toBe('Checking citations…')
    for (const early of ['starting', 'planning-question', 'searching-sources', 'assessing-evidence', 'searching-gaps', 'building-outline'])
      expect(essayCtaLabel(early, false)).not.toMatch(/Writing/)
  })
})

describe('essayTimeEstimate', () => {
  it('gives a range from measured runs, never a percentage or a countdown', () => {
    expect(essayTimeEstimate(1000)).toBe('usually 3 to 4 minutes')
    expect(essayTimeEstimate(1500)).toBe('usually 3 to 4 minutes')
    expect(essayTimeEstimate(3000)).toBe('usually 4 minutes or more')
    for (const n of [300, 1000, 5000]) expect(essayTimeEstimate(n)).not.toMatch(/%|left|remaining/)
  })
})

describe('visibleSources', () => {
  it('shows everything up to the cap', () => {
    expect(visibleSources([1, 2, 3])).toEqual({ shown: [1, 2, 3], more: 0 })
    expect(visibleSources([1, 2, 3, 4, 5, 6])).toEqual({ shown: [1, 2, 3, 4, 5, 6], more: 0 })
  })

  it('shows the latest six and counts the rest', () => {
    expect(visibleSources([1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual({ shown: [4, 5, 6, 7, 8, 9], more: 3 })
  })
})
