import type { FormatStyle } from '../../types/citation'
import { citationRecordSource } from '../csl/citationRecord'
import { renderCslDocument } from '../csl/render'
import { toBibTex, toRis } from '../citationExport'
import { enrichPaperMetadata, type EnrichmentSources, type Paper } from './canonicalPaper'
import { formatReference, paperToCitationMetadata, type FormattedReference } from './formatPaper'

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export interface ReferenceList { entries: FormattedReference[]; text: string; html: string }

/**
 * One reference list for several papers. Author-date styles list alphabetically, as a bibliography does.
 * Numbered styles keep the order given and number the entries 1..n, rather than every entry being "[1]".
 */
export function formatReferenceList(papers: readonly Paper[], style: FormatStyle): ReferenceList {
  let entries: FormattedReference[]
  if (style === 'ieee' || style === 'vancouver') {
    const sources = papers.map((p, i) => citationRecordSource(paperToCitationMetadata(p), `p${i}`))
    const byId = new Map(renderCslDocument(sources, [], style, sources.map(s => s.id)).bibliography.map(e => [e.sourceId, e.text]))
    entries = sources.flatMap(s => { const text = byId.get(s.id); return text ? [{ text, html: escapeHtml(text) }] : [] })
  } else {
    entries = papers.flatMap(p => formatReference(p, style) ?? []).sort((a, b) => a.text.localeCompare(b.text, 'en', { sensitivity: 'base' }))
  }
  return { entries, text: entries.map(e => e.text).join('\n\n'), html: entries.map(e => `<p>${e.html}</p>`).join('') }
}

export const papersToBibTex = (papers: readonly Paper[]) => toBibTex(papers.map(p => paperToCitationMetadata(p)))
export const papersToRis = (papers: readonly Paper[]) => toRis(papers.map(p => paperToCitationMetadata(p)))

/** Enriches papers a few at a time, so selecting twenty does not fire twenty lookups at once. Order is kept. */
export async function enrichPapers(
  papers: readonly { paper: Paper; workId?: string }[], sources: EnrichmentSources,
  onProgress?: (done: number, total: number) => void, concurrency = 4,
): Promise<Paper[]> {
  const out = papers.map(p => p.paper)
  let next = 0; let done = 0
  const worker = async () => {
    while (next < papers.length) {
      const i = next++
      out[i] = await enrichPaperMetadata(papers[i].paper, sources, papers[i].workId)
      onProgress?.(++done, papers.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, papers.length) }, worker))
  return out
}
