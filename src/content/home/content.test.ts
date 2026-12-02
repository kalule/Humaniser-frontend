import { describe, expect, it } from 'vitest'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { NAV_SECTIONS, TOOLS } from '../../config/navigation'
import { COMPARISON, FAQ, FINAL_CTA, GROUP_INTROS, INTEGRITY, SHOWCASE, TRUST_FACTS, USE_CASES, WORKFLOW } from './sections'
import { MEDIA } from './media'
import * as SITE from './site'

const allCopy = JSON.stringify({ SITE, TRUST_FACTS, SHOWCASE, WORKFLOW, GROUP_INTROS, INTEGRITY, USE_CASES, COMPARISON, FAQ, FINAL_CTA, MEDIA })

describe('homepage content', () => {
  it('names only real tools and real sidebar groups', () => {
    const ids = [...WORKFLOW.flatMap(w => w.tools), ...INTEGRITY.map(i => i.tool), ...USE_CASES.flatMap(u => u.tools)]
    for (const id of ids) expect(TOOLS[id], id).toBeTruthy()
    const groups = NAV_SECTIONS.map(s => s.section)
    for (const s of SHOWCASE) expect(groups, s.group).toContain(s.group)
    for (const g of Object.keys(GROUP_INTROS)) expect(groups, g).toContain(g)
  })

  it('covers every tool in the workflow and every Verify tool in the integrity section', () => {
    const inWorkflow = new Set(WORKFLOW.flatMap(w => w.tools))
    const sidebar = NAV_SECTIONS.flatMap(s => s.items.map(i => i.id)).filter(id => !['documents', 'editor', 'flashcards', 'lecture-notes'].includes(id))
    for (const id of sidebar) expect(inWorkflow.has(id), id).toBe(true)
    const verify = NAV_SECTIONS.find(s => s.section === 'Verify')!.items.map(i => i.id).sort()
    expect(INTEGRITY.map(i => i.tool).sort()).toEqual(verify)
  })

  it('points every media slot at real, captured files within the size budget', () => {
    const pub = join(process.cwd(), 'public')
    for (const [slot, a] of Object.entries(MEDIA)) {
      const files = [a!.poster.webp, a!.poster.avif, a!.poster.webpSmall, a!.poster.avifSmall, a!.video?.webm, a!.video?.mp4].filter((f): f is string => !!f)
      for (const f of files) {
        const path = join(pub, f)
        expect(existsSync(path), `${slot}: ${f}`).toBe(true)
        expect(statSync(path).size, `${slot}: ${f}`).toBeLessThan(1.5 * 1024 * 1024)
      }
      expect(a!.alt.length, slot).toBeGreaterThan(40)
    }
    for (const s of [...SHOWCASE.map(x => x.media), ...USE_CASES.map(x => x.media)]) expect(MEDIA[s], s).toBeTruthy()
  })

  it('makes no unverifiable or off-brief claims', () => {
    for (const banned of [/lorem/i, /testimonial/i, /million/i, /\bguarantee/i, /turnitin/i, /gptzero/i, /undetectable/i, /bypass/i, /south africa/i, /free trial/i, /money-back/i, /\bhours saved/i]) {
      expect(allCopy, String(banned)).not.toMatch(banned)
    }
  })

  it('asks each FAQ question once', () => {
    expect(new Set(FAQ.map(f => f.q)).size).toBe(FAQ.length)
  })
})
