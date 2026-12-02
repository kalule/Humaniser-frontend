import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { Check } from 'lucide-react'
import { SHOWCASE } from '../../content/home/sections'
import { MEDIA } from '../../content/home/media'
import { cn } from '../../lib/utils'
import { MediaClip } from './MediaClip'
import { Section } from './Section'
import { useHomeTools } from './useHomeTools'
import { track } from '../../lib/analytics'

/** One tab per sidebar group, each with a real recording from the app. Arrow keys move between tabs. */
export function ProductShowcase() {
  const { sections } = useHomeTools()
  const tabs = SHOWCASE.filter(t => sections.some(s => s.section === t.group))
  const [active, setActive] = useState(0)
  const base = useId()
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  if (tabs.length === 0) return null
  const current = tabs[Math.min(active, tabs.length - 1)]

  const onKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (active + step + tabs.length) % tabs.length
    setActive(next)
    refs.current[next]?.focus()
  }

  return (
    <Section id="product" eyebrow="See it working" title="Real tools, doing real work" tone="white"
      intro="Every clip below is recorded from the app itself, using a demo account and sample text we wrote for it.">
      <div role="tablist" aria-label="Tool groups" onKeyDown={onKey} className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {tabs.map((t, i) => (
          <button
            key={t.group}
            ref={el => { refs.current[i] = el }}
            id={`${base}-tab-${i}`}
            role="tab"
            type="button"
            aria-selected={i === active}
            aria-controls={`${base}-panel`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => { setActive(i); track({ name: 'feature_interaction', section: `product:${t.group}`, action: 'tab' }) }}
            className={cn('min-h-[44px] shrink-0 rounded-lg px-4 text-[15px] font-medium transition-colors',
              i === active ? 'bg-brand-teal-tint text-brand-teal' : 'text-brand-slate hover:bg-brand-page')}
          >
            {t.group}
          </button>
        ))}
      </div>
      <div id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-tab-${active}`} className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <MediaClip key={current.media} asset={MEDIA[current.media]} />
        <ul className="space-y-4">
          {current.points.map(p => (
            <li key={p} className="flex gap-3 text-[16px] leading-relaxed text-brand-slate">
              <Check size={18} className="mt-1 shrink-0 text-brand-teal" aria-hidden />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}
