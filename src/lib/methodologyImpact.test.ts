import { describe, expect, it } from 'vitest'
import { methodologyChangeWarning, methodologyDependentSections, nextButtonLabel, sectionsAffectedByMethodologyChange } from './methodologyImpact'

const sec = (code: string, status: string, isApplicableForMethodology = true) => ({ code, status, isApplicableForMethodology }) as never

describe('methodologyImpact', () => {
  it('lists only methodology-dependent, applicable sections with outline labels', () => {
    const out = methodologyDependentSections([sec('1.0', 'Approved'), sec('5.5', 'Approved'), sec('5.7', 'Draft'), sec('5.9', 'Approved', false)])
    expect(out.map(s => s.code)).toEqual(['5.5', '5.7'])
    expect(out[0].label).toBe('5.5 Sample Size')
  })

  it('affected = approved dependent sections', () => {
    const out = sectionsAffectedByMethodologyChange([sec('5.5', 'Approved'), sec('5.7', 'Draft'), sec('5.9', 'Approved'), sec('1.0', 'Approved')])
    expect(out.map(s => s.code)).toEqual(['5.5', '5.9'])
  })

  it('warning text carries the count', () => {
    expect(methodologyChangeWarning(3)).toBe('3 sections will be marked Review needed.')
    expect(methodologyChangeWarning(1)).toBe('1 section will be marked Review needed.')
  })

  it('footer label variants', () => {
    const next = 'Literature Gathering'
    expect(nextButtonLabel({ isLast: false, isWizard: true, confirmed: false, nextLabel: next })).toBe('Confirm and continue: Literature Gathering')
    expect(nextButtonLabel({ isLast: false, isWizard: true, confirmed: true, nextLabel: next })).toBe('Continue: Literature Gathering')
    expect(nextButtonLabel({ isLast: false, isWizard: false, confirmed: false, nextLabel: '1.2 Background' })).toBe('Next: 1.2 Background')
    expect(nextButtonLabel({ isLast: true, isWizard: false, confirmed: false })).toBe('Finish')
  })
})
