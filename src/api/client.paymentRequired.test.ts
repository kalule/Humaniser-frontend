import { describe, expect, it } from 'vitest'
import { paymentRequiredModal } from './client'

describe('paymentRequiredModal', () => {
  it('opens no limit modal for a Research Points shortfall: the page shows its message', () =>
    expect(paymentRequiredModal('INSUFFICIENT_POINTS')).toBeNull())

  it('keeps the existing modals for the older limits', () => {
    expect(paymentRequiredModal('DETECTOR_CAP_EXCEEDED')).toBe('detector')
    expect(paymentRequiredModal('CREDIT_LIMIT_EXCEEDED')).toBe('credit')
    expect(paymentRequiredModal('WORD_LIMIT_EXCEEDED')).toBe('word')
    expect(paymentRequiredModal(undefined)).toBe('word')
  })
})
