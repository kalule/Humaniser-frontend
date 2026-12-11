import { describe, expect, it } from 'vitest'
import type { GradingRating, GradingRecord, GradingSummary } from '../types/systematicReview'
import {
  checkingProgress, costLine, gradeStyle, keepEditsSentence, methodsSentence, progressLabel, ratingState, resultSentence, sourceLabel,
  stepCount, summaryOfFindings,
} from './gradingAids'

const rating = (over: Partial<GradingRating> = {}): GradingRating => ({
  id: 'r1', kind: 'Domain', key: 'RiskOfBias', label: 'Risk of bias', index: 0, rating: 'NotSerious', aiRating: null, aiRationale: 'Fine.',
  source: 'Model', isManualOverride: false, checkedAt: null, ...over,
})
const record = (over: Partial<GradingRecord> = {}): GradingRecord => ({
  outcomeVariableId: 'o1', outcomeName: 'Exacerbations', studyCount: 4, overall: 'Moderate', starting: 'High',
  certaintyReason: 'Started High (randomised evidence). −1 Imprecision (serious). Result: Moderate.', stale: false, noEvidence: false, ratings: [], upgradeRatings: [], ...over,
})
const summary = (over: Partial<GradingSummary> = {}): GradingSummary => ({
  tool: 'RobTwo', observational: false, totalOutcomes: 3, pending: 0, veryLow: 0, low: 1, moderate: 2, high: 0, noEvidence: 0, stale: 0, readyToRun: 0,
  calculated: 0, byModel: 0, setByYou: 0, checked: 0, ratingsTotal: 0, aiModel: null, ...over,
})

describe('how a grade is drawn', () => {
  it('gives every level a word and a symbol', () => {
    for (const v of ['NotSerious', 'Serious', 'VerySerious', 'Unclear', 'Present', 'Absent', 'High', 'Moderate', 'Low', 'VeryLow']) {
      expect(gradeStyle(v).label).toBeTruthy()
      expect(gradeStyle(v).symbol).toBeTruthy()
    }
    expect(gradeStyle('VeryLow').label).toBe('Very low')
    expect(gradeStyle('Pending').label).toBe('Not graded')
    expect(gradeStyle('whatever').label).toBe('Not graded')
  })
})

describe('where a rating came from', () => {
  it('says it in words', () => {
    expect(sourceLabel(rating({ source: 'Calculated' }))).toBe('Calculated from the study data')
    expect(sourceLabel(rating())).toBe('Rated by the model')
    expect(sourceLabel(rating({ source: 'You' }))).toBe('Set by you')
    expect(sourceLabel(rating({ source: 'None' }))).toBe('Not rated yet')
  })
  it('puts the reviewer\'s own rating above everything else', () => {
    expect(ratingState(rating({ rating: 'Pending' }))).toBe('pending')
    expect(ratingState(rating({ isManualOverride: true }))).toBe('edited')
    expect(ratingState(rating())).toBe('ok')
  })
})

describe('run wording', () => {
  it('says what a run will grade and cost, or that nothing is left', () => {
    expect(costLine(3)).toBe('3 outcomes to grade. 8 credits per run.')
    expect(costLine(1)).toMatch(/^1 outcome to grade/)
    expect(costLine(0)).toBe('Every outcome with evidence has been graded.')
    expect(progressLabel(0, 4)).toBe('Grading outcome 1 of 4')
    expect(progressLabel(4, 4)).toBe('Grading outcome 4 of 4')
    expect(progressLabel(0, 0)).toBe('Starting')
  })
  it('reports a run honestly', () => {
    const base = { attempted: 5, graded: 5, failed: [], noEvidence: 0, cancelled: false, ranAt: null }
    expect(resultSentence(base)).toBe('Graded 5 outcomes of 5.')
    expect(resultSentence({ ...base, graded: 3, failed: [{ outcomeId: 'a', name: 'A', reason: 'x' }], noEvidence: 1, cancelled: true }))
      .toBe('Graded 3 outcomes of 5. 1 could not be graded. 1 outcome had no reported value. You stopped it early.')
    expect(resultSentence({ ...base, attempted: 0, graded: 0, noEvidence: 2 })).toBe('Nothing to grade: 2 outcomes had no reported value.')
    expect(resultSentence({ ...base, attempted: 0, graded: 0 })).toMatch(/every outcome with evidence has been graded/)
  })
  it('asks whether to keep the ratings the reviewer set', () => {
    expect(keepEditsSentence(1)).toMatch(/You set 1 rating for this outcome\. Keep it/)
    expect(keepEditsSentence(3)).toMatch(/3 ratings for this outcome\. Keep them/)
  })
})

describe('summary lines', () => {
  it('shows checking progress only once there are ratings', () => {
    expect(checkingProgress(summary())).toBeNull()
    expect(checkingProgress(summary({ ratingsTotal: 20, checked: 5 }))).toBe('5 of 20 ratings checked by you')
  })
  it('says how many outcomes and how many need updating on the stepper', () => {
    expect(stepCount(summary())).toBe('3 outcomes')
    expect(stepCount(summary({ stale: 2 }))).toBe('3 outcomes · 2 to update')
  })
  it('writes a Summary of findings without the outcomes nobody reported', () => {
    expect(summaryOfFindings([record({ noEvidence: true })])).toBe('')
    expect(summaryOfFindings([record(), record({ outcomeName: 'Mortality', overall: 'VeryLow', studyCount: 2, certaintyReason: 'Started Low. Result: Very low.' }), record({ outcomeName: 'Empty', noEvidence: true })]))
      .toBe('Outcome | Studies | Certainty | Why\nExacerbations | 4 | Moderate | Started High (randomised evidence). −1 Imprecision (serious). Result: Moderate.\nMortality | 2 | Very low | Started Low. Result: Very low.')
  })
  it('writes a methods sentence from what happened, for either kind of evidence', () => {
    expect(methodsSentence(summary())).toBeNull()
    expect(methodsSentence(summary({ ratingsTotal: 15, calculated: 4, byModel: 9, setByYou: 2, checked: 6, aiModel: 'gpt-x', noEvidence: 1 })))
      .toBe('The certainty of the evidence for 2 outcomes was rated with the GRADE approach, starting High for randomised evidence and considering risk of bias, inconsistency, indirectness, imprecision and publication bias. '
        + 'Of 15 ratings, 4 calculated from the studies\' risk of bias or the meta-analysis, 9 rated by an AI model (gpt-x), 2 set by the reviewer. The reviewer confirmed or set 6 of them.')
    expect(methodsSentence(summary({ observational: true, ratingsTotal: 8, byModel: 8 }))).toMatch(/starting Low for non-randomised evidence, with upgrades considered/)
  })
})
