// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { prismaSvgBlob, withExportSvg } from './prismaExport'
import { prismaFlowFixture } from '../../test/prismaFixture'

const readBlob = (b: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result))
  r.onerror = () => reject(r.error)
  r.readAsText(b)
})

describe('PRISMA exports', () => {
  it("writes the SVG file with exactly the server's numbers", async () => {
    const svg = await readBlob(await prismaSvgBlob(prismaFlowFixture()))
    for (const n of ['(n = 100)', '(n = 15)', '(n = 85)', '(n = 69)', '(n = 16)', '(n = 3)', '(n = 13)', '(n = 8)', 'Studies included in review (n = 4)', 'Reports of included studies (n = 5)']) {
      expect(svg).toContain(n)
    }
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
  })

  it('draws the plain figure: no focus ring, "Check" marker or zoom in the exported file', async () => {
    const flow = prismaFlowFixture({ reconciled: false, issues: [{ rule: 'r', severity: 'error', boxId: 'reportsExcluded', message: 'm', fix: 'f' }] })
    const markup = await withExportSvg(flow, async svg => svg.outerHTML)
    expect(markup).not.toContain('Check')
    expect(markup).not.toContain('tabindex')
  })

  it('includes the other-methods branch only when the review used it', async () => {
    expect(await readBlob(await prismaSvgBlob(prismaFlowFixture()))).not.toContain('other methods')
    expect(await readBlob(await prismaSvgBlob(prismaFlowFixture({}, { other: true })))).toContain('Records identified from other methods')
  })
})
