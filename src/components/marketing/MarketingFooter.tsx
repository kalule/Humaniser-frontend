import { Link } from 'react-router-dom'
import { BRAND_NAME, FOOTER_LINKS } from '../../content/home/site'
import { BrandMark } from './BrandMark'

export function MarketingFooter() {
  return (
    <footer className="border-t border-brand-grey bg-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))] lg:px-8">
        <div>
          <BrandMark />
          <p className="mt-3 max-w-xs text-[14px] leading-relaxed text-brand-slate-muted">
            One workspace to research, write and improve your academic work.
          </p>
        </div>
        {FOOTER_LINKS.map(col => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-brand-navy">{col.title}</h2>
            <ul className="mt-3 space-y-1">
              {col.links.map(l => (
                <li key={l.to}>
                  {l.to.startsWith('#')
                    ? <a href={l.to} className="inline-flex min-h-[36px] items-center text-[14px] text-brand-slate hover:text-brand-teal">{l.label}</a>
                    : <Link to={l.to} className="inline-flex min-h-[36px] items-center text-[14px] text-brand-slate hover:text-brand-teal">{l.label}</Link>}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-brand-grey">
        <p className="mx-auto max-w-7xl px-4 py-5 text-[13px] text-brand-slate-muted sm:px-6 lg:px-8">© {new Date().getFullYear()} {BRAND_NAME}</p>
      </div>
    </footer>
  )
}
