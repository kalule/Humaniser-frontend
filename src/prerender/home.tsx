// Server-render entry for the homepage (see scripts/prerender-home.mjs). Built with `vite build --ssr`, run in
// plain Node at build time: no browser, no API (queries do not fetch during a server render), so the pricing
// cards prerender as their loading state and fill in once the page's JavaScript runs.
import { renderToString } from 'react-dom/server'
import { StrictMode } from 'react'
import App from '../App'
import { FAQ } from '../content/home/sections'
import { BRAND_NAME, HERO } from '../content/home/site'
import { SEO } from '../content/home/seo'

/** The whole app at "/", exactly as main.tsx renders it, so the browser can hydrate it without a mismatch. */
export function renderHome(): string {
  return renderToString(<StrictMode><App location="/" /></StrictMode>)
}

/** Structured data for the homepage, built from the same content the page shows. */
export function homeJsonLd(): object[] {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: BRAND_NAME,
      url: SEO.siteUrl,
      logo: `${SEO.siteUrl}/favicon.svg`,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: BRAND_NAME,
      url: SEO.siteUrl,
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web',
      description: `${HERO.headlineLead} ${HERO.headlineAccent} ${HERO.support}`,
      // No `offers`: prices live in the plans API and must not be copied into the build.
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    },
  ]
}

export { SEO }
