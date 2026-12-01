import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { subscriptionApi } from '../../api/subscription'
import { formatMoney } from '../../lib/currency'
import { annualSavingPercent, bestAnnualSaving, buildPricingCards, hasAnnualBilling, type PricingCard } from '../../lib/homePricing'
import { track } from '../../lib/analytics'
import { AUTH_LINKS, FREE_START_NOTE } from '../../content/home/site'
import { useAuthStore } from '../../store/authStore'
import { cn } from '../../lib/utils'
import { Section } from './Section'
import { ctaClass } from './styles'

type Interval = 'Monthly' | 'Annual'

// Paid plans go through the app's existing upgrade page (/app/upgrade → create-checkout); signed-out visitors
// register first and land there. The free plan is just an account.
const UPGRADE_PATH = '/app/upgrade'

export function PricingSection() {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated)
  const { data, isLoading, isError } = useQuery({ queryKey: ['plans'], queryFn: () => subscriptionApi.getPlans().then(r => r.data) })
  const cards = buildPricingCards(data ?? [])
  const annualAvailable = hasAnnualBilling(cards)
  const saving = bestAnnualSaving(cards)
  const [interval, setInterval] = useState<Interval>('Monthly')
  const toggleId = useId()
  const ref = useRef<HTMLDivElement>(null)

  // pricing_view once, when the section is first seen.
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { track({ name: 'pricing_view' }); io.disconnect() } }, { threshold: 0.3 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <Section id="pricing" eyebrow="Pricing" title="Start free, upgrade when you need more" tone="white"
      intro={<>Prices are in US dollars. Tools use credits from your monthly allowance. <Link to="/pricing" className="font-medium text-brand-teal underline">Compare plans in full</Link>.</>}>
      <div ref={ref}>
        {annualAvailable ? (
          <div role="radiogroup" aria-labelledby={toggleId} className="mb-8 inline-flex items-center gap-1 rounded-lg border border-brand-grey bg-brand-page p-1">
            <span id={toggleId} className="sr-only">Billing period</span>
            {(['Monthly', 'Annual'] as Interval[]).map(i => (
              <button key={i} type="button" role="radio" aria-checked={interval === i} onClick={() => setInterval(i)}
                className={cn('min-h-[40px] rounded-md px-4 text-[14px] font-medium', interval === i ? 'bg-white text-brand-navy shadow-sm' : 'text-brand-slate')}>
                {i === 'Monthly' ? 'Monthly' : `Annual${saving ? ` (save up to ${saving}%)` : ''}`}
              </button>
            ))}
          </div>
        ) : null}

        {isLoading ? (
          <div className="grid gap-6 md:grid-cols-3" aria-busy="true" aria-label="Loading plans">
            {[0, 1, 2].map(i => <div key={i} className="h-72 animate-pulse rounded-xl bg-brand-page" />)}
          </div>
        ) : isError || cards.length === 0 ? (
          <p className="rounded-xl border border-brand-grey bg-brand-page p-6 text-[15px] text-brand-slate">
            Plans could not be loaded just now. <Link to="/pricing" className="font-medium text-brand-teal underline">See the pricing page</Link>.
          </p>
        ) : (
          <div className="grid gap-6 md:grid-cols-3">
            {cards.map(card => <PlanCard key={card.tier} card={card} interval={interval} isAuthenticated={isAuthenticated} highlight={card.tier === 'Pro'} />)}
          </div>
        )}
      </div>
    </Section>
  )
}

function PlanCard({ card, interval, isAuthenticated, highlight }: { card: PricingCard; interval: Interval; isAuthenticated: boolean; highlight: boolean }) {
  const plan = (interval === 'Annual' ? card.annual : card.monthly) ?? card.monthly ?? card.annual!
  const free = plan.price === 0
  const saving = interval === 'Annual' ? annualSavingPercent(card) : null
  const perMonth = interval === 'Annual' && plan.billingInterval === 'Annual' && !free ? plan.price / 12 : null
  const to = free ? (isAuthenticated ? AUTH_LINKS.workspace : AUTH_LINKS.register) : (isAuthenticated ? UPGRADE_PATH : AUTH_LINKS.register)
  const label = free ? (isAuthenticated ? 'Open workspace' : 'Start free') : `Choose ${card.name}`

  return (
    <article className={cn('relative flex flex-col rounded-xl border bg-brand-page p-6', highlight ? 'border-brand-teal' : 'border-brand-grey')}>
      {/* A visual accent only: there is no usage data to support a "most popular" label. */}
      {highlight ? <span aria-hidden className="absolute inset-x-6 -top-px h-1 rounded-b bg-brand-gold" /> : null}
      <h3 className="text-xl font-semibold text-brand-navy">{card.name}</h3>
      <p className="mt-4 flex items-baseline gap-1.5">
        <span className="text-4xl font-bold tracking-tight text-brand-navy">{formatMoney(perMonth !== null ? Math.round(perMonth * 100) / 100 : plan.price, plan.currency)}</span>
        <span className="text-[14px] text-brand-slate-muted">{free ? 'forever' : '/ month'}</span>
      </p>
      <p className="mt-1 min-h-[20px] text-[13px] text-brand-slate-muted">
        {perMonth !== null ? `Billed ${formatMoney(plan.price, plan.currency)} a year${saving ? `, save ${saving}%` : ''}` : free ? FREE_START_NOTE : 'Billed monthly'}
      </p>
      <ul className="mt-5 space-y-2">
        {card.features.map(f => (
          <li key={f} className="flex gap-2 text-[15px] text-brand-slate"><Check size={18} className="mt-0.5 shrink-0 text-brand-teal" aria-hidden />{f}</li>
        ))}
      </ul>
      <div className="mt-auto pt-6">
        <Link to={to} state={!isAuthenticated && !free ? { from: UPGRADE_PATH } : undefined}
          onClick={() => track({ name: 'pricing_cta_click', tier: card.tier, interval })}
          className={cn(ctaClass, 'w-full', !highlight && 'border border-purple-accent bg-white text-purple-text hover:bg-purple-tint')}>
          {label}
        </Link>
      </div>
    </article>
  )
}
