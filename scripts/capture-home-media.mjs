// Captures the homepage's product media from the REAL app: Playwright drives a seeded demo account through each
// tool and records it; ffmpeg turns each recording into a short WebM + MP4 clip and a WebP + AVIF poster in
// public/home/. Nothing is mocked: what a clip shows is what the tool did on that run. Waiting (a search, a
// model call) is cut out between segments; the start and the real result are kept.
//
// Needs: the app (default http://localhost:4000) and the API running, ffmpeg on PATH, and a demo account:
//   HOME_DEMO_EMAIL=... HOME_DEMO_PASSWORD=... node scripts/capture-home-media.mjs [shot ...] [--paid]
// Shots that call paid AI models are marked `paid`; they run only when named explicitly or with --paid.
// The sample text a shot types is our own, written for the demo; the tool output is whatever the tool returned.

import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, statSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const BASE = process.env.HOME_MEDIA_BASE_URL ?? 'http://localhost:4000'
const OUT = resolve('public/home')
const VIEWPORT = { width: 1280, height: 800 }
const MAX_CLIP_SECONDS = 12

const email = process.env.HOME_DEMO_EMAIL
const password = process.env.HOME_DEMO_PASSWORD
if (!email || !password) { console.error('Set HOME_DEMO_EMAIL and HOME_DEMO_PASSWORD.'); process.exit(1) }

const work = mkdtempSync(join(tmpdir(), 'home-media-'))
mkdirSync(OUT, { recursive: true })
const pause = (page, ms) => page.waitForTimeout(ms)

// ── Sample material (ours, written for the demo) ──────────────────────────────────────────────────────────────

const TOPIC = 'remote work and employee wellbeing'

// Three real papers (found by the Literature Search shot). The Perry et al. citation deliberately uses the wrong
// year (2020; the paper is 2018) so the clip shows how a mismatch is reported.
const DRAFT_WITH_CITATIONS = `Remote work has changed how employees experience stress and support at work. Leaders shape how remote employees cope, and their behaviour is linked to employee wellbeing (Carfagno et al., 2024). During the COVID-19 pandemic, remote work was associated with burnout and emotional exhaustion among employees (Costin et al., 2023). Earlier work found that the strain of remote work depends on job demands, job control and the person's own characteristics (Perry et al., 2020).

References

Carfagno, R., Strömbäck, J., Joyner, C., & Kudva, A. (2024). Remote work: How leaders impact employee wellbeing. Journal of Values-Based Leadership, 17(1). https://doi.org/10.22543/1948-0733.1515

Costin, A., Roman, A. F., & Balica, R.-S. (2023). Remote work burnout, professional job stress, and employee emotional exhaustion during the COVID-19 pandemic. Frontiers in Psychology, 14, 1193854. https://doi.org/10.3389/fpsyg.2023.1193854

Perry, S. J., Rubino, C., & Hunter, E. M. (2018). Stress in remote work: Two studies testing the Demand-Control-Person model. European Journal of Work and Organizational Psychology, 27(5), 577-593. https://doi.org/10.1080/1359432X.2018.1487402`

// A deliberately error-filled sentence for the Paraphraser before/after.
const IMPROVE_SAMPLE = 'Remote work have changed the way that employees experiences stress, and many organisations is still learning how they can support there staff when they are not in the office every day.'

const NOTES_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
body{font-family:Georgia,serif;margin:48px;line-height:1.55;font-size:13pt;color:#222}h1{font-size:20pt}h2{font-size:14pt;margin-top:28px}
.p{page-break-before:always}</style></head><body>
<h1>Research Methods: Sampling (lecture notes)</h1>
<p>A sample is the subset of a population that a study actually observes. How the sample is drawn decides how far the findings can be generalised.</p>
<h2>Probability sampling</h2>
<p><b>Simple random sampling</b> gives every member of the population an equal chance of selection. It needs a complete sampling frame.</p>
<p><b>Stratified sampling</b> divides the population into subgroups (strata) that share a characteristic, such as year of study, and draws a random sample from every stratum. It guarantees that each subgroup is represented and can improve precision when strata differ.</p>
<div class="p"></div>
<p><b>Cluster sampling</b> divides the population into naturally occurring groups (clusters), such as schools or towns, randomly selects some clusters, and studies everyone, or a random sample, within the chosen clusters. It is cheaper when the population is spread out, but usually less precise than stratified sampling because members of a cluster tend to be similar.</p>
<h2>Non-probability sampling</h2>
<p><b>Convenience sampling</b> uses whoever is easy to reach. <b>Purposive sampling</b> selects participants for a characteristic the study needs. Neither supports statistical generalisation to the population.</p>
<h2>Sample size</h2>
<p>A power analysis estimates the sample needed to detect an effect of a given size, at a chosen significance level and power (often 0.05 and 0.80).</p>
</body></html>`

// ── Shots ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Each shot drives the app; clip.start()/clip.stop() bracket the parts worth showing (several allowed). */
const SHOTS = {
  hero: {
    paid: false,
    async run(page, clip) {
      await page.goto(`${BASE}/app/literature-search`)
      const box = page.getByLabel('Search scholarly literature')
      await box.waitFor()
      await pause(page, 600)
      clip.start()
      await box.focus() // a sign-in toast can sit over the box; focus does not need a clear click target
      await box.pressSequentially(TOPIC, { delay: 45 })
      await pause(page, 300)
      await box.press('Enter')
      clip.stop()
      await page.locator('[aria-label^="Select "]').first().waitFor({ timeout: 90_000 })
      clip.start()
      await pause(page, 1500)
      await page.mouse.wheel(0, 420)
      await pause(page, 2500)
      clip.stop()
    },
  },
  'group-find': {
    paid: false,
    async run(page, clip) {
      await page.goto(`${BASE}/app/literature-search?q=${encodeURIComponent(TOPIC)}`)
      const saves = page.getByRole('button', { name: /^Save/ })
      await saves.first().waitFor({ timeout: 90_000 })
      await pause(page, 800)
      clip.start()
      for (let i = 0; i < 3; i++) {
        await saves.nth(i).click()
        const add = page.getByRole('button', { name: 'Add to Library' })
        await add.waitFor({ timeout: 10_000 })
        await pause(page, 500)
        await add.click()
        await pause(page, 900)
      }
      await pause(page, 600)
      clip.stop()
      await page.goto(`${BASE}/app/web-library`)
      await page.getByText('Remote', { exact: false }).first().waitFor({ timeout: 30_000 })
      clip.start()
      await pause(page, 3500)
      clip.stop()
    },
  },
  'group-write': {
    paid: false,
    async run(page, clip) {
      await page.goto(`${BASE}/app/citations`)
      const box = page.getByPlaceholder('10.1000/example.2023.001')
      await box.waitFor()
      await pause(page, 600)
      clip.start()
      await box.focus()
      await box.pressSequentially('10.1080/1359432X.2018.1487402', { delay: 40 })
      await pause(page, 300)
      await page.getByRole('button', { name: 'Generate reference' }).click()
      await page.getByText('Stress in remote work', { exact: false }).first().waitFor({ timeout: 60_000 })
      await pause(page, 3500)
      clip.stop()
    },
  },
  'group-analyse': {
    paid: false,
    async run(page, clip) {
      await page.goto(`${BASE}/app/study-design`)
      await page.getByRole('tab', { name: 'Sample size' }).click().catch(() => {})
      const form = page.getByRole('form', { name: 'Sample size inputs' })
      await form.waitFor()
      await pause(page, 600)
      clip.start()
      await form.getByText('Relationship between two measures').click()
      await pause(page, 500)
      // A realistic planning case: a small-to-medium correlation from earlier studies.
      await form.getByLabel(/correlation \(r\)/i).pressSequentially('0.25', { delay: 60 })
      const basis = form.getByLabel('Where does this effect size come from?')
      if (await basis.evaluate(el => el.tagName === 'SELECT')) await basis.selectOption({ index: 1 })
      else await basis.fill('Previous studies')
      await form.getByLabel('Justify it').pressSequentially('Earlier studies of remote work and wellbeing report correlations around 0.2 to 0.3.', { delay: 12 })
      await form.getByLabel(/Significance level/).fill('0.05')
      await form.getByLabel(/^Power/).fill('0.80')
      await form.getByLabel('Direction of the test').selectOption({ index: 1 })
      await pause(page, 600)
      await page.getByRole('button', { name: 'Calculate', exact: true }).click()
      await page.getByRole('region', { name: 'Result' }).getByText(/participants|sample/i).first().waitFor({ timeout: 30_000 })
      await page.getByRole('region', { name: 'Result' }).scrollIntoViewIfNeeded()
      await pause(page, 4000)
      clip.stop()
    },
  },
  'group-verify': {
    paid: true,
    async run(page, clip) {
      await page.goto(`${BASE}/app/citation-check`)
      const draft = page.getByRole('textbox').first()
      await draft.waitFor()
      await pause(page, 600)
      clip.start()
      await draft.fill(DRAFT_WITH_CITATIONS)
      await pause(page, 1200)
      await page.getByRole('button', { name: /Check citations/ }).click()
      await pause(page, 1200)
      clip.stop()
      // Done when the button stops saying "Checking…" (the empty state's help text also mentions verdicts, so text is no signal).
      await page.getByRole('button', { name: /Checking/ }).waitFor({ state: 'detached', timeout: 420_000 })
      await pause(page, 1500)
      clip.start()
      await pause(page, 2500)
      await page.mouse.move(900, 450)
      await page.mouse.wheel(0, 350)
      await pause(page, 3000)
      clip.stop()
    },
  },
  // Paraphraser (Grammar & Style was the plan, but its direct-Anthropic call fails in this dev environment).
  'group-improve': {
    paid: true,
    async run(page, clip) {
      await page.goto(`${BASE}/app/paraphrase?text=${encodeURIComponent(IMPROVE_SAMPLE)}`)
      const out = page.getByLabel('Paraphrased text output')
      const go = page.getByRole('button', { name: /^Paraphrase/ }).last()
      await go.waitFor()
      await pause(page, 1200)
      clip.start()
      await go.click()
      await pause(page, 800)
      clip.stop()
      await page.waitForFunction(() => {
        const el = document.querySelector('[aria-label="Paraphrased text output"]')
        return !!el && (el.textContent ?? '').trim().length > 40
      }, null, { timeout: 120_000 })
      await pause(page, 800)
      clip.start()
      await out.scrollIntoViewIfNeeded()
      await pause(page, 5000)
      clip.stop()
    },
  },
  'group-study': {
    paid: false,
    async run(page, clip) {
      const pdfPath = join(work, 'sampling-lecture-notes.pdf')
      const maker = await page.context().browser().newPage()
      await maker.setContent(NOTES_HTML)
      await maker.pdf({ path: pdfPath, format: 'A4' })
      await maker.close()
      await page.goto(`${BASE}/app/document-chat`)
      const choose = page.getByRole('button', { name: 'Choose file' })
      await choose.waitFor()
      await pause(page, 600)
      clip.start()
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), choose.click()])
      await chooser.setFiles(pdfPath)
      // Ready when the PDF viewer shows its pages and the chat offers its suggested questions.
      await page.getByText('Research Methods: Sampling').first().waitFor({ timeout: 120_000 })
      await page.getByRole('button', { name: 'Methods used' }).waitFor({ timeout: 60_000 })
      clip.stop()
      clip.start()
      await pause(page, 1200)
      await page.getByPlaceholder(/Ask anything about this document/).focus()
      await pause(page, 3500)
      clip.stop()
      // Answers are not recorded: in this dev environment the runner's model key is invalid. Re-capture with a
      // working key to add a question and its page-cited answer.
    },
  },
}

// ── Capture ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Signs the recording's own browser in (the session lives in memory, so a saved storage state is not enough). */
async function login(page) {
  await page.goto(`${BASE}/login`)
  await page.locator('input[type="email"]').fill(email)
  await page.locator('input[type="password"]').fill(password)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL(u => new URL(u).pathname.startsWith('/app'), { timeout: 30_000 })
}

function ffmpeg(args) { execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' }) }

/** Keeps the bracketed segments, in order, capped at MAX_CLIP_SECONDS in total. */
function segmentFilter(segments) {
  const kept = []
  let total = 0
  for (const [a, b] of segments) {
    if (total >= MAX_CLIP_SECONDS) break
    const end = Math.min(b, a + (MAX_CLIP_SECONDS - total))
    kept.push([a, end]); total += end - a
  }
  const parts = kept.map(([a, b], i) => `[0:v]trim=start=${a.toFixed(2)}:end=${b.toFixed(2)},setpts=PTS-STARTPTS,fps=24[s${i}]`)
  return `${parts.join(';')};${kept.map((_, i) => `[s${i}]`).join('')}concat=n=${kept.length}:v=1:a=0[out]`
}

async function capture(browser, name, shot) {
  const dir = join(work, name)
  const context = await browser.newContext({ viewport: VIEWPORT, recordVideo: { dir, size: VIEWPORT } })
  // The first-run welcome dialog is a one-off a student skips once; recordings start after it, as for a returning user.
  await context.addInitScript(() => localStorage.setItem('onboarding_done', '1'))
  const page = await context.newPage()
  const started = Date.now()
  const now = () => (Date.now() - started) / 1000
  await login(page)
  const segments = []
  let open = null
  const clip = { start: () => { open = now() }, stop: () => { if (open !== null) segments.push([open, now()]); open = null } }
  try {
    await shot.run(page, clip)
  } catch (err) {
    await page.screenshot({ path: resolve(`capture-failed-${name}.png`) }).catch(() => {})
    await context.close()
    throw err
  }
  clip.stop()
  const posterPng = join(work, `${name}.png`)
  await page.screenshot({ path: posterPng })
  await context.close()
  const raw = join(dir, readdirSync(dir).find(f => f.endsWith('.webm')))

  const filter = ['-i', raw, '-an', '-filter_complex', segmentFilter(segments), '-map', '[out]']
  ffmpeg([...filter, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '42', '-row-mt', '1', join(OUT, `${name}.webm`)])
  ffmpeg([...filter, '-c:v', 'libx264', '-crf', '30', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(OUT, `${name}.mp4`)])
  ffmpeg(['-i', posterPng, '-c:v', 'libwebp', '-quality', '82', join(OUT, `${name}.webp`)])
  ffmpeg(['-i', posterPng, '-c:v', 'libaom-av1', '-still-picture', '1', '-crf', '32', join(OUT, `${name}.avif`)])
  // 640px copies for narrow screens (srcset in the homepage's Poster component).
  ffmpeg(['-i', posterPng, '-vf', 'scale=640:-2', '-c:v', 'libwebp', '-quality', '80', join(OUT, `${name}-640.webp`)])
  ffmpeg(['-i', posterPng, '-vf', 'scale=640:-2', '-c:v', 'libaom-av1', '-still-picture', '1', '-crf', '34', join(OUT, `${name}-640.avif`)])
  console.log(name, segments.map(([a, b]) => `${a.toFixed(1)}-${b.toFixed(1)}s`).join(' + '),
    ['webm', 'mp4', 'webp', 'avif'].map(ext => `${ext} ${(statSync(join(OUT, `${name}.${ext}`)).size / 1024).toFixed(0)}KB`).join(', '))
}

const args = process.argv.slice(2)
const allowPaid = args.includes('--paid')
const names = args.filter(a => !a.startsWith('--'))
const selected = (names.length ? names : Object.keys(SHOTS)).filter(n => {
  if (!SHOTS[n]) { console.error(`Unknown shot: ${n}`); return false }
  if (SHOTS[n].paid && !names.includes(n) && !allowPaid) { console.log(`skip ${n} (paid; name it or pass --paid)`); return false }
  return true
})

const browser = await chromium.launch()
try {
  for (const name of selected) {
    try { await capture(browser, name, SHOTS[name]) } catch (err) { console.error(`FAILED ${name}: ${String(err.message).split('\n')[0]}`) }
  }
} finally {
  await browser.close()
  rmSync(work, { recursive: true, force: true })
}
