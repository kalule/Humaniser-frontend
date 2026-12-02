import type { PlanDefinitionDto } from '../types'

// Mirrors GET /api/v1/subscription/plans after migration 20261201120000_TruthfulPlanCopy.
const free = ['1,000 credits / month', 'Up to 8 AI Detector checks / month', 'Every tool in the workspace', 'Humanise: Light and Natural modes']
const starter = ['10,000 credits / month', 'Up to 125 AI Detector checks / month', 'Every tool in the workspace', 'Humanise: Light, Natural and Full modes']
const pro = ['35,000 credits / month', 'Up to 750 AI Detector checks / month', 'Every tool in the workspace', 'Humanise: Light, Natural and Full modes']

export const SEEDED_PLANS: PlanDefinitionDto[] = [
  { id: 'f', tier: 'Free', name: 'Free', description: 'Try every tool with a monthly credit allowance.', billingInterval: 'Monthly', price: 0, currency: 'USD', features: free },
  { id: 'sa', tier: 'Pro', name: 'Starter', description: 'More credits for regular coursework, plus Full rewrite mode.', billingInterval: 'Annual', price: 96, currency: 'USD', features: starter },
  { id: 'sm', tier: 'Pro', name: 'Starter', description: 'More credits for regular coursework, plus Full rewrite mode.', billingInterval: 'Monthly', price: 10, currency: 'USD', features: starter },
  { id: 'pa', tier: 'Unlimited', name: 'Professional', description: 'The largest monthly allowance, for theses and heavy research.', billingInterval: 'Annual', price: 192, currency: 'USD', features: pro },
  { id: 'pm', tier: 'Unlimited', name: 'Professional', description: 'The largest monthly allowance, for theses and heavy research.', billingInterval: 'Monthly', price: 20, currency: 'USD', features: pro },
] as PlanDefinitionDto[]
