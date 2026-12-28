import { describe, expect, it } from 'vitest'
import type { GenerationStatus } from '../types/research'
import { autonomousStatusBadge, resumeOnOpen } from './proposalResume'
import { hasPointsToReview, isWrittenWithFaults, shouldResumeAfterApproval } from './proposalRun'

const status = (over: Partial<GenerationStatus>): GenerationStatus => ({
  status: 'NeedsReview', completedCount: 25, totalCount: 25, currentSection: null, wordsWritten: 9000, failedCount: 0, sectionsWaiting: [], ...over,
})

describe('a proposal that is written but still has faults', () => {
  const written = status({ reason: 'Needs attention: the final check of the Word file found 3 point(s) to correct. The review panel lists them.' })

  it('is not resumed by an approval, which would start a paid run each time', () => {
    expect(isWrittenWithFaults(written)).toBe(true)
    expect(shouldResumeAfterApproval(written)).toBe(false)
  })

  it('leaves a run that paused for review as it was', () => {
    const paused = status({ reason: 'Needs review: 3.3 has a citation to check' })
    expect(isWrittenWithFaults(paused)).toBe(false)
    expect(shouldResumeAfterApproval(paused)).toBe(true)
    expect(shouldResumeAfterApproval(status({ sectionsWaiting: [{ code: '3.3', state: 'Held', reason: 'x' } as never] }))).toBe(false)
  })
})

describe('a proposal that is complete, with points to review', () => {
  const points = status({ status: 'Completed', completedCount: 24, reason: 'Points to review: sections 3.3, 5.4. Research & Submission Review lists what each one needs.' })

  it('is never restarted by opening the project, also when a section was not written', async () => {
    let paid = 0
    const api = { getGenerationStatus: async () => points, generateAutonomous: async () => { paid++; return points } }
    expect(await resumeOnOpen('p', 500, api)).toBe(points)
    expect(paid).toBe(0)
    expect(shouldResumeAfterApproval(points)).toBe(false)
  })

  it('says so in the list, and a completed run without points stays as it was', () => {
    expect(autonomousStatusBadge(points).label).toBe('Completed, with points to review')
    const plain = status({ status: 'Completed' })
    expect(hasPointsToReview(plain)).toBe(false)
    expect(autonomousStatusBadge(plain).label).toBe('Complete')
  })
})
