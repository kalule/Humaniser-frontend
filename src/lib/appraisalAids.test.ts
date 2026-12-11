import { describe, expect, it } from 'vitest'
import type { AppraisalRating, AppraisalRecord, AppraisalSummary } from '../types/systematicReview'
import {
  basisLabel, checkingProgress, clearWarning, costLine, keepEditsSentence, methodsSentence, progressLabel, ratingNote, ratingState,
  recordBasis, resultSentence, stepCount, truncationNote,
} from './appraisalAids'
import { APPRAISAL_TOOLS, levelOf } from './appraisalTools'

const rating = (over: Partial<AppraisalRating> = {}): AppraisalRating => ({
  id: 'r1', domain: 'RandomizationProcess', domainLabel: 'Randomisation process', domainIndex: 0, rating: 'Low', aiRating: null,
  aiRationale: 'Randomised.', supportingQuote: 'We randomised 120 adults.', quoteVerified: true, isManualOverride: false, checkedAt: null,
  readFromFullText: false, aiModel: 'model-x', promptVersion: 'rob-v2', ...over,
})
const record = (ratings: AppraisalRating[]): AppraisalRecord => ({
  paperId: 'p1', title: 'T', authors: 'A', publicationDate: '2020', journal: 'J', doi: '', source: 'PubMed', typeBadge: '', citations: 0,
  abstract: 'x', fullTextStatus: 'PdfUnavailable', useAbstractFallback: true, overall: 'Low', overallReason: 'Low: all 5 domains rated Low.', overallAdvice: null, ratings,
})
const summary = (over: Partial<AppraisalSummary> = {}): AppraisalSummary => ({
  tool: 'RobTwo', total: 10, pending: 2, assessed: 8, levels: { Pending: 2, Low: 4, SomeConcerns: 2, High: 2 }, needsPdf: 0, abstractOnly: 3, noUsableText: 0,
  readyToRun: 2, toCheck: 0, checked: 0, edited: 0, ratingsTotal: 0, fromFullText: 0, fromAbstract: 0, aiModel: null, ...over,
})

describe('ratingState', () => {
  it("puts the reviewer's own rating above everything the model said", () => {
    expect(ratingState(rating({ isManualOverride: true, quoteVerified: false }))).toBe('edited')
  })
  it('flags a rating whose quote is missing until the reviewer has checked it', () => {
    expect(ratingState(rating({ quoteVerified: false }))).toBe('check')
    expect(ratingState(rating({ quoteVerified: false, checkedAt: '2026-11-30T08:00:00Z' }))).toBe('ok')
    expect(ratingState(rating())).toBe('ok')
    expect(ratingState(rating({ rating: 'Pending' }))).toBe('pending')
    expect(ratingState(undefined)).toBe('pending')
  })
  it('says why in words', () => {
    expect(ratingNote('check', rating({ quoteVerified: false }))).toMatch(/Quote not found/)
    expect(ratingNote('check', rating({ quoteVerified: false, supportingQuote: null }))).toMatch(/No quote supports the most favourable rating/)
    expect(ratingNote('edited', rating())).toBe('Set by you')
    expect(ratingNote('ok', rating())).toBe('')
  })
})

describe('levels', () => {
  it('draws every level with a word and a symbol', () => {
    for (const tool of ['RobTwo', 'RobinsI'] as const)
      for (const l of APPRAISAL_TOOLS[tool].levels) { expect(l.label).toBeTruthy(); expect(l.symbol).toBeTruthy() }
    expect(levelOf('RobinsI', 'NoInformation').label).toBe('No information')
    expect(levelOf('RobTwo', 'SomeConcerns').label).toBe('Some concerns')
    expect(levelOf('RobTwo', 'Pending').label).toBe('Not assessed')
  })
  it('knows each tool by its domains and what it is for', () => {
    expect(APPRAISAL_TOOLS.RobTwo).toMatchObject({ domains: 5, fitsFor: 'randomised trials', unclear: 'SomeConcerns' })
    expect(APPRAISAL_TOOLS.RobinsI).toMatchObject({ domains: 7, unclear: 'NoInformation' })
  })
})

describe('what a study was assessed on', () => {
  it('names the text the ratings were made from, or nothing when they disagree', () => {
    expect(recordBasis(record([rating(), rating({ id: 'r2' })]))).toBe('abstract')
    expect(recordBasis(record([rating({ readFromFullText: true })]))).toBe('full-text')
    expect(recordBasis(record([rating({ readFromFullText: true }), rating({ id: 'r2', readFromFullText: false })]))).toBe('none')
    expect(recordBasis(record([rating({ isManualOverride: true })]))).toBe('none')
    expect(basisLabel('abstract')).toBe('From the abstract')
  })
})

describe('run wording', () => {
  it('says what a run will assess and cost, or that nothing is left', () => {
    expect(costLine(12)).toBe('12 studies to assess. 8 credits per run.')
    expect(costLine(0)).toMatch(/Every study that can be read has been assessed/)
    expect(progressLabel(0, 5)).toBe('Assessing study 1 of 5')
    expect(progressLabel(5, 5)).toBe('Assessing study 5 of 5')
    expect(progressLabel(0, 0)).toBe('Starting')
  })
  it('reports a run honestly', () => {
    const base = { attempted: 10, assessed: 10, failed: [], noText: 0, cancelled: false, ranAt: null, truncated: 0 }
    expect(resultSentence(base)).toBe('Assessed 10 studies of 10.')
    expect(resultSentence({ ...base, assessed: 7, failed: [{ paperId: 'a', title: 'A', reason: 'x' }], cancelled: true }))
      .toBe('Assessed 7 studies of 10. 1 could not be assessed. You stopped it early.')
    expect(resultSentence({ ...base, attempted: 0, assessed: 0 })).toMatch(/Nothing to assess/)
    expect(truncationNote(0)).toBeNull()
    expect(truncationNote(2)).toMatch(/2 studies are longer than the model reads/)
  })
})

describe('warnings before losing work', () => {
  it('lists what changing the tool deletes, grading included', () => {
    expect(clearWarning({ tool: 'RobTwo', ratings: 35, edited: 4, studies: 7, gradeAssessments: 3 }))
      .toBe("This deletes 35 ratings for 7 studies (4 you set yourself). Evidence Grading's 3 risk of bias ratings used them and will need to be done again. It can't be undone.")
    expect(clearWarning({ tool: 'RobTwo', ratings: 0, edited: 0, studies: 0, gradeAssessments: 0 })).toMatch(/nothing is lost/)
  })
  it('asks whether to keep the ratings the reviewer set', () => {
    expect(keepEditsSentence(1)).toMatch(/You set 1 rating for this study\. Keep it/)
    expect(keepEditsSentence(3)).toMatch(/3 ratings for this study\. Keep them/)
  })
})

describe('summary lines', () => {
  it('shows checking progress only once there are ratings', () => {
    expect(checkingProgress(summary())).toBeNull()
    expect(checkingProgress(summary({ ratingsTotal: 40, checked: 12, toCheck: 3 }))).toBe('12 of 40 ratings checked by you · 3 with no supporting quote in the text')
  })
  it('adds the ratings to check to the stepper text', () => {
    expect(stepCount(summary())).toBe('8 assessed')
    expect(stepCount(summary({ toCheck: 4 }))).toBe('8 assessed · 4 to check')
  })
  it('writes a methods sentence from what happened, for either tool', () => {
    expect(methodsSentence(summary(), 'RobTwo')).toBeNull()
    expect(methodsSentence(summary({ ratingsTotal: 50, checked: 30, edited: 5, fromFullText: 6, fromAbstract: 2, aiModel: 'gpt-x' }), 'RobTwo'))
      .toBe('Risk of bias was assessed with RoB 2 (5 domains) by an AI model (gpt-x), reading the full text of 6 studies and the abstract of 2 studies. '
        + 'The reviewer confirmed or set 30 of 50 domain ratings; 5 (10%) were changed by hand. 2 studies were at high risk overall.')
    expect(methodsSentence(summary({ tool: 'RobinsI', ratingsTotal: 7, checked: 7, edited: 0, fromAbstract: 1, levels: { Serious: 1, Critical: 0 } }), 'RobinsI'))
      .toMatch(/ROBINS-I \(7 domains\).*1 study was at serious or critical risk overall\.$/)
  })

  it('F1: counts ROBINS-E studies at high or very high risk, and the tool is a choice with its own levels', () => {
    expect(methodsSentence(summary({ tool: 'RobinsE', ratingsTotal: 14, checked: 14, edited: 0, fromAbstract: 2, levels: { High: 1, VeryHigh: 1 } }), 'RobinsE'))
      .toMatch(/ROBINS-E \(7 domains\).*2 studies were at high or very high risk overall\.$/)
    expect(Object.keys(APPRAISAL_TOOLS)).toEqual(['RobTwo', 'RobinsI', 'RobinsE'])
    expect(levelOf('RobinsE', 'VeryHigh').label).toBe('Very high')
    expect(APPRAISAL_TOOLS.RobinsE.fitsFor).toBe('observational studies of exposures')
  })
})
