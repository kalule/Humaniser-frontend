import type { PlanDefinitionDto } from '../types'

// Turns GET /api/v1/subscription/plans into homepage pricing cards. Names, prices, currency and feature lines
// all come from the API (plan copy was corrected to match the code by migration 20261201120000_TruthfulPlanCopy;
// edit it in Admin → Plans, never here).

export const TIER_ORDER = ['Free', 'Pro', 'Unlimited'] as const

export interface PricingCard {
  tier: string
  name: string
  currency: string
  monthly: PlanDefinitionDto | null
  annual: PlanDefinitionDto | null
  features: string[]
}

export function buildPricingCards(plans: PlanDefinitionDto[]): PricingCard[] {
  return TIER_ORDER
    .map((tier): PricingCard | null => {
      const rows = plans.filter(p => p.tier === tier)
      if (rows.length === 0) return null
      const monthly = rows.find(p => p.billingInterval === 'Monthly') ?? null
      const annual = rows.find(p => p.billingInterval === 'Annual') ?? null
      const any = monthly ?? annual!
      return { tier, name: any.name, currency: any.currency, monthly, annual, features: any.features }
    })
    .filter((c): c is PricingCard => c !== null)
}

/** Whole-percent saving of paying annually over twelve monthly payments, or null when it cannot be computed. */
export function annualSavingPercent(card: PricingCard): number | null {
  if (!card.monthly || !card.annual || card.monthly.price <= 0) return null
  const saving = 1 - card.annual.price / (card.monthly.price * 12)
  return saving > 0 ? Math.round(saving * 100) : null
}

/** The largest annual saving across plans, for the toggle label; null when no plan saves. */
export function bestAnnualSaving(cards: PricingCard[]): number | null {
  const all = cards.map(annualSavingPercent).filter((n): n is number => n !== null)
  return all.length ? Math.max(...all) : null
}

export function hasAnnualBilling(cards: PricingCard[]): boolean {
  return cards.some(c => c.annual !== null && (c.monthly?.price ?? 0) > 0)
}
