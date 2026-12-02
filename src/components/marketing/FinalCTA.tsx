import { Link } from 'react-router-dom'
import { FINAL_CTA } from '../../content/home/sections'
import { AUTH_LINKS, CTA, FREE_START_NOTE } from '../../content/home/site'
import { useAuthStore } from '../../store/authStore'
import { ctaClass } from './styles'

export function FinalCTA() {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated)
  return (
    <section aria-labelledby="final-cta-heading" className="bg-brand-page">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-brand-grey bg-white px-6 py-12 text-center shadow-elevated sm:px-12">
          <span aria-hidden className="mx-auto block h-1 w-12 rounded-full bg-brand-gold" />
          <h2 id="final-cta-heading" className="mt-6 text-3xl font-bold tracking-tight text-brand-navy sm:text-4xl">{FINAL_CTA.title}</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-brand-slate">{FINAL_CTA.body}</p>
          <div className="mt-8 flex flex-col items-center gap-3">
            <Link to={isAuthenticated ? AUTH_LINKS.workspace : AUTH_LINKS.register} className={ctaClass}>{isAuthenticated ? CTA.openWorkspace : CTA.startFree}</Link>
            {isAuthenticated ? null : <p className="text-[14px] text-brand-slate-muted">{FREE_START_NOTE}</p>}
          </div>
        </div>
      </div>
    </section>
  )
}
