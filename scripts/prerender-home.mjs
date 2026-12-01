// Writes dist/home.html: the built app shell (dist/index.html) with the homepage server-rendered into #root and
// homepage-only head tags (canonical, social cards, JSON-LD). nginx serves it for "/" only; every other route
// keeps the plain shell. Runs after `vite build` and the SSR build of src/prerender/home.tsx (see package.json).
// The page's JavaScript then renders the same markup over it, and loads live data such as plan prices.

import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import postcss from 'postcss'
import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'
import loadConfig from 'tailwindcss/loadConfig.js'

/** Whitespace and comment stripping only; enough for an inlined block, without adding a minifier dependency. */
const cssnanoLite = () => ({
  postcssPlugin: 'strip-comments-and-space',
  OnceExit(root) {
    root.walkComments(c => c.remove())
    root.raws.after = ''
    root.walk(n => { if (n.raws.before) n.raws.before = n.raws.before.replace(/\s+/g, ' ').trim() ? ' ' : '' ; if (n.raws.between) n.raws.between = n.raws.between.trim() || '' })
  },
})

const dist = resolve('dist')
const ssrDir = resolve('dist-ssr')
const { renderHome, homeJsonLd, SEO } = await import(pathToFileURL(resolve(ssrDir, 'home.js')).href)

const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const url = `${SEO.siteUrl}/`
const image = `${SEO.siteUrl}${SEO.ogImage}`

let html = readFileSync(resolve(dist, 'index.html'), 'utf8')
const must = (re, what) => { if (!re.test(html)) throw new Error(`prerender: ${what} not found in dist/index.html`) }

must(/<title>[^<]*<\/title>/, '<title>')
must(/<meta name="description"[^>]*>/, 'meta description')
must(/<div id="root"><\/div>/, 'empty #root')

// Drop the shell's generic social tags; the homepage gets its own complete set.
html = html.replace(/\s*<meta (property="og:[^"]+"|name="twitter:[^"]+")[^>]*>/g, '')
html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(SEO.title)}</title>`)
html = html.replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(SEO.description)}" />`)

const head = [
  `<link rel="canonical" href="${url}" />`,
  `<meta property="og:type" content="website" />`,
  `<meta property="og:site_name" content="Humaniser" />`,
  `<meta property="og:url" content="${url}" />`,
  `<meta property="og:title" content="${esc(SEO.title)}" />`,
  `<meta property="og:description" content="${esc(SEO.description)}" />`,
  `<meta property="og:image" content="${image}" />`,
  `<meta property="og:image:width" content="${SEO.ogImageWidth}" />`,
  `<meta property="og:image:height" content="${SEO.ogImageHeight}" />`,
  `<meta property="og:image:alt" content="${esc(SEO.ogImageAlt)}" />`,
  `<meta name="twitter:card" content="summary_large_image" />`,
  `<meta name="twitter:title" content="${esc(SEO.title)}" />`,
  `<meta name="twitter:description" content="${esc(SEO.description)}" />`,
  `<meta name="twitter:image" content="${image}" />`,
  ...homeJsonLd().map(o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`),
].map(l => `    ${l}`).join('\n')
html = html.replace('</head>', `${head}\n  </head>`)

const body = renderHome()
if (!body.includes('id="hero-heading"')) throw new Error('prerender: rendered homepage has no hero heading')
html = html.replace('<div id="root"></div>', `<div id="root">${body}</div>`)

// Critical CSS. On a slow connection the homepage's first paint waited for the whole app stylesheet (171 KB). Inline
// a homepage-only build of the same Tailwind setup (index.css, scanned against the homepage's own components and the
// rendered markup), then load the full stylesheet without blocking: other routes and late-rendered content get it
// when it arrives, and its rules are the same ones, so nothing changes when it applies.
const cssLink = html.match(/<link rel="stylesheet" crossorigin href="(\/assets\/index-[^"]+\.css)">/)
if (!cssLink) throw new Error('prerender: app stylesheet link not found in dist/index.html')
const config = loadConfig(resolve('tailwind.config.ts'))
const critical = await postcss([
  tailwindcss({ ...config, content: [{ raw: body, extension: 'html' }, resolve('src/components/marketing/**/*.tsx'), resolve('src/pages/HomePage.tsx')] }),
  autoprefixer(),
  cssnanoLite(),
]).process(readFileSync(resolve('src/index.css'), 'utf8'), { from: resolve('src/index.css') })
const href = cssLink[1]
html = html.replace(cssLink[0], () => [
  `<style data-critical>${critical.css.replace(/<\/style/gi, '<\\/style')}</style>`,
  `<link rel="preload" as="style" href="${href}" crossorigin onload="this.onload=null;this.rel='stylesheet'">`,
  `<noscript><link rel="stylesheet" crossorigin href="${href}"></noscript>`,
].join('\n    '))
console.log(`prerender: critical CSS ${(critical.css.length / 1024).toFixed(0)} KB inline, ${href} loads without blocking`)

writeFileSync(resolve(dist, 'home.html'), html)
rmSync(ssrDir, { recursive: true, force: true })
console.log(`prerender: dist/home.html (${(html.length / 1024).toFixed(0)} KB)`)
