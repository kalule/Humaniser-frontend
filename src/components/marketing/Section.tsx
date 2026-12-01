import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

/** A homepage section: anchor id, an optional eyebrow, one h2 and an intro, then its content. */
export function Section({ id, eyebrow, title, intro, tone = 'page', children, className }: {
  id: string
  eyebrow?: string
  title: string
  intro?: ReactNode
  tone?: 'page' | 'white'
  children: ReactNode
  className?: string
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={cn('scroll-mt-20', tone === 'white' ? 'bg-white' : 'bg-brand-page', className)}>
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="max-w-3xl">
          {eyebrow ? <p className="text-[13px] font-semibold uppercase tracking-wide text-brand-teal">{eyebrow}</p> : null}
          <h2 id={`${id}-heading`} className="mt-2 text-3xl font-bold tracking-tight text-brand-navy sm:text-4xl">{title}</h2>
          {intro ? <p className="mt-4 text-lg leading-relaxed text-brand-slate">{intro}</p> : null}
        </div>
        <div className="mt-10">{children}</div>
      </div>
    </section>
  )
}
