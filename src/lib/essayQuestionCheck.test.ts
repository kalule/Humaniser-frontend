import { describe, expect, it } from 'vitest'
import { applySuggestion, bandTone, flagLabels, shouldShowResult } from './essayQuestionCheck'
import type { EssayQuestionCheckResult } from '../api/essayQuestionCheck'

const result = (over: Partial<EssayQuestionCheckResult>): EssayQuestionCheckResult => ({
  available: true, assessment: {} as EssayQuestionCheckResult['assessment'], overallPercent: 60, classification: 'Needs improvement',
  gate: 'Warn', canOverride: true, gateReasons: [], promptVersion: 'v', ...over,
})

describe('essay question check helpers', () => {
  it('replaces the question with a rewrite', () => {
    expect(applySuggestion('Social media and anxiety', 'New question', 'Rewrites')).toBe('New question')
  })

  it('keeps a set question and swaps the angle', () => {
    const once = applySuggestion('Discuss X.', 'Focus on A', 'InterpretationAngles')
    expect(once).toBe('Discuss X.\n\nAngle: Focus on A')
    expect(applySuggestion(once, 'Focus on B', 'InterpretationAngles')).toBe('Discuss X.\n\nAngle: Focus on B')
  })

  it('shows the panel only for a warning or a block', () => {
    expect(shouldShowResult(null)).toBe(false)
    expect(shouldShowResult(result({ available: false }))).toBe(false)
    expect(shouldShowResult(result({ gate: 'Proceed' }))).toBe(false)
    expect(shouldShowResult(result({ gate: 'Warn' }))).toBe(true)
    expect(shouldShowResult(result({ gate: 'Block', canOverride: false }))).toBe(true)
  })

  it('labels known flags and hides unknown codes', () => {
    expect(flagLabels(['NOT_AN_ESSAY_QUESTION', 'SOMETHING_NEW'])).toEqual(['This is a topic rather than a question'])
  })

  it('bands the score', () => {
    expect(bandTone(80)).toBe('good')
    expect(bandTone(60)).toBe('mid')
    expect(bandTone(40)).toBe('poor')
  })
})

describe('question hints for essay planning', () => {
  it('passes cleaned concepts and search terms, or nothing', async () => {
    const { questionHintsFrom } = await import('./essayQuestionCheck')
    const assessment = { centralConcepts: [' burnout ', 'burnout', ''], searchKeywords: [{ term: 'four-day week', type: 'core' }] } as never
    expect(questionHintsFrom(assessment)).toEqual({ concepts: ['burnout'], searchKeywords: ['four-day week'] })
    expect(questionHintsFrom({ centralConcepts: [], searchKeywords: [] } as never)).toBeUndefined()
    expect(questionHintsFrom(null)).toBeUndefined()
  })
})

describe('essay type second opinion', () => {
  it('reads a known type from the check and ignores unknown or missing ones', async () => {
    const { essayTypeSuggestionFrom } = await import('./essayQuestionCheck')
    const base = { suggestedEssayType: 'CriticalEvaluation', essayTypeReason: ' Judges a named intervention. ' } as unknown as EssayQuestionCheckResult['assessment']
    expect(essayTypeSuggestionFrom(base)).toEqual({ type: 'CriticalEvaluation', reason: 'Judges a named intervention.' })
    expect(essayTypeSuggestionFrom({ ...base!, suggestedEssayType: 'Persuasive' })).toBeUndefined()
    expect(essayTypeSuggestionFrom({ ...base!, suggestedEssayType: undefined })).toBeUndefined()
    expect(essayTypeSuggestionFrom(null)).toBeUndefined()
  })

  it('shows it only for the checked question, when it differs and the student has not chosen', async () => {
    const { isEssayTypeSuggestionShown } = await import('./essayQuestionCheck')
    const s = { type: 'CriticalEvaluation' as const, reason: '' }
    const q = 'Evaluate whether hospitals should adopt AI triage'
    expect(isEssayTypeSuggestionShown(s, q, q, 'Argumentative', false)).toBe(true)
    expect(isEssayTypeSuggestionShown(s, ` ${q} `, q, 'Argumentative', false)).toBe(true)
    expect(isEssayTypeSuggestionShown(s, q + ' in Kenya', q, 'Argumentative', false)).toBe(false) // edited question
    expect(isEssayTypeSuggestionShown(s, q, q, 'CriticalEvaluation', false)).toBe(false)           // already agrees
    expect(isEssayTypeSuggestionShown(s, q, q, 'Argumentative', true)).toBe(false)                 // student's pick is final
    expect(isEssayTypeSuggestionShown(undefined, q, q, 'Argumentative', false)).toBe(false)
    expect(isEssayTypeSuggestionShown(s, q, undefined, 'Argumentative', false)).toBe(false)
  })

  it('labels types the way the dropdown does', async () => {
    const { essayTypeLabel } = await import('./essayQuestionCheck')
    expect(essayTypeLabel('CompareAndContrast')).toBe('Compare And Contrast')
    expect(essayTypeLabel('Expository')).toBe('Analytical')
  })
})
