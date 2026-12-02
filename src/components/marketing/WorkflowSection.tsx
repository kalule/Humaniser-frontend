import { useEffect, useRef, useState } from 'react'
import { WORKFLOW } from '../../content/home/sections'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { cn } from '../../lib/utils'
import { Section } from './Section'
import { ToolLink } from './ToolLink'
import { useHomeTools } from './useHomeTools'

/**
 * The journey from finding sources to submitting. The page's one scroll-linked element: each stage lights up
 * as it scrolls into view, and the connecting line fills behind it. Reduced motion shows every stage at once.
 */
export function WorkflowSection() {
  const { tools } = useHomeTools()
  const reduced = useReducedMotion()
  const [reached, setReached] = useState(-1)
  const refs = useRef<(HTMLLIElement | null)[]>([])

  useEffect(() => {
    if (reduced || typeof IntersectionObserver === 'undefined') { setReached(WORKFLOW.length - 1); return }
    const io = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        const i = refs.current.indexOf(e.target as HTMLLIElement)
        setReached(r => Math.max(r, i))
      }
    }, { rootMargin: '0px 0px -35% 0px' })
    refs.current.forEach(el => el && io.observe(el))
    return () => io.disconnect()
  }, [reduced])

  const stages = WORKFLOW.map(s => ({ ...s, items: tools(s.tools) })).filter(s => s.items.length > 0)
  const progress = stages.length > 1 ? Math.max(0, reached) / (stages.length - 1) : 1

  return (
    <Section id="workflow" eyebrow="How it fits together" title="From research question to submission"
      intro="Each stage uses tools that already sit side by side in your workspace, so your sources, drafts and checks stay connected.">
      <ol className="relative grid gap-6 lg:grid-cols-5 lg:gap-4">
        {/* Connector: vertical on small screens, horizontal on large; fills as stages are reached. */}
        <span aria-hidden className="absolute bottom-2 left-[19px] top-2 w-0.5 bg-brand-grey lg:hidden">
          <span className="block h-full w-full origin-top bg-brand-teal transition-transform duration-700 ease-out" style={{ transform: `scaleY(${progress})` }} />
        </span>
        <span aria-hidden className="absolute left-0 right-0 top-[19px] hidden h-0.5 bg-brand-grey lg:block">
          <span className="block h-full w-full origin-left bg-brand-teal transition-transform duration-700 ease-out" style={{ transform: `scaleX(${progress})` }} />
        </span>
        {stages.map((s, i) => {
          const on = i <= reached
          return (
            <li key={s.stage} ref={el => { refs.current[i] = el }} className="relative pl-14 lg:pl-0 lg:pt-14">
              <span aria-hidden className={cn('absolute left-0 top-0 flex h-10 w-10 items-center justify-center rounded-full border-2 text-[15px] font-bold transition-colors duration-500',
                on ? 'border-brand-teal bg-brand-teal text-white' : 'border-brand-grey bg-white text-brand-slate-muted')}>{i + 1}</span>
              <h3 className="text-xl font-semibold text-brand-navy">{s.stage}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-brand-slate">{s.summary}</p>
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {s.items.map(t => (
                  <li key={t.id}>
                    <ToolLink section="workflow" to={t.link} className="inline-flex min-h-[32px] items-center rounded-full border border-brand-grey bg-white px-3 text-[13px] font-medium text-brand-navy hover:border-brand-teal hover:text-brand-teal">
                      {t.label}
                    </ToolLink>
                  </li>
                ))}
              </ul>
            </li>
          )
        })}
      </ol>
    </Section>
  )
}
