import { describe, expect, it } from 'vitest'
import { resolveSectionRefs } from './ProposalMarkdown'

describe('resolveSectionRefs', () => {
  it('names a referenced section without a number while a draft streams', () => {
    expect(resolveSectionRefs('Districts are listed in {{ref:methodology.sampling}}.')).toBe('Districts are listed in the Sampling Procedure section.')
    expect(resolveSectionRefs('See {{ ref : Hypotheses }}.')).toBe('See the Hypotheses section.')
  })
  it('never shows a token for an unknown key, and leaves other text alone', () => {
    expect(resolveSectionRefs('As in {{ref:nowhere}}.')).toBe('As in the relevant section.')
    expect(resolveSectionRefs('No tokens {here}.')).toBe('No tokens {here}.')
  })
})
