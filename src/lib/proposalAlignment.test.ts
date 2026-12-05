import { describe, expect, it } from 'vitest'
import type { ProposalAlignmentCheck, ProposalIssue } from '../types/research'
import { alignmentDetail, alignmentSummary } from './proposalAlignment'

const issue = (message: string, extra: Partial<ProposalIssue> = {}): ProposalIssue => ({
  type: 'sample_link_conflict', severity: 'Blocking', sectionKey: '5.6', evidence: 'x', repairKind: 'HumanRequired', message, ...extra,
})
const check = (extra: Partial<ProposalAlignmentCheck>): ProposalAlignmentCheck => ({
  id: 'sample_sampling', name: 'Sample size ↔ sampling', sections: ['5.3', '5.5', '5.6'], status: 'Pass', findings: [], missingSections: [], ...extra,
})

describe('alignment validators (Stage C)', () => {
  it('explains a check by its first open finding, or by what it waits for', () => {
    expect(alignmentDetail(check({ status: 'Fail', findings: [issue('5.6 samples 200, 5.5 calculated 384.'), issue('Second.')] })))
      .toBe('5.6 samples 200, 5.5 calculated 384. (+1 more)')
    expect(alignmentDetail(check({ status: 'Review', findings: [issue('Dismissed one.', { dismissed: true }), issue('Open one.')] })))
      .toBe('Open one.')
    expect(alignmentDetail(check({ status: 'Pending', missingSections: ['5.5'] }))).toBe('Waiting for 5.5.')
    expect(alignmentDetail(check({ status: 'Pass' }))).toBeNull()
  })

  it('summarises the checks for the header', () => {
    expect(alignmentSummary([check({ status: 'Fail' }), check({ status: 'Review' }), check({ status: 'Review' }), check({ status: 'Pass' }), check({ status: 'NotApplicable' })]))
      .toBe('1 misaligned · 2 to check · 1 aligned')
    expect(alignmentSummary([check({ status: 'NotApplicable' })])).toBe('No alignment checks apply yet')
  })
})
