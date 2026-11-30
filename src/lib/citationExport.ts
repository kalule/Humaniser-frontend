import type { CitationDto, FormatStyle } from '../types/citation'
import { citationRecordSource, type CitationMetadata } from './csl/citationRecord'
import { renderCslDocument } from './csl/render'
import type { HarvardVariant } from './csl/variants'

const fullName = (a: CitationMetadata['authors'][number]) => [a.firstName, a.middleInitial].filter(Boolean).join(' ')
const typeOf = (itemType: string) => itemType.trim().toLowerCase().replace(/[\s_-]/g, '')

/** The bibliography text for saved records, via the one shared CSL formatter. */
export function bibliographyEntries(records: readonly CitationDto[], style: FormatStyle, variant?: HarvardVariant): string[] {
  if (!records.length) return []
  const sources = records.map(r => citationRecordSource(r, `library:${r.id}`))
  const rendered = renderCslDocument(sources, [], style, sources.map(s => s.id), 'text', variant)
  const byId = new Map(rendered.bibliography.map(e => [e.sourceId, e.text]))
  return sources.map(s => byId.get(s.id) ?? '')
}

export function bibliographyText(records: readonly CitationDto[], style: FormatStyle, variant?: HarvardVariant): string {
  return bibliographyEntries(records, style, variant).join('\n\n')
}

const bibType = (t: string) => {
  const k = typeOf(t)
  if (k === 'book') return 'book'
  if (k.includes('chapter')) return 'incollection'
  if (k.includes('conference')) return 'inproceedings'
  if (k === 'thesis' || k === 'dissertation') return 'phdthesis'
  if (k === 'report') return 'techreport'
  if (k === 'webpage' || k === 'website') return 'misc'
  return 'article'
}
const bibEscape = (v: string) => v.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()
const present = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== ''

export function toBibTex(records: readonly CitationMetadata[]): string {
  const used = new Set<string>()
  return records.map(r => {
    const first = r.authors[0]?.lastName ?? 'anon'
    const word = r.title.match(/[A-Za-z]{4,}/)?.[0] ?? 'ref'
    const base = `${first}${r.publicationYear ?? 'nd'}${word}`.replace(/[^A-Za-z0-9]/g, '')
    let key = base
    for (let n = 2; used.has(key); n++) key = `${base}${n}`
    used.add(key)
    const type = bibType(r.itemType)
    const fields: [string, string | number | null | undefined][] = [
      ['author', r.authors.map(a => `${a.lastName}, ${fullName(a)}`.replace(/, $/, '')).join(' and ') || null],
      ['title', r.title], ['year', r.publicationYear],
      [type === 'article' ? 'journal' : 'booktitle', r.journalName],
      ['volume', r.volume], ['number', r.issue], ['pages', r.pages?.replace(/[–—-]+/g, '--')],
      ['publisher', r.publisher], ['edition', r.edition], ['doi', r.doi], ['url', r.url],
    ]
    const body = fields.filter(([, v]) => present(v)).map(([k, v]) => `  ${k} = {${bibEscape(String(v))}}`).join(',\n')
    return `@${type}{${key},\n${body}\n}`
  }).join('\n\n')
}

const risType = (t: string) => {
  const k = typeOf(t)
  if (k === 'book') return 'BOOK'
  if (k.includes('chapter')) return 'CHAP'
  if (k.includes('conference')) return 'CONF'
  if (k === 'thesis' || k === 'dissertation') return 'THES'
  if (k === 'report') return 'RPRT'
  if (k === 'webpage' || k === 'website') return 'ELEC'
  return 'JOUR'
}

export function toRis(records: readonly CitationMetadata[]): string {
  return records.map(r => {
    const [sp, ep] = (r.pages ?? '').split(/[–—-]+/).map(x => x.trim())
    const lines: [string, string | number | null | undefined][] = [
      ['TY', risType(r.itemType)],
      ...r.authors.map(a => ['AU', `${a.lastName}, ${fullName(a)}`.replace(/, $/, '')] as [string, string]),
      ['TI', r.title], ['PY', r.publicationYear], ['JO', r.journalName], ['VL', r.volume], ['IS', r.issue],
      ['SP', sp], ['EP', ep], ['PB', r.publisher], ['ET', r.edition], ['DO', r.doi], ['UR', r.url],
    ]
    return lines.filter(([, v]) => present(v)).map(([k, v]) => `${k}  - ${String(v).replace(/\s+/g, ' ').trim()}`)
      .concat('ER  - ').join('\r\n')
  }).join('\r\n\r\n') + '\r\n'
}

export function downloadText(text: string, filename: string, mime = 'text/plain;charset=utf-8'): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  try {
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click()
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000) }
}
