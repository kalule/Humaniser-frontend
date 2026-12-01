import { TRUST_FACTS } from '../../content/home/sections'
import { FREE_START_NOTE } from '../../content/home/site'
import { useHomeTools } from './useHomeTools'

/** A short strip of facts that are true today. No user counts, logos or testimonials: there are none to show. */
export function TrustIndicators() {
  const { toolCount, sections } = useHomeTools()
  const facts = [
    { label: `${toolCount} tools, one workspace`, detail: `Grouped as ${sections.map(s => s.section).join(', ')}` },
    ...TRUST_FACTS,
    { label: 'Free to start', detail: FREE_START_NOTE },
  ]
  return (
    <section aria-label="At a glance" className="border-y border-brand-grey bg-white">
      <ul className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:grid-cols-2 sm:px-6 lg:grid-cols-5 lg:px-8">
        {facts.map(f => (
          <li key={f.label}>
            <p className="text-[15px] font-semibold text-brand-navy">{f.label}</p>
            <p className="mt-1 text-[14px] leading-snug text-brand-slate-muted">{f.detail}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
