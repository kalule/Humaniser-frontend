import { describe, expect, it, vi } from 'vitest'
import { countConfirmed, deriveProposalProgress, deriveStepStatuses, readableStepLabel, SETUP_STEP_IDS, setupStatusReason, type StepStatus } from './setupStepStatus'

describe('readableStepLabel', () => {
  it('spells out chapter openers and leaves other labels alone', () => {
    expect(readableStepLabel('1.0 Introduction')).toBe('Chapter 1: Introduction')
    expect(readableStepLabel('5.1 Study Design')).toBe('5.1 Study Design')
    expect(readableStepLabel('References')).toBe('References')
  })
})

const base = {
  selectedTopic: { id: 't', title: 'T', description: '', tags: [], gapSummary: '' },
  title: 'A real title', studyLocation: 'Nairobi', methodologyType: 'Quantitative',
  confirmedMethodology: null, gatherMode: 'web', sectionContent: { literature: '10.1000/x1' },
}

describe('deriveStepStatuses', () => {
  it('shows a filled but unconfirmed step as pre-filled, never confirmed', () => {
    const s = deriveStepStatuses(base as never, [], new Set())
    expect(Object.values(s).every(v => v === 'prefilled-review')).toBe(true)
    expect(countConfirmed(s)).toBe(0)
  })
  it('confirms only steps in the confirmed set', () => {
    const s = deriveStepStatuses(base as never, [], new Set(['research-topic']))
    expect(s['research-topic']).toBe('confirmed')
    expect(s['research-title']).toBe('prefilled-review')
    expect(countConfirmed(s)).toBe(1)
  })
  it('flags empty steps and the untitled placeholder as needing attention', () => {
    const s = deriveStepStatuses(
      { ...base, selectedTopic: null, title: 'Untitled Research Project', studyLocation: '' } as never,
      [], new Set(['research-topic']),
    )
    expect(s['research-topic']).toBe('needs-attention')
    expect(s['research-title']).toBe('needs-attention')
    expect(s.location).toBe('needs-attention')
  })
  it('treats a switched-off location as complete', () => {
    const s = deriveStepStatuses(
      { ...base, studyLocation: '', sectionContent: { 'location-enabled': 'false' } } as never, [], new Set(),
    )
    expect(s.location).toBe('prefilled-review')
  })
  it('marks methodology out of date when a section is stale, even if confirmed', () => {
    const s = deriveStepStatuses({ ...base, confirmedMethodology: {} } as never, [{ isMethodologyStale: true }], new Set())
    expect(s['methodology-type']).toBe('out-of-date')
  })
  it('needs no source from the student once Web is chosen', () => {
    for (const gatherMode of ['web', 'hybrid'])
      expect(deriveStepStatuses({ ...base, gatherMode, sectionContent: {} } as never, [], new Set()).literature).toBe('prefilled-review')
  })
  it('does not call a documents-only literature step with no sources "pre-filled"', () => {
    const empty = { ...base, gatherMode: 'documents', sectionContent: {} } as never
    expect(deriveStepStatuses(empty, [], new Set()).literature).toBe('needs-attention')
    expect(deriveStepStatuses(empty, [], new Set(['literature'])).literature).toBe('confirmed')
  })
  it('counts papers chosen from Saved Sources as literature, before the step is confirmed', () => {
    const empty = { ...base, gatherMode: 'documents', sectionContent: {} } as never
    expect(deriveStepStatuses(empty, [], new Set(), true).literature).toBe('prefilled-review')
  })
  it('counts picked library documents as literature', () => {
    const docs = { ...base, gatherMode: 'documents', sectionContent: {}, selectedLibraryDocumentIds: ['d1'] } as never
    expect(deriveStepStatuses(docs, [], new Set()).literature).toBe('prefilled-review')
  })
  it('counts a server-confirmed methodology as confirmed', () => {
    const s = deriveStepStatuses({ ...base, confirmedMethodology: {} } as never, [], new Set())
    expect(s['methodology-type']).toBe('confirmed')
  })
})

describe('deriveProposalProgress', () => {
  it('is not complete while some chapters have no approved section', () => {
    const p = deriveProposalProgress(['1.0', '1.2', '2.0'].map(code => ({ code, status: 'Approved' })) as never)
    expect(p.allApproved).toBe(false)
    expect(p.approved).toBe(3)
  })
  it('excludes not-applicable sections from the total', () => {
    const none = deriveProposalProgress([])
    const na = deriveProposalProgress([{ code: '4.4', status: 'Draft', isApplicableForMethodology: false }] as never)
    expect(na.total).toBe(none.total - 1)
  })
})

describe('setupStatusReason', () => {
  it('gives every step that needs attention a reason that names what is missing', () => {
    for (const id of SETUP_STEP_IDS) {
      const reason = setupStatusReason(id, 'needs-attention', { gatherMode: null })
      expect(reason, id).toBeTruthy()
    }
    expect(setupStatusReason('literature', 'needs-attention', { gatherMode: 'documents' })).toBe('Add at least 1 source')
    expect(setupStatusReason('literature', 'needs-attention', { gatherMode: null })).toBe('Choose how to gather literature')
  })
  it('explains an out-of-date step and says nothing for finished ones', () => {
    expect(setupStatusReason('methodology-type', 'out-of-date', { gatherMode: null })).toMatch(/Methodology changed/)
    expect(setupStatusReason('location', 'confirmed', { gatherMode: null })).toBeNull()
    expect(setupStatusReason('location', 'prefilled-review', { gatherMode: null })).toBeNull()
  })
  it('logs and falls back to a generic reason for a step it does not know', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(setupStatusReason('mystery' as never, 'needs-attention' as StepStatus, { gatherMode: null })).toBe('Information is missing')
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})
