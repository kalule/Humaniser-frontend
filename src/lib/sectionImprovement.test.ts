import { describe, expect, it } from 'vitest'
import { improvementNote, isImprovementActive, NOTE_WINDOW_MS } from './sectionImprovement'

const savedAt = '2026-11-28T18:00:00Z'
const now = Date.parse(savedAt) + 60_000

describe('sectionImprovement', () => {
  it('treats Pending and Running as active and nothing else', () => {
    expect(isImprovementActive('Pending')).toBe(true)
    expect(isImprovementActive('Running')).toBe(true)
    for (const s of ['Applied', 'SkippedEdited', 'SkippedApproved', 'Failed', 'Interrupted', null, undefined] as const)
      expect(isImprovementActive(s)).toBe(false)
  })

  it('shows no note while improving or when nothing was queued', () => {
    expect(improvementNote({ improvementState: 'Running', generatedAt: savedAt }, now)).toBeNull()
    expect(improvementNote({ improvementState: null, generatedAt: savedAt }, now)).toBeNull()
    expect(improvementNote({ improvementState: undefined, generatedAt: savedAt }, now)).toBeNull()
  })

  it('says what happened, with a warning only when the fixes could not finish', () => {
    expect(improvementNote({ improvementState: 'Applied', generatedAt: savedAt }, now)).toMatchObject({ tone: 'info' })
    expect(improvementNote({ improvementState: 'SkippedEdited', generatedAt: savedAt }, now)?.text).toContain('You edited this section')
    expect(improvementNote({ improvementState: 'SkippedApproved', generatedAt: savedAt }, now)?.text).toContain('approved text was not changed')
    expect(improvementNote({ improvementState: 'Failed', generatedAt: savedAt }, now)).toMatchObject({ tone: 'warning' })
    expect(improvementNote({ improvementState: 'Interrupted', generatedAt: savedAt }, now)).toMatchObject({ tone: 'warning' })
  })

  it('drops an old outcome', () => {
    expect(improvementNote({ improvementState: 'Applied', generatedAt: savedAt }, Date.parse(savedAt) + NOTE_WINDOW_MS + 1)).toBeNull()
    expect(improvementNote({ improvementState: 'Applied', generatedAt: null }, now)).toBeNull()
  })
})
