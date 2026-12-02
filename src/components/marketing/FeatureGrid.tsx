import { ArrowRight } from 'lucide-react'
import { GROUP_INTROS } from '../../content/home/sections'
import { cn } from '../../lib/utils'
import { BetaBadge } from './BetaBadge'
import { Section } from './Section'
import { ToolLink } from './ToolLink'
import { useHomeTools } from './useHomeTools'

/** Every tool, grouped exactly as the app's sidebar groups them, with the sidebar's names, descriptions and badges. */
export function FeatureGrid() {
  const { sections, toolCount } = useHomeTools()
  return (
    <Section id="tools" eyebrow="Everything in one place" title={`${toolCount} tools for academic work`} tone="white"
      intro="Grouped the way you will find them in the app. Pick a tool to start; you can create a free account on the way.">
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {sections.map(s => (
          <div key={s.section} className={cn('rounded-xl border bg-brand-page p-5', s.section === 'Verify' ? 'border-brand-teal' : 'border-brand-grey')}>
            <h3 className="text-lg font-semibold text-brand-navy">{s.section}</h3>
            {GROUP_INTROS[s.section] ? <p className="mt-1 text-[14px] text-brand-slate-muted">{GROUP_INTROS[s.section]}</p> : null}
            <ul className="mt-4 space-y-2">
              {s.items.map(t => {
                const Icon = t.icon
                return (
                  <li key={t.id}>
                    <ToolLink section="tools" to={t.link} className="group flex min-h-[52px] items-center gap-3 rounded-lg bg-white px-3 py-2 hover:ring-2 hover:ring-brand-teal-tint">
                      <Icon size={18} className="shrink-0 text-brand-teal" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="text-[15px] font-semibold text-brand-navy">{t.label}</span>
                          <BetaBadge label={t.badge} />
                        </span>
                        <span className="block text-[13px] text-brand-slate-muted">{t.description}</span>
                      </span>
                      <ArrowRight size={16} className="shrink-0 text-brand-slate-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand-teal" aria-hidden />
                    </ToolLink>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </Section>
  )
}
