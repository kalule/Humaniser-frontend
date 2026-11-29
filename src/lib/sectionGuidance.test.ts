import { describe, expect, it } from 'vitest'
import { abstractGuidance } from './sectionGuidance'

describe('abstractGuidance', () => {
  it('does not mention a thesis or findings in a proposal', () => {
    const text = abstractGuidance(true)
    expect(text).not.toMatch(/thesis/i)
    expect(text).not.toMatch(/findings/i)
    expect(text).toMatch(/planned method/)
  })
  it('keeps findings for a thesis', () => {
    expect(abstractGuidance(false)).toMatch(/findings/)
  })
})
