import { HERO } from '../../content/home/site'
import { ResearchInput } from './ResearchInput'
import { HeroMedia } from './HeroMedia'

export function HeroSection() {
  return (
    <section aria-labelledby="hero-heading" className="bg-brand-page">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center lg:gap-14 lg:px-8 lg:py-20">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-brand-grey bg-white px-3 py-1 text-[13px] font-medium text-brand-navy">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-gold" aria-hidden />
            {HERO.eyebrow}
          </p>
          <h1 id="hero-heading" className="mt-5 text-[2.5rem] font-bold leading-[1.1] tracking-tight text-brand-navy sm:text-5xl lg:text-[3.5rem]">
            {HERO.headlineLead}{' '}
            <span className="block text-brand-teal">{HERO.headlineAccent}</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-brand-slate">{HERO.support}</p>
          <div className="mt-8 max-w-xl">
            <ResearchInput />
          </div>
        </div>
        <HeroMedia />
      </div>
    </section>
  )
}
