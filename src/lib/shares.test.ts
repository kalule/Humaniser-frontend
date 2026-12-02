import { describe, expect, it } from 'vitest'
import { isValidRecipient, SHARE_KIND_LABEL } from '../api/shares'

describe('share recipient check', () => {
  it('accepts one plain address', () => {
    expect(isValidRecipient('supervisor@uni.ac.za')).toBe(true)
    expect(isValidRecipient('  prof.dlamini@wits.ac.za ')).toBe(true)
  })

  it('refuses lists, display names, header injection and junk', () => {
    expect(isValidRecipient('a@b.co, c@d.co')).toBe(false)
    expect(isValidRecipient('a@b.co; c@d.co')).toBe(false)
    expect(isValidRecipient('Prof <a@b.co>')).toBe(false)
    expect(isValidRecipient('a@b.co\r\nBcc: x@evil.test')).toBe(false)
    expect(isValidRecipient('not-an-address')).toBe(false)
    expect(isValidRecipient('')).toBe(false)
  })

  it('names every shareable kind', () => {
    expect(Object.keys(SHARE_KIND_LABEL).sort()).toEqual(
      ['AuthorshipEvidenceReport', 'LiteratureMatrix', 'LiteratureReview', 'Proposal', 'Thesis'])
  })
})
