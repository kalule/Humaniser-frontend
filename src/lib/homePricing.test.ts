import { describe, expect, it } from 'vitest'
import { annualSavingPercent, bestAnnualSaving, buildPricingCards, hasAnnualBilling } from './homePricing'
import { SEEDED_PLANS } from '../test/plansFixture'


describe('homepage pricing', () => {
  it('builds one card per tier, in order, with the API names and both intervals', () => {
    const cards = buildPricingCards(SEEDED_PLANS)
    expect(cards.map(c => [c.tier, c.name, c.monthly?.price, c.annual?.price])).toEqual([
      ['Free', 'Free', 0, undefined],
      ['Pro', 'Starter', 10, 96],
      ['Unlimited', 'Professional', 20, 192],
    ])
  })

  it('shows the API feature lines as they are', () => {
    expect(buildPricingCards(SEEDED_PLANS)[1].features).toEqual(SEEDED_PLANS[1].features)
  })

  it('computes the annual saving from the real prices', () => {
    const cards = buildPricingCards(SEEDED_PLANS)
    expect(cards.map(annualSavingPercent)).toEqual([null, 20, 20])
    expect(bestAnnualSaving(cards)).toBe(20)
    expect(hasAnnualBilling(cards)).toBe(true)
    expect(hasAnnualBilling(buildPricingCards(SEEDED_PLANS.filter(p => p.billingInterval === 'Monthly')))).toBe(false)
  })
})
