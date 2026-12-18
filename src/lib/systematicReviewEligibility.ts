import type {
  CriterionType, EligibilityCriterion, SearchStringUse, SuggestedCriterion, SystematicReviewDetail,
} from '../types/systematicReview'

/**
 * Pure rules behind the Systematic Review "Eligibility Criteria" step: Include/Exclude chip lists, which criteria a student can
 * still add, protocol warnings, source recommendations, the year range, and what "Regenerate criteria" will change.
 */

// ── Include / Exclude chip lists ────────────────────────────────────────────
// Stored in the existing Include/Exclude strings, one item per line, so no API change is needed and the screening prompt still
// reads plain text. Never split on commas: items like "Student engagement (e.g., participation, interaction)" contain them, so a
// value saved before chips existed simply becomes one chip that wraps.

export function parseChips(value: string | null | undefined): string[] {
  if (!value) return []
  return value.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
}

export function serializeChips(items: readonly string[]): string | null {
  const clean = items.map(s => s.trim()).filter(Boolean)
  return clean.length ? clean.join('\n') : null
}

// ── Criterion kinds a student can add ───────────────────────────────────────

export const STANDARD_TYPES: readonly { type: Exclude<CriterionType, 'Custom'>; label: string }[] = [
  { type: 'Population',   label: 'Population' },
  { type: 'Intervention', label: 'Intervention' },
  { type: 'Comparator',   label: 'Comparator' },
  { type: 'Outcome',      label: 'Outcome' },
  { type: 'StudyDesign',  label: 'Study Design' },
]

/**
 * Common protocol criteria that are not PICO. Stored as Custom criteria named after the preset, created empty: the student
 * writes the rule (no silent defaults). The placeholder only suggests what a rule usually looks like.
 */
export const PRESET_CRITERIA: readonly { key: string; name: string; placeholder: string; examples: string }[] = [
  { key: 'time-period', name: 'Time period', placeholder: 'Which publication years are eligible, and why?', examples: 'e.g. Published 2010 or later' },
  { key: 'language', name: 'Language', placeholder: 'Which languages can the review team read?', examples: 'e.g. English, French' },
  { key: 'publication-type', name: 'Publication type', placeholder: 'Peer-reviewed articles, preprints, grey literature?', examples: 'e.g. Peer-reviewed journal articles' },
  { key: 'setting', name: 'Setting', placeholder: 'Where must the study take place?', examples: 'e.g. Universities in Africa' },
]

export const criterionLabel = (type: CriterionType): string =>
  STANDARD_TYPES.find(t => t.type === type)?.label ?? 'Custom'

/** What a criterion is called on screen: the type for standard criteria, the student's name for custom ones. */
export const criterionTitle = (c: Pick<EligibilityCriterion, 'type' | 'name'>) =>
  c.type === 'Custom' ? c.name || 'Custom criterion' : criterionLabel(c.type)

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Standard types not in the review yet, and presets with no criterion of that name yet. */
export function missingCriterionTypes(criteria: readonly EligibilityCriterion[]) {
  return {
    standard: STANDARD_TYPES.filter(t => !criteria.some(c => c.type === t.type)),
    presets: PRESET_CRITERIA.filter(p => !criteria.some(c => c.type === 'Custom' && sameName(c.name, p.name))),
  }
}

/**
 * Population, Intervention, Comparator and Outcome are what "find papers" turns into query terms. Study Design and custom
 * rules (language, setting, publication type) are rarely expressible as keywords, so they start as screening-only.
 */
export const defaultSearchStringUse = (type: CriterionType): SearchStringUse =>
  type === 'StudyDesign' || type === 'Custom' ? 'ScreeningOnly' : 'DatabaseFilter'

export const SEARCH_USE_OPTIONS: readonly { value: SearchStringUse; label: string; effect: string; badge: string }[] = [
  {
    value: 'DatabaseFilter',
    label: 'Use to find papers (search and screening)',
    effect: 'Its description and Include terms are used to draft the database search, and every record is also screened against it. Exclude terms are applied at screening, not in the search.',
    badge: 'Search',
  },
  {
    value: 'ScreeningOnly',
    label: 'Use only to decide (screening)',
    effect: 'It is not added to the database search, so it will not narrow what is fetched. Every record is screened against it.',
    badge: 'Screening only',
  },
]

// ── Warnings ────────────────────────────────────────────────────────────────

export interface CriteriaWarning { key: string; message: string }

export function criteriaWarnings(criteria: readonly EligibilityCriterion[]): CriteriaWarning[] {
  if (criteria.length === 0) return []
  const out: CriteriaWarning[] = []
  if (!criteria.some(c => c.type === 'Population'))
    out.push({ key: 'no-population', message: 'There is no Population criterion, so screening cannot check who was studied.' })
  if (!criteria.some(c => c.type === 'Outcome'))
    out.push({ key: 'no-outcome', message: 'There is no Outcome criterion, so screening cannot check what was measured.' })

  for (const c of criteria) {
    const name = c.name || criterionLabel(c.type)
    if (!c.description.trim())
      out.push({ key: `no-desc-${c.id}`, message: `${name} has no description, so screening ignores it.` })
    if (c.searchStringUse === 'DatabaseFilter' && parseChips(c.include).length === 0)
      out.push({ key: `no-include-${c.id}`, message: `${name} is used to find papers but has no Include terms.` })
    if (c.searchStringUse === 'DatabaseFilter' && parseChips(c.exclude).length === 0)
      out.push({ key: `no-exclude-${c.id}`, message: `${name} has no Exclude terms. Add some so screening decisions are consistent.` })
  }

  // The same item included by one rule and excluded by another (or the same one) can never be satisfied.
  const seen = new Set<string>()
  for (const a of criteria) {
    for (const item of parseChips(a.include)) {
      for (const b of criteria) {
        if (!parseChips(b.exclude).some(x => sameName(x, item))) continue
        const key = `conflict-${item.toLowerCase()}-${a.id}-${b.id}`
        if (seen.has(key)) continue
        seen.add(key)
        const an = a.name || criterionLabel(a.type)
        const bn = b.name || criterionLabel(b.type)
        out.push({ key, message: a.id === b.id ? `"${item}" is both included and excluded in ${an}.` : `"${item}" is included in ${an} but excluded in ${bn}.` })
      }
    }
  }
  return out
}

// ── Sources ─────────────────────────────────────────────────────────────────

export const SOURCE_CATALOGUE: readonly { name: string; coverage: string }[] = [
  { name: 'OpenAlex', coverage: 'Broad open index of scholarly work across all disciplines.' },
  { name: 'Semantic Scholar', coverage: 'Cross-disciplinary; strongest in computer science and biomedicine.' },
  { name: 'PubMed', coverage: 'Biomedical and health research (MEDLINE).' },
  { name: 'EconBiz', coverage: 'Economics and business, including working papers (RePEc, SSRN, World Bank, IMF).' },
  { name: 'CORE', coverage: 'Open-access papers, theses and reports from institutional repositories (grey literature).' },
  { name: 'ClinicalTrials.gov', coverage: 'Registered clinical trials; for health and drug interventions.' },
  { name: 'arXiv', coverage: 'Preprints in physics, maths and computer science; not peer reviewed.' },
  { name: 'Scopus', coverage: 'Large curated abstract database across disciplines.' },
]

const HEALTH = /\b(patient|patients|clinical|disease|health|medical|medicine|nurs\w*|hospital|therap\w*|drug|treatment|cancer|diabet\w*|mortality|symptom\w*|covid|vaccin\w*|pregnan\w*|surgery|surgical|mental health|depress\w*|anxiety)\b/i
const TRIALS = /\b(trial|trials|randomi[sz]ed|placebo|drug|dose|pharmac\w*|intervention[s]? for patients)\b/i
const ECONOMICS = /\b(econom\w*|financ\w*|business\w*|firm|firms|enterprise\w*|sme|smes|msme\w*|revenue|profit\w*|income|poverty|market\w*|bank\w*|credit|loan\w*|trade|labou?r|wage\w*|invest\w*|entrepreneur\w*|money|fiscal|monetary|tax\w*)\b/i
const COMPUTING = /\b(algorithm\w*|machine learning|deep learning|neural network\w*|computer|computing|software|artificial intelligence|\bai\b|physics|quantum|mathemat\w*|robot\w*)\b/i

/** Sources worth searching for this question, from its wording alone (no model call). OpenAlex and Semantic Scholar always. */
export function recommendSources(question: string | null | undefined): string[] {
  const q = question ?? ''
  const out = ['OpenAlex', 'Semantic Scholar']
  if (HEALTH.test(q)) out.push('PubMed')
  if (HEALTH.test(q) && TRIALS.test(q)) out.push('ClinicalTrials.gov')
  if (COMPUTING.test(q)) out.push('arXiv')
  // Economics questions need the working-paper literature (much of it never reaches journals) and grey literature.
  if (ECONOMICS.test(q)) out.push('EconBiz', 'CORE')
  return out
}

// ── Years ───────────────────────────────────────────────────────────────────
// The protocol stores dates, but only the year is ever compared (ApplyMechanicalFilters), so the form asks for years.

export const MIN_YEAR = 1900

export function yearOf(date: string | null | undefined): number | null {
  if (!date) return null
  const y = Number(date.slice(0, 4))
  return Number.isInteger(y) && y > 0 ? y : null
}

export const startDateOf = (year: number | null) => (year == null ? null : `${year}-01-01`)
export const endDateOf = (year: number | null) => (year == null ? null : `${year}-12-31`)

export function validateYearRange(from: number | null, to: number | null, now = new Date()): string | null {
  const max = now.getFullYear() + 1
  for (const [label, y] of [['From', from], ['To', to]] as const) {
    if (y == null) continue
    if (!Number.isInteger(y) || y < MIN_YEAR || y > max) return `${label} year must be between ${MIN_YEAR} and ${max}.`
  }
  if (from != null && to != null && from > to) return 'The From year must be the same as or before the To year.'
  return null
}

// ── Regenerate ──────────────────────────────────────────────────────────────

export type RegenerateMode = 'keep' | 'replace'

export interface RegeneratePlan {
  /** Existing criteria rewritten with a suggestion. */
  updates: { criterion: EligibilityCriterion; suggestion: SuggestedCriterion }[]
  /** Suggestions added as new criteria. */
  adds: SuggestedCriterion[]
}

const isBlank = (c: EligibilityCriterion) => !c.description.trim() && !c.include?.trim() && !c.exclude?.trim()

/**
 * What applying a fresh set of suggestions does. A review keeps one criterion per standard type (a paper must match every
 * criterion, so a doubled Population could exclude everything).
 * - keep: only fills types the review lacks, and blank cards of that type; nothing the student wrote changes.
 * - replace: rewrites the existing criterion of each suggested type, and adds the rest.
 */
export function regeneratePlan(existing: readonly EligibilityCriterion[], suggestions: readonly SuggestedCriterion[], mode: RegenerateMode): RegeneratePlan {
  const consumed = new Set<string>()
  const plan: RegeneratePlan = { updates: [], adds: [] }
  for (const s of suggestions) {
    const sameType = existing.filter(c => c.type === s.type && !consumed.has(c.id))
    const target = sameType.find(isBlank) ?? (mode === 'replace' ? sameType[0] : undefined)
    if (target) {
      consumed.add(target.id)
      plan.updates.push({ criterion: target, suggestion: s })
    } else if (!existing.some(c => c.type === s.type) || s.type === 'Custom') {
      plan.adds.push(s)
    }
  }
  return plan
}

/** Criteria with content of their own that a "Replace all" would overwrite, for the confirmation dialog. */
export function criteriaReplacedBy(existing: readonly EligibilityCriterion[], suggestions: readonly SuggestedCriterion[]): EligibilityCriterion[] {
  return regeneratePlan(existing, suggestions, 'replace').updates.map(u => u.criterion).filter(c => !isBlank(c))
}

/** Suggestions arrive as one sentence per field; keep them as one chip each unless the model already listed items by line. */
export const suggestionToFields = (s: SuggestedCriterion) => ({
  name: s.name,
  description: s.description,
  include: serializeChips(parseChips(s.include)),
  exclude: serializeChips(parseChips(s.exclude)),
})

/** Records with a title/abstract screening decision: what a criteria change could make out of date. */
export function screenedRecordCount(detail: Pick<SystematicReviewDetail, 'screeningSummary'>): number {
  const s = detail.screeningSummary
  return s ? Math.max(0, s.total - s.pending) : 0
}
