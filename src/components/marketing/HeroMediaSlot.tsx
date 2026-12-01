import { NAV_SECTIONS } from '../../config/navigation'
import { useIsToolEnabled } from '../../config/features'

// Fallback for the hero clip (see HeroMedia) when no recording is available. It shows only true facts: the workspace's real groups and tool names, read from the
// sidebar config so it cannot drift from the app.
const SHOWN_GROUPS = ['Find sources', 'Write', 'Verify', 'Improve']

export function HeroMediaSlot() {
  const isEnabled = useIsToolEnabled()
  const groups = SHOWN_GROUPS
    .map(name => NAV_SECTIONS.find(s => s.section === name))
    .filter((s): s is NonNullable<typeof s> => !!s)
    .map(s => ({ section: s.section, items: s.items.filter(t => isEnabled(t.id)).slice(0, 3) }))
    .filter(s => s.items.length > 0)

  return (
    <figure data-placeholder="hero-clip" className="relative mx-auto w-full max-w-xl lg:max-w-none">
      <div className="rounded-2xl border border-brand-grey bg-white p-5 shadow-elevated sm:p-6">
        <ol className="grid gap-3 sm:grid-cols-2">
          {groups.map((g, i) => (
            <li key={g.section} className="rounded-xl border border-brand-grey bg-brand-page p-4">
              <p className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wide text-brand-teal">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-teal-tint text-[11px]" aria-hidden>{i + 1}</span>
                {g.section}
              </p>
              <ul className="mt-3 space-y-2">
                {g.items.map(t => {
                  const Icon = t.icon
                  return (
                    <li key={t.id} className="flex items-center gap-2.5 rounded-lg bg-white px-3 py-2 text-[14px] font-medium text-brand-slate">
                      <Icon size={16} className="shrink-0 text-brand-navy" aria-hidden />
                      <span className="truncate">{t.label}</span>
                      {t.badge ? <span className="ml-auto shrink-0 rounded-full bg-brand-grey px-2 py-0.5 text-[11px] font-semibold text-brand-navy">{t.badge}</span> : null}
                    </li>
                  )
                })}
              </ul>
            </li>
          ))}
        </ol>
      </div>
      <figcaption className="mt-3 text-center text-[14px] text-brand-slate-muted">From finding sources to checking your citations, in one workspace.</figcaption>
    </figure>
  )
}
