import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import JSZip from 'jszip'
import { prismaApi } from '../../api/prisma'
import { buildPrismaBoxes, layoutPrisma } from '../../lib/prismaLayout'
import { blobToBase64, rasterizeSvg, serializeSvg } from '../../lib/svgDownload'
import type { PrismaFlowData } from '../../types/prisma'
import { PrismaFlowSvg } from './PrismaFlowSvg'

/** PNG scale for exports: 3x the diagram's own size, sharp in print. */
export const PRISMA_PNG_SCALE = 3

/**
 * Renders the static (export) figure for `flow` into a detached element and hands back its <svg>. The export never depends on the
 * on-screen zoom, focus ring or "Check" markers: it is always the plain PRISMA figure for the server's counts.
 */
export async function withExportSvg<T>(flow: PrismaFlowData, render: (svg: SVGSVGElement) => Promise<T>): Promise<T> {
  const host = document.createElement('div')
  host.style.position = 'fixed'
  host.style.left = '-10000px'
  host.style.top = '0'
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    flushSync(() => root.render(createElement(PrismaFlowSvg, { layout: layoutPrisma(buildPrismaBoxes(flow)) })))
    const svg = host.querySelector('svg')
    if (!svg) throw new Error('Could not draw the PRISMA diagram.')
    return await render(svg)
  } finally {
    root.unmount()
    host.remove()
  }
}

export const prismaSvgBlob = (flow: PrismaFlowData) =>
  withExportSvg(flow, async svg => new Blob([serializeSvg(svg).markup], { type: 'image/svg+xml;charset=utf-8' }))

export const prismaPngBlob = (flow: PrismaFlowData) =>
  withExportSvg(flow, svg => rasterizeSvg(svg, PRISMA_PNG_SCALE))

export const prismaPngBase64 = async (flow: PrismaFlowData) => blobToBase64(await prismaPngBlob(flow))

const README = (title: string, flow: PrismaFlowData, at: Date) => `PRISMA 2020 export bundle
${title}
Generated ${at.toISOString()} from the review's stored search and screening records.
Counts ${flow.complete ? 'are final' : 'are PROVISIONAL: screening was not complete'}.

prisma-flow.svg / prisma-flow.png   The PRISMA 2020 flow diagram (PNG at ${PRISMA_PNG_SCALE}x).
prisma-flow-diagram.docx            The diagram as a Word figure with caption and alt text.
prisma-numbers.csv                  Every box, its count and the step it comes from.
search-log.csv                      Every search: query, database, hits, records added, cap, failures, date.
prisma-2020-checklist.docx          The PRISMA 2020 checklist, resolved against the current draft.
prisma-flow.json                    The same counts as structured data.

Template: Page MJ, McKenzie JE, Bossuyt PM, et al. The PRISMA 2020 statement. BMJ 2021;372:n71.
`

/** Everything a supervisor needs to check the numbers, in one ZIP. Each server export also stores a snapshot of the counts. */
export async function buildPrismaBundle(reviewId: string, title: string, flow: PrismaFlowData): Promise<Blob> {
  const [svg, png] = [await prismaSvgBlob(flow), await prismaPngBlob(flow)]
  const pngBase64 = await blobToBase64(png)
  const [figure, numbers, log, checklist] = await Promise.all([
    prismaApi.figureDocx(reviewId, pngBase64),
    prismaApi.numbersCsv(reviewId),
    prismaApi.searchLogCsv(reviewId),
    prismaApi.checklistDocx(reviewId),
  ])
  const zip = new JSZip()
  zip.file('prisma-flow.svg', svg)
  zip.file('prisma-flow.png', png)
  zip.file('prisma-flow-diagram.docx', figure)
  zip.file('prisma-numbers.csv', numbers)
  zip.file('search-log.csv', log)
  zip.file('prisma-2020-checklist.docx', checklist)
  zip.file('prisma-flow.json', JSON.stringify(flow, null, 2))
  zip.file('README.txt', README(title, flow, new Date()))
  return zip.generateAsync({ type: 'blob' })
}
