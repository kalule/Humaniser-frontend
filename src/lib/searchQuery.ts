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

/** Per-search limits (FetchPapersJob) and review-wide raw record cap. */
export const MIN_RECORDS_PER_SEARCH = 50
export const RECORDS_PER_SEARCH = 150
export const MAX_RECORDS_PER_SEARCH = 250
export const MAX_TOTAL_RECORDS = 450

export function clampPerSearchCap(value: number | undefined | null): number {
  if (value == null || Number.isNaN(value)) return RECORDS_PER_SEARCH
  return Math.min(MAX_RECORDS_PER_SEARCH, Math.max(MIN_RECORDS_PER_SEARCH, Math.round(value)))
}

export function effectiveSearchCaps(strings: readonly { id: string; queryText: string; maxResults?: number }[]) {
  const runnable = strings.filter(s => s.queryText.trim())
  const configured = new Map<string, number>()
  let totalConfigured = 0
  for (const s of runnable) {
    const cap = clampPerSearchCap(s.maxResults)
    configured.set(s.id, cap)
    totalConfigured += cap
  }
  const isSplit = runnable.length > 0 && totalConfigured > MAX_TOTAL_RECORDS
  const evenCap = runnable.length > 0 ? Math.max(1, Math.floor(MAX_TOTAL_RECORDS / runnable.length)) : RECORDS_PER_SEARCH
  const perString = new Map<string, number>()
  for (const s of runnable) {
    perString.set(s.id, isSplit ? evenCap : (configured.get(s.id) ?? RECORDS_PER_SEARCH))
  }
  return {
    perString,
    isSplit,
    evenCap,
    totalConfigured,
    effectiveMax: Math.min(MAX_TOTAL_RECORDS, totalConfigured),
    runnableCount: runnable.length,
  }
}

/** How each database actually reads this search. Plain statements of what the fetch does today. */
export function databaseNote(source: string, query: string): string {
  const scoped = isScopedBoolean(query)
  switch (source) {
    case 'PubMed':
      return 'Searched as written, with PubMed adding its own subject (MeSH) mappings. Only records from 2010 onward are returned.'
    case 'OpenAlex':
      return scoped
        ? 'Searched as written; truncation (*) is dropped because OpenAlex already matches word endings. Only records from 2010 onward are returned.'
        : 'Not in concept form, so OpenAlex keeps only its longest words and requires all of them. Use two or more concepts to search it as written.'
    case 'Scopus':
      return scoped ? 'Searched as written.' : 'Not in concept form; unquoted multi-word terms are read as "either word".'
    case 'Semantic Scholar':
      return 'Searched as written, with AND, OR and NOT. Proximity (NEAR) cannot be searched there. The most-cited matches are taken first.'
    case 'arXiv':
      return 'Searches preprint titles and abstracts. Preprints are not peer reviewed.'
    case 'ClinicalTrials.gov':
      return 'Searches trial registrations, not published papers.'
    default:
      return 'Searched with the text as written.'
  }
}

export function volumeEstimate(searches: number, databases: number, strings?: readonly { id: string; queryText: string; maxResults?: number }[]) {
  if (strings && strings.length > 0) {
    const caps = effectiveSearchCaps(strings)
    return { searches, databases, maxRecords: caps.effectiveMax }
  }
  return { searches, databases, maxRecords: Math.min(MAX_TOTAL_RECORDS, searches * RECORDS_PER_SEARCH) }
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
