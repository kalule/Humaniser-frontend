import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { FAQ } from '../../content/home/sections'
import { AUTH_LINKS, CTA, FREE_START_NOTE } from '../../content/home/site'
import { useAuthStore } from '../../store/authStore'
import { ctaClass } from './styles'
import { Section } from './Section'

/** Native <details> disclosure: keyboard and screen-reader support without script. */
export function FaqSection() {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated)
  return (
    <Section id="faq" eyebrow="Questions" title="Frequently asked questions" tone="white">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="divide-y divide-brand-grey rounded-xl border border-brand-grey">
          {FAQ.map(f => (
            <details key={f.q} className="group">
              <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 text-[16px] font-semibold text-brand-navy marker:hidden hover:bg-brand-page [&::-webkit-details-marker]:hidden">
                {f.q}
                <ChevronDown size={18} className="shrink-0 text-brand-teal transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <p className="px-5 pb-5 text-[15px] leading-relaxed text-brand-slate">
                {f.a}
                {f.q === 'What happens to my documents?' ? <> <Link to="/privacy" className="font-medium text-brand-teal underline">Read the Privacy Policy</Link>.</> : null}
                {f.q === 'Is there a free plan?' ? <> <Link to="/pricing" className="font-medium text-brand-teal underline">See pricing</Link>.</> : null}
              </p>
            </details>
          ))}
        </div>
        <aside className="h-fit rounded-xl bg-brand-page p-6">
          <h3 className="text-lg font-semibold text-brand-navy">Still deciding?</h3>
          <p className="mt-2 text-[15px] text-brand-slate">Try the tools on the free plan and see how they fit your work.</p>
          <Link to={isAuthenticated ? AUTH_LINKS.workspace : AUTH_LINKS.register} className={`${ctaClass} mt-4 w-full`}>{isAuthenticated ? CTA.openWorkspace : CTA.startFree}</Link>
          {isAuthenticated ? null : <p className="mt-2 text-[13px] text-brand-slate-muted">{FREE_START_NOTE}</p>}
        </aside>
      </div>
    </Section>
  )
}
