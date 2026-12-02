import { INTEGRITY } from '../../content/home/sections'
import { MEDIA } from '../../content/home/media'
import { TOOLS } from '../../config/navigation'
import { useIsToolEnabled } from '../../config/features'
import { BetaBadge } from './BetaBadge'
import { MediaClip } from './MediaClip'
import { Section } from './Section'
import { ToolLink } from './ToolLink'

/** The Verify group, given real weight: what each check does, described exactly, beside a real citation check. */
export function AcademicIntegrity() {
  const isEnabled = useIsToolEnabled()
  const items = INTEGRITY.filter(i => isEnabled(i.tool))
  if (items.length === 0) return null
  return (
    <Section id="integrity" eyebrow="Academic integrity" title="Work you can understand, check and defend"
      intro="Every claim should trace back to a source. These tools help you check that it does, and show how your work came together.">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <div className="lg:sticky lg:top-24">
          <MediaClip asset={MEDIA['group-verify']} />
        </div>
        <ul className="space-y-5">
          {items.map(({ tool, what }) => {
            const t = TOOLS[tool]
            const Icon = t.icon
            return (
              <li key={tool} className="flex gap-4">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-teal-tint" aria-hidden>
                  <Icon size={20} className="text-brand-teal" />
                </span>
                <div>
                  <h3 className="flex flex-wrap items-center gap-2 text-[17px] font-semibold text-brand-navy">
                    <ToolLink section="integrity" to={t.link} className="hover:text-brand-teal hover:underline">{t.label}</ToolLink>
                    <BetaBadge label={t.badge} />
                  </h3>
                  <p className="mt-1 text-[15px] leading-relaxed text-brand-slate">{what}</p>
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </Section>
  )
}
