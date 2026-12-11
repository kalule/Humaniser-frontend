import type { FormatStyle } from '../types/citation'
import { renderCslDocument, type CslCitation, type CslSource } from './csl/render'
import type { HarvardVariant } from './csl/variants'
import { citedAuthors, shortCite, type AuthorDetail } from './literatureReview'

// One renderer for {{cite:<id>}} (parenthetical) and {{cite:n:<id>}} (narrative) tokens in drafted text, for every studio screen
// (Literature Review draft and section history, Research Paper writing). Clusters are rendered by the same CSL engine and style
// files as the editor and the Word/PDF export, so the screen shows what the export prints (review 398a5e8f, A1/A2/A4).

/** A source as the studios hold it. Only the fields CSL needs. */
export interface CiteSource {
  id: string; title: string; authors: string | null; year: number | null
  journal?: string | null; doi?: string | null; volume?: string | null; issue?: string | null; pages?: string | null
  authorDetails?: readonly AuthorDetail[] | null
}

/** One part of a rendered citation: a source's own label (a clickable chip), the text between labels, or a label for several sources. */
export type CitePiece =
  | { kind: 'text'; text: string }
  | { kind: 'source'; sourceId: string; text: string }
  | { kind: 'group'; sourceIds: string[]; text: string }

export type CiteSegment =
  | { kind: 'text'; text: string }
  /** One bracket (or one narrative citation). unknownIds: tokens in the cluster that name no source of this document. */
  | { kind: 'cite'; narrative: boolean; sourceIds: string[]; unknownIds: string[]; label: string; pieces: CitePiece[] }

interface RawCluster { start: number; end: number; narrative: boolean; ids: string[] }

const TOKEN = /\{\{cite:([^}]+)\}\}/g
// Between two parenthetical tokens, nothing, white space, ";", "," or "and" means one bracket (the server's rule, LitReviewStyle).
const GLUE = /^[ \t]*(?:;|,|,?[ \t]*and)?[ \t]*$/i
const NUMERIC: ReadonlySet<FormatStyle> = new Set(['ieee', 'vancouver'])

/** The review's stored style ("harvard", "apa7", "APA", "Vancouver") as a bundled CSL style. Unknown styles fall back to Harvard. */
export function citationStyleOf(style: string | null | undefined): FormatStyle {
  const s = (style ?? '').trim().toLowerCase().replace(/[\s_-]/g, '')
  if (s === 'apa' || s === 'apa7') return 'apa7'
  if (s === 'ieee' || s === 'mla' || s === 'chicago' || s === 'vancouver' || s === 'harvard') return s
  if (s === 'chicagoauthordate') return 'chicago'
  if (s === 'nlm') return 'vancouver'
  return 'harvard'
}

/** The citation clusters of one text, in order. Narrative tokens are never grouped; an "unknown:" token is kept as an unknown id. */
export function parseCiteClusters(text: string): RawCluster[] {
  const clusters: RawCluster[] = []
  for (const m of text.matchAll(TOKEN)) {
    const value = m[1].trim()
    const narrative = value.startsWith('n:')
    const id = narrative ? value.slice(2) : value
    const start = m.index!, end = start + m[0].length
    const previous = clusters.at(-1)
    if (!narrative && previous && !previous.narrative && GLUE.test(text.slice(previous.end, start))) {
      previous.end = end
      if (!previous.ids.includes(id)) previous.ids.push(id)
    } else clusters.push({ start, end, narrative, ids: [id] })
  }
  return clusters
}

const isUnknownToken = (id: string) => id.startsWith('unknown:')
const signature = (narrative: boolean, ids: readonly string[]) => (narrative ? 'n|' : 'p|') + ids.join(',')

function toCsl(source: CiteSource): CslSource {
  return {
    id: source.id, title: source.title?.trim() || '[untitled]', authors: source.authors,
    authorDetails: source.authorDetails?.map(a => ({ family: a.family ?? null, given: a.given ?? null, name: a.literal ?? null })),
    year: source.year, venue: source.journal ?? null, doi: source.doi ?? null,
    volume: source.volume ?? null, issue: source.issue ?? null, pages: source.pages ?? null,
  }
}

/** Where `needle` sits in `label` from `from`, at word boundaries so "1" is never found inside "11". */
function findLabel(label: string, needle: string, from: number): number {
  for (let at = label.indexOf(needle, from); at >= 0; at = label.indexOf(needle, at + 1)) {
    const before = label[at - 1], after = label[at + needle.length]
    if ((!before || !/[\p{L}\p{N}]/u.test(before) || !/^[\p{L}\p{N}]/u.test(needle))
      && (!after || !/[\p{L}\p{N}]/u.test(after) || !/[\p{L}\p{N}]$/u.test(needle))) return at
  }
  return -1
}

/**
 * The bracket split into one chip per source, using each source's own label ("Smith, 2019" in "(Jones, 2018; Smith, 2019)"). When
 * the style merges labels ("Smith, 2019, 2020"; "[1]–[3]") the bracket stays one chip that names every source in it.
 */
function splitPieces(label: string, ids: readonly string[], single: ReadonlyMap<string, string>): CitePiece[] {
  if (ids.length === 1) {
    // "(Thusi, 2023)": the brackets are punctuation and the chip is the citation inside them. "Thusi (2023)" and "[1]" stay whole.
    const inner = /^\((.*\p{L}.*)\)$/su.exec(label)
    return inner ? [{ kind: 'text', text: '(' }, { kind: 'source', sourceId: ids[0], text: inner[1] }, { kind: 'text', text: ')' }]
      : [{ kind: 'source', sourceId: ids[0], text: label }]
  }
  const whole: CitePiece[] = [{ kind: 'group', sourceIds: [...ids], text: label }]
  const found: { id: string; at: number; text: string }[] = []
  const missing: string[] = []
  for (const id of ids) {
    const own = single.get(id)
    const inner = own?.replace(/^[([]/, '').replace(/[)\]]$/, '')
    let at = own ? findLabel(label, own, 0) : -1, text = own ?? ''
    if (at < 0 && inner) { at = findLabel(label, inner, 0); text = inner }
    if (at < 0 || found.some(f => at < f.at + f.text.length && f.at < at + text.length)) missing.push(id)
    else found.push({ id, at, text })
  }
  if (found.length === 0) return whole
  found.sort((a, b) => a.at - b.at)
  const pieces: CitePiece[] = []
  let cursor = 0, placed = missing.length === 0
  const gap = (text: string) => {
    if (!text) return
    // A merged label ("Smith, 2020, 2022": the 2022 work shares the 2020 work's author) is a chip for the sources not found alone.
    const core = /^([\s;,–()[\]-]*)(.*?)([\s;,–()[\]-]*)$/su.exec(text)!
    if (!placed && /[\p{L}\p{N}]/u.test(core[2])) {
      if (core[1]) pieces.push({ kind: 'text', text: core[1] })
      pieces.push({ kind: 'group', sourceIds: missing, text: core[2] })
      if (core[3]) pieces.push({ kind: 'text', text: core[3] })
      placed = true
    } else pieces.push({ kind: 'text', text })
  }
  for (const f of found) {
    gap(label.slice(cursor, f.at))
    pieces.push({ kind: 'source', sourceId: f.id, text: f.text })
    cursor = f.at + f.text.length
  }
  gap(label.slice(cursor))
  // A range ("[1]–[4]") leaves the middle sources nowhere to sit: one chip for the whole bracket instead.
  return placed ? pieces : whole
}

export interface CiteRenderer {
  readonly style: FormatStyle
  /** The text as plain text and citation segments. Numbers (numeric styles) are the document's, by first appearance. */
  segments(text: string): CiteSegment[]
  /** The text with every citation written out, for history and copies. */
  plain(text: string): string
}

/**
 * A renderer for one document. `documentTexts` are its sections in reading order: numeric styles number sources by first appearance
 * across all of them (as the export does, LiteratureReviewStudioService.AssembleAsync), and author-date styles disambiguate across
 * the whole document. Text passed to segments() later need not be one of them (a sentence, an earlier version of a section).
 */
export function createCiteRenderer(documentTexts: readonly string[], sources: readonly CiteSource[], styleName: string | null | undefined,
  variant?: HarvardVariant): CiteRenderer {
  const style = citationStyleOf(styleName)
  const byId = new Map<string, CiteSource>()
  for (const s of sources) if (s?.id && !byId.has(s.id)) byId.set(s.id, s)
  const docClusters = documentTexts.flatMap(t => parseCiteClusters(t ?? ''))
    .map(c => ({ narrative: c.narrative, ids: c.ids.filter(id => byId.has(id)) })).filter(c => c.ids.length > 0)

  const labels = new Map<string, string>()
  const single = new Map<string, string>()
  let failed = false
  let firstSeen: string[] = []

  const render = (clusters: { narrative: boolean; ids: string[] }[]) => {
    labels.clear(); single.clear()
    firstSeen = [...new Set(clusters.flatMap(c => c.ids))]
    if (clusters.length === 0) return
    try {
      const cited = firstSeen.map(id => byId.get(id)!)
      const csl: CslCitation[] = clusters.map((c, i) => ({ id: `c${i}`, narrative: c.narrative, items: c.ids.map(sourceId => ({ sourceId })) }))
      // Each source alone, after the document's own citations (so numbering is unchanged): the label a chip shows inside a bracket.
      firstSeen.forEach(id => csl.push({ id: `one:${id}`, items: [{ sourceId: id }] }))
      const doc = renderCslDocument(cited.map(toCsl), csl, style, [], 'text', variant)
      clusters.forEach((c, i) => { const l = doc.citations.get(`c${i}`); if (l) labels.set(signature(c.narrative, c.ids), l) })
      firstSeen.forEach(id => { const l = doc.citations.get(`one:${id}`); if (l) single.set(id, l) })
      failed = false
    } catch {
      // A record CSL cannot read: fall back to plain author-year (or first-appearance numbers) rather than hide the citation.
      failed = true
    }
  }
  render(docClusters)

  const fallback = (narrative: boolean, ids: string[]): string => {
    if (NUMERIC.has(style)) {
      const nums = ids.map(id => { let n = firstSeen.indexOf(id); if (n < 0) { firstSeen.push(id); n = firstSeen.length - 1 } return n + 1 })
      return `[${nums.sort((a, b) => a - b).join(', ')}]`
    }
    const short = (id: string, n = false) => { const s = byId.get(id); return shortCite(s && { ...s, authors: s.authors ?? '' }, n) }
    if (narrative) return short(ids[0], true)
    return `(${ids.map(id => short(id)).join('; ')})`
  }
  const fallbackSingle = (id: string) => fallback(false, [id])

  const labelOf = (narrative: boolean, ids: string[]): string => {
    const key = signature(narrative, ids)
    let label = labels.get(key)
    if (label === undefined && !failed) {
      // Not in the document as loaded (an earlier version, a sentence regrouped): render once more with it appended.
      render([...docClusters, { narrative, ids }])
      label = labels.get(key)
    }
    const base = label ?? fallback(narrative, ids)
    // A numeric style has no narrative form of its own, and "[38] report that" makes a number the subject of the sentence: IEEE and
    // Vancouver name the authors before the number ("Rossi et al. [38] report"), as the export does (EssayCslCompiler.CompileAsync).
    const who = narrative && NUMERIC.has(style) && ids.length === 1 ? citedAuthors(byId.get(ids[0])) : null
    return who ? `${who} ${base}` : base
  }

  const segments = (text: string): CiteSegment[] => {
    const out: CiteSegment[] = []
    let cursor = 0
    for (const c of parseCiteClusters(text ?? '')) {
      let before = text.slice(cursor, c.start)
      // "anxiety{{cite:a}}" still reads "anxiety (Smith, 2019)".
      if (before && /[\p{L}\p{N}]$/u.test(before)) before += ' '
      if (before) out.push({ kind: 'text', text: before })
      const known = c.ids.filter(id => !isUnknownToken(id) && byId.has(id))
      const unknownIds = c.ids.filter(id => !known.includes(id)).map(id => isUnknownToken(id) ? id.slice('unknown:'.length) : id)
      if (known.length === 0) {
        out.push({ kind: 'cite', narrative: c.narrative, sourceIds: [], unknownIds, label: '', pieces: [] })
      } else {
        const label = labelOf(c.narrative, known)
        const own = new Map(known.map(id => [id, single.get(id) ?? (failed ? fallbackSingle(id) : '')] as const).filter(([, l]) => l))
        out.push({ kind: 'cite', narrative: c.narrative, sourceIds: known, unknownIds, label, pieces: splitPieces(label, known, own) })
      }
      cursor = c.end
    }
    if (cursor < (text ?? '').length) out.push({ kind: 'text', text: text.slice(cursor) })
    return out
  }

  const plain = (text: string): string => segments(text).map(s => s.kind === 'text' ? s.text
    : [s.label, ...s.unknownIds.map(id => `[source not in this review: ${id}]`)].filter(Boolean).join(' ')).join('')

  return { style, segments, plain }
}
