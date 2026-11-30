import type { CitationAuthor, SaveCitationRequest } from '../types/citation'
import type { ResearchDocument } from '../types/webLibrary'

export type ImportedReference = Pick<SaveCitationRequest, 'itemType' | 'authors' | 'title' | 'publicationYear' | 'journalName' | 'volume' | 'issue' | 'pages' | 'doi' | 'url' | 'publisher' | 'edition'>

const blank = (): ImportedReference => ({ itemType: 'journal', authors: [], title: '', publicationYear: null, journalName: null, volume: null, issue: null, pages: null, doi: null, url: null, publisher: null, edition: null })

/** "Smith, Jane A." or "Jane A. Smith". Nothing is guessed beyond the comma convention. */
const NAME_PARTICLES = new Set(['van', 'von', 'der', 'den', 'de', 'del', 'della', 'di', 'da', 'du', 'la', 'le', 'ter', 'ten', 'bin', 'al', 'el', 'dos', 'das'])

export function parseAuthorName(raw: string): CitationAuthor | null {
  const name = raw.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()
  if (!name) return null
  let family: string, given: string
  if (name.includes(',')) { const i = name.indexOf(','); family = name.slice(0, i).trim(); given = name.slice(i + 1).trim() }
  else {
    // Without a comma the surname is the last word plus any lower-case particles before it (van der Berg, de la Cruz).
    const parts = name.split(' ')
    let at = parts.length - 1
    while (at > 1 && NAME_PARTICLES.has(parts[at - 1].toLowerCase())) at--
    family = parts.slice(at).join(' '); given = parts.slice(0, at).join(' ')
  }
  const [firstName = '', ...rest] = given.split(' ').filter(Boolean)
  return { firstName, middleInitial: rest.join(' '), lastName: family }
}

const year = (v?: string | null) => { const m = v ? /\d{4}/.exec(v) : null; return m ? Number(m[0]) : null }
const cleanPages = (v?: string | null) => v ? v.replace(/\s*[-–—]+\s*/g, '–').trim() || null : null
const bibItemType = (t: string) => ({ book: 'book', incollection: 'chapter', inbook: 'chapter', inproceedings: 'conference', conference: 'conference',
  phdthesis: 'thesis', mastersthesis: 'thesis', techreport: 'report', misc: 'website' } as Record<string, string>)[t.toLowerCase()] ?? 'journal'

/** Parses @type{key, field = {value}, ...} entries. Unknown fields are ignored; missing fields stay null. */
export function parseBibTex(text: string): ImportedReference[] {
  const out: ImportedReference[] = []
  const start = /@(\w+)\s*\{/g
  let m: RegExpExecArray | null
  while ((m = start.exec(text))) {
    const type = m[1].toLowerCase()
    let depth = 1, i = start.lastIndex
    while (i < text.length && depth > 0) { if (text[i] === '{') depth++; else if (text[i] === '}') depth--; i++ }
    const body = text.slice(start.lastIndex, i - 1)
    start.lastIndex = i
    if (['comment', 'string', 'preamble'].includes(type)) continue
    const fields: Record<string, string> = {}
    const re = /(\w+)\s*=\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|"([^"]*)"|(\w+))/g
    let f: RegExpExecArray | null
    while ((f = re.exec(body))) fields[f[1].toLowerCase()] = (f[2] ?? f[3] ?? f[4] ?? '').replace(/\s+/g, ' ').trim()
    if (!fields.title) continue
    const ref = blank()
    ref.itemType = bibItemType(type)
    ref.title = fields.title.replace(/[{}]/g, '')
    ref.authors = (fields.author ?? '').split(/\s+and\s+/i).map(parseAuthorName).filter((a): a is CitationAuthor => !!a)
    ref.publicationYear = year(fields.year ?? fields.date)
    ref.journalName = fields.journal || fields.booktitle || null
    ref.volume = fields.volume || null; ref.issue = fields.number || null; ref.pages = cleanPages(fields.pages)
    ref.doi = fields.doi || null; ref.url = fields.url || null; ref.publisher = fields.publisher || null
    ref.edition = fields.edition || null
    out.push(ref)
  }
  return out
}

const risItemType = (t: string) => ({ BOOK: 'book', CHAP: 'chapter', CONF: 'conference', CPAPER: 'conference', THES: 'thesis', RPRT: 'report', ELEC: 'website' } as Record<string, string>)[t] ?? 'journal'

export function parseRis(text: string): ImportedReference[] {
  const out: ImportedReference[] = []
  let cur: ImportedReference | null = null
  let sp: string | null = null, ep: string | null = null
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const m = /^([A-Z][A-Z0-9])\s{2}-\s?(.*)$/.exec(line)
    if (!m) continue
    const [, tag, raw] = m; const v = raw.trim()
    if (tag === 'TY') { cur = blank(); cur.itemType = risItemType(v); sp = ep = null; continue }
    if (!cur) continue
    if (tag === 'ER') { if (sp) cur.pages = ep ? `${sp}–${ep}` : sp; if (cur.title) out.push(cur); cur = null; continue }
    if (tag === 'AU' || tag === 'A1') { const a = parseAuthorName(v); if (a) cur.authors.push(a) }
    else if (tag === 'TI' || tag === 'T1') cur.title = v
    else if (tag === 'PY' || tag === 'Y1' || tag === 'DA') cur.publicationYear ??= year(v)
    else if (tag === 'JO' || tag === 'JF' || tag === 'T2' || tag === 'JA') cur.journalName ??= v
    else if (tag === 'VL') cur.volume = v
    else if (tag === 'IS') cur.issue = v
    else if (tag === 'SP') sp = v
    else if (tag === 'EP') ep = v
    else if (tag === 'PB') cur.publisher = v
    else if (tag === 'ET') cur.edition = v
    else if (tag === 'DO') cur.doi = v
    else if (tag === 'UR') cur.url = v
  }
  return out
}

export function parseReferenceFile(filename: string, text: string): ImportedReference[] {
  return /\.ris$/i.test(filename) ? parseRis(text) : parseBibTex(text)
}

/** Research Library paper to a reference draft. Fields the paper does not carry stay empty. */
const docItemType = (t: string) => { const k = t.toLowerCase(); return k.includes('chapter') ? 'chapter' : k.includes('book') ? 'book' : k.includes('conference') ? 'conference' : k.includes('thesis') ? 'thesis' : k.includes('report') ? 'report' : 'journal' }

export function researchDocToDraft(d: ResearchDocument): ImportedReference {
  return { itemType: docItemType(d.docType), title: d.title, authors: d.authors.map(parseAuthorName).filter((a): a is CitationAuthor => !!a),
    publicationYear: d.year ?? null, journalName: d.journal ?? null, volume: null, issue: null, pages: null, doi: d.doi ?? null, url: null, publisher: null }
}

