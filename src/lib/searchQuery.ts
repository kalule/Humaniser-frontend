/**
 * Boolean search strings for the Systematic Review "Form Search Strings" step.
 *
 * A search is edited as concept groups: each group is a list of alternative terms joined by OR, and the groups are joined by
 * AND, e.g. (undergraduate* OR "university students") AND ("mobile learning" OR m-learning). That is the shape the AI drafts
 * and the shape OpenAlex and Scopus are sent verbatim (FetchPapersJob.IsAlreadyScopedBooleanQuery: at least two bracketed
 * groups joined by AND). Anything else (NOT, nesting, field tags) is edited as raw text instead.
 */

export interface ConceptGroup { terms: string[] }

export type ParseResult = { ok: true; groups: ConceptGroup[] } | { ok: false; reason: string }

/** Splits on a separator word at bracket depth 0 and outside quotes. */
function splitTopLevel(text: string, word: 'AND' | 'OR'): string[] {
  const parts: string[] = []
  let depth = 0, inQuote = false, start = 0
  const re = new RegExp(`^\\s${word}\\s`)
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"') inQuote = !inQuote
    else if (!inQuote && ch === '(') depth++
    else if (!inQuote && ch === ')') depth--
    else if (!inQuote && depth === 0 && re.test(text.slice(i, i + word.length + 2))) {
      parts.push(text.slice(start, i))
      start = i + word.length + 2
      i = start - 1
    }
  }
  parts.push(text.slice(start))
  return parts.map(p => p.trim())
}

const unquote = (t: string) => (t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t).trim()

export function parseQuery(text: string): ParseResult {
  const q = text.trim()
  if (!q) return { ok: true, groups: [] }
  if (/\bNOT\b/.test(q)) return { ok: false, reason: 'It uses NOT, which the concept editor does not support.' }
  if (/\[[^\]]*\]|\b[A-Z][A-Z-]{2,}\(/.test(q)) return { ok: false, reason: 'It uses database field tags.' }
  if (validateQuery(q).errors.length) return { ok: false, reason: 'Fix the errors below first.' }

  const groups: ConceptGroup[] = []
  for (const part of splitTopLevel(q, 'AND')) {
    let inner = part
    if (inner.startsWith('(') && inner.endsWith(')')) inner = inner.slice(1, -1).trim()
    if (/[()]/.test(inner.replace(/"[^"]*"/g, ''))) return { ok: false, reason: 'It nests brackets inside a concept.' }
    if (/\sAND\s/.test(inner.replace(/"[^"]*"/g, ''))) return { ok: false, reason: 'It mixes AND inside a concept.' }
    const terms = splitTopLevel(inner, 'OR').map(unquote).filter(Boolean)
    if (terms.length === 0) return { ok: false, reason: 'A concept is empty.' }
    groups.push({ terms })
  }
  return { ok: true, groups }
}

/** Quotes a term that is more than one word or has punctuation a database would split on; leaves a bare word or truncation alone. */
export function formatTerm(term: string): string {
  const t = term.trim().replace(/"/g, '')
  return /^[\p{L}\p{N}][\p{L}\p{N}*?'-]*$/u.test(t) ? t : `"${t}"`
}

export function buildQuery(groups: readonly ConceptGroup[]): string {
  const live = groups.map(g => g.terms.map(t => t.trim()).filter(Boolean)).filter(g => g.length > 0)
  if (live.length === 0) return ''
  if (live.length === 1 && live[0].length === 1) return formatTerm(live[0][0])
  // Every group is bracketed once there are two or more, so OpenAlex and Scopus receive the query exactly as written.
  return live.map(terms => `(${terms.map(formatTerm).join(' OR ')})`).join(' AND ')
}

export interface QueryCheck { errors: string[]; warnings: string[] }

export function validateQuery(text: string): QueryCheck {
  const q = text.trim()
  const errors: string[] = []
  const warnings: string[] = []
  if (!q) return { errors: ['The search is empty.'], warnings }

  const quotes = (q.match(/"/g) ?? []).length
  if (quotes % 2) errors.push('A quotation mark is not closed.')
  const bare = q.replace(/"[^"]*"/g, '""')
  let depth = 0, balanced = true
  for (const ch of bare) {
    if (ch === '(') depth++
    else if (ch === ')') depth--
    if (depth < 0) { balanced = false; break }
  }
  if (!balanced || depth !== 0) errors.push('The brackets do not match.')
  if (/\(\s*\)/.test(bare)) errors.push('There is an empty pair of brackets.')
  if (/^\s*(AND|OR|NOT)\b|\b(AND|OR|NOT)\s*$/.test(bare)) errors.push('The search starts or ends with AND, OR or NOT.')
  if (/\b(AND|OR|NOT)\s+(AND|OR)\b/.test(bare) || /\(\s*(AND|OR)\b|\b(AND|OR|NOT)\s*\)/.test(bare)) errors.push('Two operators are next to each other, or one has nothing beside it.')
  if (errors.length) return { errors, warnings }

  if (/\b(and|or)\b/.test(bare)) warnings.push('Lowercase "and" or "or" is read as an ordinary word. Write AND or OR in capitals.')
  if (!/\bAND\b/.test(bare)) warnings.push('This search has one concept only, so it will return a broad, mostly irrelevant set. Add a second concept.')
  // An unquoted multi-word term: two plain words side by side with no operator between them, outside quotes.
  const unquoted = bare.split(/\b(?:AND|OR|NOT)\b|[()]/).map(s => s.trim()).filter(s => /\s/.test(s) && !/^""$/.test(s))
  if (unquoted.length) warnings.push(`Put multi-word terms in quotes so every database reads them as a phrase: ${unquoted.slice(0, 3).map(s => `"${s}"`).join(', ')}.`)
  if (q.length > 1500) warnings.push('This search is very long. Some databases cut long queries short.')
  return { errors, warnings }
}

/** Mirrors FetchPapersJob.IsAlreadyScopedBooleanQuery: OpenAlex and Scopus get the query verbatim only in this shape. */
export const isScopedBoolean = (q: string) => (q.match(/\([^()]*\)/g) ?? []).length >= 2 && /\bAND\b/i.test(q)

/** How each database actually reads this search. Plain statements of what the fetch does today. */
export function databaseNote(source: string, query: string): string {
  const scoped = isScopedBoolean(query)
  switch (source) {
    case 'PubMed':
      return 'Translated into PubMed syntax: every term is searched in titles and abstracts ([tiab]). Truncation needs at least four letters before the *. Every matching record is fetched.'
    case 'OpenAlex':
      return 'Searched in titles and abstracts with AND, OR and NOT. Truncation (*) is dropped because OpenAlex already matches word endings. Every matching record is fetched.'
    case 'Semantic Scholar':
      return 'Searched with AND, OR and NOT using its bulk search, which reads Boolean syntax. Proximity (NEAR) cannot be searched there. Every matching record is fetched.'
    case 'EconBiz':
      return 'Economics and business literature, including working papers (RePEc, SSRN, World Bank, IMF). Searched as written, with truncation. Every matching record is fetched.'
    case 'CORE':
      return 'Open-access research outputs, theses and reports from repositories. Each term is searched in titles and abstracts. Every matching record is fetched.'
    case 'Scopus':
      return scoped ? 'Searched as written. One request is made, so a very broad search may not be fetched in full; the search log says so.' : 'Not in concept form; unquoted multi-word terms are read as "either word".'
    case 'arXiv':
      return 'Searches preprint titles and abstracts. Preprints are not peer reviewed. One request is made; the search log says if it was full.'
    case 'ClinicalTrials.gov':
      return 'Searches trial registrations, not published papers. One request is made; the search log says if it was full.'
    default:
      return 'Searched with the text as written.'
  }
}

/**
 * Names each concept group after the criterion its terms come from (a term matching one of the criterion's Include items or
 * appearing in its name or description), so a student sees "Population: any of these terms" rather than "Concept 1".
 */
export function labelGroups(groups: readonly ConceptGroup[], criteria: readonly { type: string; name: string; description: string; include: string | null }[]): string[] {
  const used = new Set<number>()
  return groups.map((g, i) => {
    const words = g.terms.map(t => t.toLowerCase().replace(/[*?"]/g, '').trim()).filter(t => t.length >= 3)
    const idx = criteria.findIndex((c, k) => {
      if (used.has(k)) return false
      const text = `${c.name} ${c.description} ${c.include ?? ''}`.toLowerCase()
      return words.some(w => text.includes(w))
    })
    if (idx < 0) return `Concept ${i + 1}`
    used.add(idx)
    const c = criteria[idx]
    return c.type === 'Custom' ? c.name : c.type === 'StudyDesign' ? 'Study design' : c.type
  })
}

/** A search's state in words, for its summary row: never colour alone. */
export function searchStatus(item: { queryText: string; isUserEdited: boolean }): { label: string; tone: 'error' | 'muted' | 'ok' } {
  if (!item.queryText.trim()) return { label: 'Empty', tone: 'muted' }
  if (validateQuery(item.queryText).errors.length) return { label: 'Needs fixing', tone: 'error' }
  return { label: item.isUserEdited ? 'Edited by you' : 'AI draft', tone: 'ok' }
}
