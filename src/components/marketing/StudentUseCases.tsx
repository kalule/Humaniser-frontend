import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { USE_CASES } from '../../content/home/sections'
import { MEDIA } from '../../content/home/media'
import { AUTH_LINKS, CTA } from '../../content/home/site'
import { useAuthStore } from '../../store/authStore'
import { Section } from './Section'
import { ToolLink } from './ToolLink'
import { Poster } from './Poster'
import { useHomeTools } from './useHomeTools'

/** One card per level, each pairing the tools that matter most at that level with a crop of the real UI. */
export function StudentUseCases() {
  const { tools } = useHomeTools()
  const isAuthenticated = useAuthStore(s => s.isAuthenticated)
  return (
    <Section id="students" eyebrow="Built for your level" title="Wherever you are in your degree" tone="white">
      <div className="grid gap-4 lg:grid-cols-2">
        {USE_CASES.map(u => {
          const list = tools(u.tools)
          const asset = MEDIA[u.media]
          return (
            <article key={u.level} className="flex flex-col overflow-hidden rounded-xl border border-brand-grey bg-brand-page">
              {/* Decorative crop of the same real screen the showcase plays; the card text says what it is for. */}
              {asset ? <Poster asset={asset} alt="" sizes="(min-width: 1024px) 50vw, 100vw" className="h-40 w-full object-cover object-left-top sm:h-48" /> : null}
              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-xl font-semibold text-brand-navy">{u.level}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-brand-slate">{u.summary}</p>
                <ul className="mt-4 flex flex-wrap gap-1.5" aria-label={`Tools for ${u.level} students`}>
                  {list.map(t => (
                    <li key={t.id}>
                      <ToolLink section="students" to={t.link} className="inline-flex min-h-[32px] items-center rounded-full border border-brand-grey bg-white px-3 text-[13px] font-medium text-brand-navy hover:border-brand-teal hover:text-brand-teal">{t.label}</ToolLink>
                    </li>
                  ))}
                </ul>
                <div className="mt-auto pt-5">
                  <Link to={isAuthenticated ? AUTH_LINKS.workspace : AUTH_LINKS.register}
                    className="inline-flex min-h-[44px] items-center gap-1.5 text-[15px] font-semibold text-brand-teal hover:underline">
                    {isAuthenticated ? CTA.openWorkspace : `${CTA.startFree} as a${u.level === 'Undergraduate' ? 'n' : ''} ${u.level} student`}
                    <ArrowRight size={16} aria-hidden />
                  </Link>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </Section>
  )
}
