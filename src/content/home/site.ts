// Homepage copy and facts, in one place so no section can contradict another. Every statement here must be
// true of the product today; add a source comment for anything that depends on backend behaviour.

/** The brand name on the marketing site. The app still says "HumaniseAI" until a separate rename. */
export const BRAND_NAME = 'Humaniser'

// On-page sections; the full plan comparison stays on /pricing.
export const NAV_LINKS: { label: string; to: string }[] = [
  { label: 'Tools', to: '#tools' },
  { label: 'How it works', to: '#workflow' },
  { label: 'Integrity', to: '#integrity' },
  { label: 'Pricing', to: '#pricing' },
  { label: 'FAQ', to: '#faq' },
]

// Only pages with real content. Blog ("check back soon") and Careers (no openings) are left out.
export const FOOTER_LINKS: { title: string; links: { label: string; to: string }[] }[] = [
  { title: 'Product', links: [
    { label: 'Tools', to: '#tools' },
    { label: 'How it works', to: '#workflow' },
    { label: 'Pricing', to: '#pricing' },
    { label: 'FAQ', to: '#faq' },
  ] },
  { title: 'Company', links: [
    { label: 'About', to: '/about' },
    { label: 'Contact', to: '/contact' },
    { label: 'Feedback', to: '/feedback' },
  ] },
  { title: 'Legal', links: [
    { label: 'Privacy Policy', to: '/privacy' },
    { label: 'Terms', to: '/terms' },
    { label: 'Cookies', to: '/cookies' },
    { label: 'POPIA', to: '/popia' },
  ] },
]

export const AUTH_LINKS = {
  login: '/login',
  register: '/register',
  workspace: '/app',
} as const

export const HERO = {
  eyebrow: "For Master's, Doctoral and Honours students",
  headlineLead: 'Research smarter.',
  headlineAccent: 'Write with confidence.',
  support: 'Everything you need to research, write and improve your academic work, in one workspace.',
}

/**
 * Risk-reducing microcopy. Only true statements:
 * - a $0 Free plan exists (seeded PlanDefinition, Tier Free);
 * - registration creates no payment record, so no card is needed (SubscriptionController create-checkout is the only place a customer is made).
 * No trial and no refund claim: neither exists in code.
 */
export const FREE_START_NOTE = 'Free plan available. No card needed.'

export const CTA = {
  startFree: 'Start free',
  login: 'Log in',
  openWorkspace: 'Open workspace',
}
