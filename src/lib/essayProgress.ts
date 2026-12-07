/**
 * Stage names the essay preparation stream reports, as "name" or "name:detail" (a count). The research step takes about two minutes, so
 * each stage says what is happening and, where the backend knows it, how much: nothing is invented here.
 */
const STEPS = ['planning-question', 'searching-sources', 'assessing-evidence', 'searching-gaps', 'building-outline'] as const

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The stage name and its count, when the detail after ":" is a whole number. */
function splitStage(stage: string): { name: string; n: number | null } {
  const [name, detail] = stage.split(':')
  return { name, n: detail !== undefined && /^\d+$/.test(detail) ? Number(detail) : null }
}

/** The readable label for a stage, or null when the stage is not one of these (the caller keeps its own label). */
export function essayStageLabel(stage: string | null | undefined): string | null {
  if (!stage) return null
  const { name, n } = splitStage(stage)
  let text: string | null = null
  switch (name) {
    case 'planning-question': text = 'Breaking your question into parts…'; break
    case 'searching-sources': text = n ? `Searching academic databases (${plural(n, 'search', 'searches')})…` : 'Searching academic databases…'; break
    case 'assessing-evidence': text = n ? `Checking ${plural(n, 'source', 'sources')} against each part of your question…` : 'Checking sources against each part of your question…'; break
    case 'searching-gaps': text = n ? `Looking for more evidence on ${plural(n, 'part', 'parts')} still missing…` : 'Looking for more evidence on the parts still missing…'; break
    case 'building-outline': text = 'Planning your sections…'; break
    case 'searching-more-sources': return n ? `Finding more sources for your word count (${plural(n, 'search', 'searches')})…` : 'Finding more sources for your word count…'
    case 'planning-essay': return 'Planning your essay…'
    case 'finding-landmark-studies': return 'Finding landmark studies…'
    case 'checking-claims': return 'Checking claims and citations…'
    case 'reviewing-answer': return 'Checking your argument…'
    case 'repairing-draft-format': return 'Repairing draft format…'
    case 'expanding-draft': return 'Developing the draft to your word count…'
    case 'repairing-passages': return 'Repairing affected passages…'
    case 'validating-repair': return 'Validating the repaired passages…'
    case 'finalising': return 'Finalising your essay…'
    case 'ready': return 'Your draft is ready'
    case 'checking-thesis': return 'Checking your thesis against the evidence found…'
    default: return null
  }
  const index = STEPS.indexOf(name as (typeof STEPS)[number])
  return index >= 0 ? `Step ${index + 1} of ${STEPS.length} · ${text}` : text
}

/** The three plain-language phases the five technical stages roll up into. */
export const ESSAY_PHASES = [
  'Understanding your question',
  'Finding and checking sources',
  'Writing your essay',
] as const

/**
 * Which phase a backend stage belongs to (0-2), or null when there is no stage. Every stage after the research phase counts as
 * writing, labelled or not: an unlabelled one ("drafting", 2026-11-20) used to fall back to phase 0 and the progress looked restarted.
 */
export function essayPhase(stage: string | null | undefined): number | null {
  if (!stage) return null
  const name = stage.split(':')[0]
  switch (name) {
    case 'starting': case 'planning-question': case 'planning-essay': return 0
    case 'searching-sources': case 'assessing-evidence': case 'searching-gaps': case 'searching-more-sources': case 'finding-landmark-studies': return 1
    default: return 2
  }
}

/** The phase to show: never earlier than one already reached in this run, so progress cannot appear to go backwards. */
export function nextEssayPhase(previous: number, stage: string | null | undefined): number {
  const phase = essayPhase(stage)
  return phase === null ? previous : Math.max(previous, phase)
}

/**
 * The status line under the current phase: what is happening now, with the count the stage carries when it has one (searches run, sources
 * being checked, parts searched again). Only stage names and counts the backend sends are used. Null for a stage it does not know, so the
 * caller keeps its own label.
 */
export function essayStageDetail(stage: string | null | undefined): string | null {
  if (!stage) return null
  const { name, n } = splitStage(stage)
  switch (name) {
    case 'planning-question': return 'Breaking your question into the parts it asks you to answer…'
    case 'searching-sources': return n ? `Running ${plural(n, 'search', 'searches')} across academic databases…` : 'Searching academic databases…'
    case 'assessing-evidence': return n ? `Checking ${plural(n, 'source', 'sources')} against your question…` : 'Checking sources against your question…'
    case 'searching-gaps': return n === 1 ? 'Searching again for the part that needs more evidence…'
      : n ? `Searching again for ${n} parts that need more evidence…` : 'Searching again for the parts that need more evidence…'
    case 'finding-landmark-studies': return 'Looking for the key studies on this topic…'
    case 'building-outline': return 'Planning your sections from the evidence found…'
    default: {
      const label = essayStageLabel(stage)
      return label ? label.replace(/^Step \d+ of \d+ · /, '') : null
    }
  }
}

// ─── Parts of the question and their evidence ({ parts } and { coverage } stream frames) ───────────────────────────────────────────────

/** Whether a part has evidence so far. Only the assessment's own "supported" is ever shown as supported. */
export type EssayCoverageState = 'supported' | 'partial' | 'unsupported' | 'unknown'

/** One part of the student's question: the plan's id and a short label from the question's own wording. */
export interface EssayPart { id: string; label: string }

/** `sources`: distinct sources the assessment kept for the part; null from an older server that does not count them. */
export interface EssayPartCoverage { id: string; state: EssayCoverageState; sources?: number | null }

/** Any state other than the three the backend names, a missing one included, is "unknown", never "supported". */
export function essayCoverageState(raw: unknown): EssayCoverageState {
  return raw === 'supported' || raw === 'partial' || raw === 'unsupported' ? raw : 'unknown'
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/** The parts in a { parts } frame, with malformed entries dropped; null when the frame does not hold a list. */
export function parseEssayParts(raw: unknown): EssayPart[] | null {
  if (!Array.isArray(raw)) return null
  return raw.filter(isRecord)
    .filter(p => typeof p.id === 'string' && p.id.trim() !== '' && typeof p.label === 'string' && p.label.trim() !== '')
    .slice(0, 16)
    .map(p => ({ id: p.id as string, label: (p.label as string).trim().slice(0, 120) }))
}

/** The rows in a { coverage } frame, with malformed entries dropped and every state passed through essayCoverageState. */
export function parseEssayCoverage(raw: unknown): EssayPartCoverage[] | null {
  if (!Array.isArray(raw)) return null
  return raw.filter(isRecord)
    .filter(c => typeof c.id === 'string' && c.id.trim() !== '')
    .map(c => ({ id: c.id as string, state: essayCoverageState(c.state), sources: wholeNumber(c.sources) }))
}

const wholeNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null

// ─── What the search returned ({ search } frame) and the live activity lines ───────────────────────────────────────────────────────────

/** The main search's result before any checking: how many sources and which databases returned them. */
export interface EssaySearchSummary { found: number; providers: string[] }

/** The { search } frame's body, or null when it is malformed. */
export function parseEssaySearch(raw: unknown): EssaySearchSummary | null {
  if (!isRecord(raw)) return null
  const found = wholeNumber(raw.found)
  if (found === null) return null
  const providers = Array.isArray(raw.providers)
    ? raw.providers.filter((p): p is string => typeof p === 'string' && p.trim() !== '').map(p => p.trim()).slice(0, 8)
    : []
  return { found, providers }
}

const PROVIDER_NAMES: Record<string, string> = {
  openalex: 'OpenAlex', semanticscholar: 'Semantic Scholar', crossref: 'Crossref', pubmed: 'PubMed', europepmc: 'Europe PMC',
  arxiv: 'arXiv', core: 'CORE', consensus: 'Consensus', doaj: 'DOAJ', eric: 'ERIC', savedsources: 'your saved sources', myfiles: 'your files',
}

/** A database name as a student reads it ("SemanticScholar" → "Semantic Scholar"). Unknown names are split at their capitals. */
export function providerLabel(raw: string): string {
  const key = raw.replace(/[\s_-]/g, '').toLowerCase()
  return PROVIDER_NAMES[key] ?? raw.replace(/([a-z])([A-Z])/g, '$1 $2')
}

/** "A", "A and B", "A, B and C". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export type EssayStatusTone = 'waiting' | 'active' | 'supported' | 'partial' | 'unsupported'

/**
 * What a part of the question says right now. Before its first assessment a part is "Waiting" (still planning), "Searching" or
 * "Checking sources", following the stage; after it, the assessment's own state with the number of sources it kept. A part with little
 * or some evidence reads "searching again" only while the gap search runs. Nothing here claims more than the assessment did.
 */
export function essayPartStatus(state: EssayCoverageState, sources: number | null | undefined, stage: string | null | undefined, phase: number):
  { text: string; tone: EssayStatusTone } {
  const name = stage ? stage.split(':')[0] : ''
  const gapSearch = name === 'searching-gaps' || name === 'searching-more-sources'
  const counted = typeof sources === 'number' && sources > 0 ? ` (${plural(sources, 'source', 'sources')})` : ''
  switch (state) {
    case 'supported': return { text: `Evidence found${counted}`, tone: 'supported' }
    case 'partial': return gapSearch ? { text: `Some evidence${counted} · searching for more`, tone: 'active' } : { text: `Some evidence found${counted}`, tone: 'partial' }
    case 'unsupported': return gapSearch ? { text: 'Searching again for evidence', tone: 'active' } : { text: 'Little evidence found so far', tone: 'unsupported' }
    default:
      if (name === 'searching-sources' || name === 'finding-landmark-studies' || gapSearch) return { text: 'Searching', tone: 'active' }
      if (name === 'assessing-evidence') return { text: 'Checking sources', tone: 'active' }
      // Still planning: the part waits for the search. Later (the outline, the writing) a part without a row was simply not assessed.
      return { text: phase === 0 ? 'Waiting' : 'Not assessed', tone: 'waiting' }
  }
}

/** The button label while an essay runs: the stage actually running, never a later one. */
export function essayCtaLabel(stage: string | null | undefined, draftReady: boolean): string {
  if (draftReady) return 'Checking citations…'
  const name = stage ? stage.split(':')[0] : ''
  switch (name) {
    case '': case 'starting': return 'Starting…'
    case 'planning-question': case 'planning-essay': return 'Understanding your question…'
    case 'searching-sources': case 'finding-landmark-studies': return 'Searching for sources…'
    case 'assessing-evidence': return 'Checking sources…'
    case 'searching-gaps': case 'searching-more-sources': return 'Searching for more evidence…'
    case 'building-outline': case 'checking-thesis': return 'Planning your sections…'
    case 'checking-claims': return 'Checking citations…'
    case 'reviewing-answer': return 'Checking your argument…'
    case 'finalising': case 'ready': return 'Finalising…'
    default: return essayPhase(stage) === 2 ? 'Writing your essay…' : 'Working…'
  }
}

/**
 * How long an essay usually takes, from measured runs (2026-12-07: 1,000 words in 175-239 s, 1,500 words in 230 s). A range, never a
 * percentage or a countdown. Lengths without measured runs get an open-ended wording rather than an invented number.
 */
export function essayTimeEstimate(wordCount: number): string {
  return wordCount <= 1600 ? 'usually 3 to 4 minutes' : 'usually 4 minutes or more'
}

/**
 * The facts the sources box lists, from what the stream has sent: what the search returned (count and databases) and how many sources
 * passed checking. Work still running is said once, under the current phase, so it is not repeated here.
 */
export function essaySourceFacts(search: EssaySearchSummary | null, accepted: number): string[] {
  const facts: string[] = []
  if (search) {
    const where = search.providers.length ? ` in ${joinNames(search.providers.map(providerLabel))}` : ''
    facts.push(`Found ${plural(search.found, 'source', 'sources')}${where}`)
  }
  if (accepted > 0) facts.push(`${plural(accepted, 'source', 'sources')} passed checking`)
  return facts
}

/** How many sources the progress screen lists before "+N more". */
export const VISIBLE_SOURCES = 6

/** The latest `cap` items, in the order they were found, and how many earlier ones are not shown. */
export function visibleSources<T>(all: readonly T[], cap = VISIBLE_SOURCES): { shown: T[]; more: number } {
  return all.length <= cap ? { shown: [...all], more: 0 } : { shown: all.slice(-cap), more: all.length - cap }
}
