import { describe, expect, it } from 'vitest'
import { inDraftOrder, PROPOSAL_DRAFT_ORDER } from './sectionWorkflow'

// 2026-12-04: research-dependency order (the server's ProposalSectionGraph), replacing "3.3 after 4.1-4.3".
describe('inDraftOrder', () => {
  it('drafts the Background first and the Introduction last', () => {
    expect(inDraftOrder(['1.0', '1.2', '2.0', '3.1'])).toEqual(['1.2', '2.0', '3.1', '1.0'])
  })

  it('drafts the conceptual framework before the research questions', () => {
    expect(inDraftOrder(['4.1', '4.2', '4.3', '3.3', '5.1'])).toEqual(['3.3', '4.1', '4.2', '4.3', '5.1'])
  })

  it('orders the methods as they are derived: variables before sample size, collection before the analysis plan', () => {
    const order = inDraftOrder(['5.7a', '5.8', '5.5', '5.7', '5.11'])
    expect(order).toEqual(['5.7', '5.5', '5.8', '5.7a', '5.11'])
  })

  it('keeps codes outside the proposal graph at the end, in their order', () => {
    expect(inDraftOrder(['9.9', '2.0', '8.8', '1.2'])).toEqual(['1.2', '2.0', '9.9', '8.8'])
  })

  it('lists every proposal section once, with the Abstract last', () => {
    expect(new Set(PROPOSAL_DRAFT_ORDER).size).toBe(PROPOSAL_DRAFT_ORDER.length)
    expect(PROPOSAL_DRAFT_ORDER[PROPOSAL_DRAFT_ORDER.length - 1]).toBe('0.0')
  })
})
