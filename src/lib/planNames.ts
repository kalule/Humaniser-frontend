import type { Plan } from '../types'

/**
 * Customer-facing plan names. The backend tiers are still called Free / Pro / Unlimited, but the
 * plans are sold as Free / Starter / Professional — never show the internal tier name to a user.
 */
const DISPLAY_NAME: Record<Plan, string> = {
  Free: 'Free',
  Pro: 'Starter',
  Unlimited: 'Professional',
}

export function planDisplayName(plan: Plan | string | null | undefined): string {
  return DISPLAY_NAME[(plan ?? 'Free') as Plan] ?? String(plan)
}

/** The tier one step up from `plan`, or null on the top tier. */
export function nextPlan(plan: Plan | string | null | undefined): Plan | null {
  if (plan === 'Unlimited') return null
  if (plan === 'Pro') return 'Unlimited'
  return 'Pro'
}

/** "Upgrade to Starter" / "Upgrade to Professional"; null on the top tier. */
export function upgradeLabel(plan: Plan | string | null | undefined): string | null {
  const next = nextPlan(plan)
  return next ? `Upgrade to ${DISPLAY_NAME[next]}` : null
}
