import { describe, expect, it } from 'vitest'
import type { ManuscriptSection, ManuscriptStatus } from '../types/systematicReview'
import { SECTIONS, generateCostLine, kindLabel, progressLabel, regenerateAllWarning, sectionLabel, sectionsInOrder, stepCount, wordNote } from './writeSlrAids'

const status = (over: Partial<ManuscriptStatus> = {}): ManuscriptStatus => ({
  sections: 9, expectedSections: 9, generating: false, done: 0, total: 0, error: null, staleCount: 0, editedSections: 0, ...over,
})
const section = (over: Partial<ManuscriptSection> = {}): ManuscriptSection => ({
  key: 'Abstract', title: 'Abstract', content: 'x', wordCount: 250, sortOrder: 0, generatedAt: null, updatedAt: '', ...over,
})

describe('the sections', () => {
  it('lists all nine in document order, tables included', () => {
    expect(SECTIONS.map(s => s.key)).toEqual(['Abstract', 'Introduction', 'Methods', 'StudyCharacteristics', 'RiskOfBiasByDomain', 'Results', 'Discussion', 'Limitations', 'Conclusion'])
    expect(sectionLabel('RiskOfBiasByDomain')).toBe('Risk of bias in included studies')
    expect(sectionLabel('Unknown')).toBe('Unknown')
  })
  it('pairs each with the manuscript\'s section, or null when it is missing', () => {
    const found = sectionsInOrder([section({ key: 'Results' })])
    expect(found).toHaveLength(9)
    expect(found.find(f => f.def.key === 'Results')?.section?.key).toBe('Results')
    expect(found.find(f => f.def.key === 'Abstract')?.section).toBeNull()
  })
  it('says what a section is and how long it is against its target', () => {
    expect(kindLabel({ kind: 'Built' })).toBe('Built from your data')
    expect(kindLabel({ kind: 'Written' })).toBe('Written by the model')
    expect(wordNote({ wordCount: 1, targetWords: 300 })).toBe('1 word · aim for about 300')
    expect(wordNote({ wordCount: 120, targetWords: 0 })).toBe('120 words')
  })
})

describe('writing wording', () => {
  it('counts the section being written, never past the end', () => {
    expect(progressLabel(0, 6)).toBe('Writing section 1 of 6')
    expect(progressLabel(6, 6)).toBe('Writing section 6 of 6')
    expect(progressLabel(0, 0)).toBe('Starting')
  })
  it('states the cost and that it is all or nothing', () => {
    expect(generateCostLine()).toBe('Writing the whole manuscript costs 10 credits. Every section is saved together, or none is.')
  })
  it('names how many edited sections writing again will replace', () => {
    expect(regenerateAllWarning(0)).toBe('This writes every section again and numbers the citations afresh. It costs 10 credits.')
    expect(regenerateAllWarning(2)).toContain('2 sections you edited will be replaced. Each keeps its earlier text, so you can go back.')
    expect(regenerateAllWarning(1)).toContain('1 section you edited will be replaced')
  })
})

describe('the stepper text', () => {
  it('follows the manuscript from nothing to a draft that matches the review', () => {
    expect(stepCount(status({ sections: 0 }))).toBe('Draft pending')
    expect(stepCount(status({ generating: true, sections: 0 }))).toBe('Writing…')
    expect(stepCount(status({ sections: 7 }))).toBe('7 of 9 sections')
    expect(stepCount(status())).toBe('Draft ready')
    expect(stepCount(status({ staleCount: 1 }))).toBe('Draft ready · 1 change to review')
    expect(stepCount(status({ staleCount: 3 }))).toBe('Draft ready · 3 changes to review')
  })
})
