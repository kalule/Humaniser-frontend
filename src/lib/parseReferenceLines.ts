export type ReferenceKind = 'doi' | 'url' | 'reference'

export interface RecognisedLine { line: string; kind: ReferenceKind; /** 1-based line number in the pasted text. */ index: number }
export interface UnrecognisedLine { line: string; /** 1-based line number in the pasted text. */ index: number }
export interface ParsedReferences { recognised: RecognisedLine[]; unrecognised: UnrecognisedLine[] }

const DOI_RE = /^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)?10\.\d{4,9}\/\S+$/i
const URL_RE = /^https?:\/\/\S+$/i
const YEAR_RE = /\b(?:1[5-9]|20)\d{2}[a-z]?\b/
const LIST_MARKER_RE = /^\s*(?:\d+[.)]|[-*•])\s+/

function classify(line: string): ReferenceKind | null {
  if (DOI_RE.test(line)) return 'doi'
  if (URL_RE.test(line)) return 'url'
  // A reference string: long enough to hold authors + title and carrying a year.
  if (line.length >= 25 && /[A-Za-z]{3}/.test(line) && YEAR_RE.test(line)) return 'reference'
  return null
}

/**
 * Parses pasted text one entry per line. Blank lines are skipped (but still counted for line numbers).
 * Never throws and never drops a non-blank line: each one is either recognised or listed as unrecognised.
 */
export function parseReferenceLines(text: string): ParsedReferences {
  const out: ParsedReferences = { recognised: [], unrecognised: [] }
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(LIST_MARKER_RE, '').trim()
    if (!line) return
    const kind = classify(line)
    if (kind) out.recognised.push({ line, kind, index: i + 1 })
    else out.unrecognised.push({ line, index: i + 1 })
  })
  return out
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** "3 recognised (2 DOIs, 1 URL), 1 line not recognised" — empty string when nothing was pasted. */
export function summariseParsed(p: ParsedReferences): string {
  const total = p.recognised.length + p.unrecognised.length
  if (total === 0) return ''
  const parts: string[] = []
  if (p.recognised.length > 0) {
    const by = (k: ReferenceKind) => p.recognised.filter(r => r.kind === k).length
    const detail = [
      by('doi') ? plural(by('doi'), 'DOI') : '',
      by('url') ? plural(by('url'), 'URL') : '',
      by('reference') ? plural(by('reference'), 'reference') : '',
    ].filter(Boolean).join(', ')
    parts.push(`${p.recognised.length} recognised (${detail})`)
  }
  if (p.unrecognised.length > 0) {
    parts.push(`${plural(p.unrecognised.length, 'line')} not recognised`)
  }
  return parts.join(', ')
}
