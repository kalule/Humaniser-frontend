import { describe, expect, it } from 'vitest'
import { evidenceFooter, extractFooter, footerSummary, readSub, screenFooter, SUB_STEPS, writeSub } from './literatureReviewScreenFlow'
import { extractPlan } from './literatureReview'

describe('sub-step in the URL', () => {
  it('reads a known sub-step and falls back to Screen for anything else', () => {
    expect(readSub(new URLSearchParams('step=screen&sub=extract'))).toBe('extract')
    expect(readSub(new URLSearchParams('step=screen&sub=evidence'))).toBe('evidence')
    expect(readSub(new URLSearchParams('step=screen'))).toBe('screen')
    expect(readSub(new URLSearchParams('sub=bogus'))).toBe('screen')
  })
  it('keeps the screening filters and the step when it writes, and leaves no key for the first sub-step', () => {
    const params = new URLSearchParams('step=screen&state=Included&from=2020')
    expect(writeSub(params, 'extract').toString()).toBe('step=screen&state=Included&from=2020&sub=extract')
    expect(writeSub(new URLSearchParams('step=screen&sub=extract&from=2020'), 'screen').toString()).toBe('step=screen&from=2020')
  })
  it('has the three sub-steps in order', () => {
    expect(SUB_STEPS.map(s => s.label)).toEqual(['Screen', 'Extract', 'Review evidence'])
  })
})

describe('footer summary', () => {
  it('reads like the brief: in review, extracted, need a decision', () => {
    expect(footerSummary(62, { extracted: 61, needDecision: 6 })).toBe('62 in review · 61 extracted · 6 need a decision')
    expect(footerSummary(1, { extracted: 1, needDecision: 1 })).toBe('1 in review · 1 extracted · 1 needs a decision')
  })
  it('leaves out a figure that is not loaded yet, rather than showing 0', () => {
    expect(footerSummary(62, {})).toBe('62 in review')
    expect(footerSummary(62, { needDecision: 6 })).toBe('62 in review · 6 need a decision')
    expect(footerSummary(62, { extracted: 0 })).toBe('62 in review · 0 extracted')   // a real zero is shown
  })
})

describe('Screen footer', () => {
  const base = { canApprove: true, pendingInclusions: 62, sourceCount: 0, busy: false }
  it('adds the included papers on the first commit, naming how many', () => {
    expect(screenFooter(base)).toEqual({ primaryLabel: 'Add 62 papers and continue', action: 'approve', reason: null })
    expect(screenFooter({ ...base, pendingInclusions: 1 }).primaryLabel).toBe('Add 1 paper and continue')
  })
  it('becomes "Update review" when decisions change after the review already has papers', () => {
    expect(screenFooter({ ...base, sourceCount: 62, pendingInclusions: 3 })).toEqual({ primaryLabel: 'Update review and continue', action: 'approve', reason: null })
  })
  it('is a plain continue once nothing is left to add, so it never asks to commit twice', () => {
    expect(screenFooter({ ...base, sourceCount: 62, pendingInclusions: 0 })).toEqual({ primaryLabel: 'Continue to extract', action: 'continue', reason: null })
  })
  it('says why it is disabled: screening unfinished, nothing included, or saving', () => {
    expect(screenFooter({ ...base, canApprove: false }).reason).toBe('Finish screening first.')
    expect(screenFooter({ ...base, pendingInclusions: 0 }).reason).toBe('Include at least one paper first.')
    expect(screenFooter({ ...base, busy: true }).reason).toBe('Saving your decisions…')
  })
})

describe('Extract footer', () => {
  const e = { matrixId: 'm', poolSize: 62, inMatrix: 61, extracted: 0, notLinked: 1, creditsPerStudy: 3 }
  const open = { plan: extractPlan(e, []), remaining: 61, matrixRows: 61, poolSize: 62, running: false, consentOk: true }
  it('is the one Extract button: the plan\'s own label, scope and cost together', () => {
    expect(extractFooter(open)).toEqual({ primaryLabel: 'Extract 61 sources · up to 183 credits', action: 'extract', reason: null })
    const picked = extractPlan(e, [{ id: 'a', extractionState: 'NotExtracted' }, { id: 'b', extractionState: 'NotExtracted' }])
    expect(extractFooter({ ...open, plan: picked }).primaryLabel).toBe('Extract 2 selected · up to 6 credits')
  })
  it('explains why it is disabled', () => {
    expect(extractFooter({ ...open, consentOk: false }).reason).toBe('Agree to the AI-service notice above first.')
    expect(extractFooter({ ...open, running: true })).toMatchObject({ primaryLabel: 'Extracting…', reason: 'An extraction is running.' })
    expect(extractFooter({ ...open, poolSize: 0 }).reason).toBe('Add papers to the review first.')
    const done = extractPlan(e, [{ id: 'a', extractionState: 'Extracted' }])
    expect(extractFooter({ ...open, plan: done }).reason).toBe('Every ticked source is already extracted.')
  })
  it("a limit on today's runs is the reason, ahead of 'nothing to extract'", () => {
    expect(extractFooter({ ...open, plan: extractPlan({ ...e, extracted: 0 }, []), limitReason: "You have used today's allowance of sources." }).reason).toBe("You have used today's allowance of sources.")
    expect(extractFooter({ ...open, limitReason: null }).reason).toBeNull()
  })
  it('moves on to the evidence when nothing is left to extract', () => {
    expect(extractFooter({ ...open, remaining: 0, plan: extractPlan({ ...e, extracted: 61 }, []) })).toEqual({ primaryLabel: 'Continue to review evidence', action: 'continue', reason: null })
  })
})

describe('Review evidence footer', () => {
  it('continues to the themes once at least one source is extracted', () => {
    expect(evidenceFooter({ extracted: 1 })).toEqual({ primaryLabel: 'Continue to themes', action: 'continue', reason: null })
    expect(evidenceFooter({ extracted: 0 }).reason).toBe('Extract evidence for at least one source first.')
  })
})
