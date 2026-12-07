import { describe, expect, it } from 'vitest'
import { checkingDraftEnded, isDraftPreview, resultLeavesUnchecked, markUncheckedDraft, clearUncheckedDraft, hasUncheckedDraft } from './essayDraftPreview'
import { parseWriteWithAiSseFrames } from '../hooks/useWriteWithAiStream'

describe('essay draft shown before checking finishes', () => {
  it('reads the draft frame separately from the final result', () => {
    const draft = { title: 'T', content: 'C', completionStatus: 'Checking' }
    const result = { title: 'T', content: 'C2', completionStatus: 'Complete' }
    const { events } = parseWriteWithAiSseFrames('', `data: {"stage":"drafting"}\n\ndata: ${JSON.stringify({ draft })}\n\ndata: {"stage":"checking-claims"}\n\ndata: ${JSON.stringify({ result })}\n\n`)
    expect(events.map(e => Object.keys(e)[0])).toEqual(['stage', 'draft', 'stage', 'result'])
    expect('draft' in events[1] && events[1].draft.content).toBe('C')
    expect('result' in events[3] && events[3].result.content).toBe('C2')
  })

  it('treats only a Checking result as a preview', () => {
    expect(isDraftPreview({ completionStatus: 'Checking' })).toBe(true)
    expect(isDraftPreview({ completionStatus: 'Complete' })).toBe(false)
    expect(isDraftPreview({ completionStatus: 'Incomplete' })).toBe(false)
    expect(isDraftPreview({})).toBe(false)
  })

  it('unlocks a draft only when the run stopped while it was still being checked', () => {
    expect(checkingDraftEnded(true, false)).toBe(true)
    expect(checkingDraftEnded(true, true)).toBe(false)
    expect(checkingDraftEnded(false, false)).toBe(false)
  })
})

describe('sources shown while the essay is prepared', () => {
  it('reads the sources frame', () => {
    const sources = [{ sourceId: 'S1', title: 'A study', firstAuthor: 'Smith', year: 2024 }]
    const { events } = parseWriteWithAiSseFrames('', `data: ${JSON.stringify({ sources })}\n\n`)
    expect(events).toEqual([{ sources }])
  })
})

describe('collecting an essay after a reload', () => {
  it('returns the cached early draft with a pending outcome', async () => {
    const { interpretOutcome } = await import('./literatureReviewRecovery')
    const draft = { title: 'T', content: 'C', completionStatus: 'Checking' }
    const out = interpretOutcome({ status: 'pending', stage: 'checking-claims', draftFrame: JSON.stringify({ draft }) })
    expect(out).toMatchObject({ status: 'pending', stage: 'checking-claims', draft: { content: 'C', completionStatus: 'Checking' } })
    expect(interpretOutcome({ status: 'pending', stage: 'drafting', draftFrame: null })).toEqual({ status: 'pending', stage: 'drafting' })
  })
})

describe('unchecked essay draft marker (B0b)', () => {
  const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } } }
  const flag = { code: 'ClaimVerificationIncomplete', section: 'Essay', message: 'm' }

  it('marks an Incomplete essay whose verification did not finish, and clears only on Complete', () => {
    expect(resultLeavesUnchecked({ isEssay: true, completionStatus: 'Incomplete', essayFlags: [flag] as never })).toBe(true)
    expect(resultLeavesUnchecked({ isEssay: true, completionStatus: 'Incomplete', essayFlags: [] })).toBe(false)
    expect(resultLeavesUnchecked({ isEssay: true, completionStatus: 'Complete' })).toBe(false)
    expect(resultLeavesUnchecked({ isEssay: true, completionStatus: 'Checking' })).toBeNull()
    expect(resultLeavesUnchecked({ isEssay: false, completionStatus: 'Complete' })).toBeNull()
  })

  it('survives a reload until cleared', () => {
    const s = memory()
    expect(hasUncheckedDraft('d1', s)).toBe(false)
    markUncheckedDraft('d1', s)
    expect(hasUncheckedDraft('d1', s)).toBe(true)
    expect(hasUncheckedDraft('d2', s)).toBe(false)
    clearUncheckedDraft('d1', s)
    expect(hasUncheckedDraft('d1', s)).toBe(false)
  })
})
