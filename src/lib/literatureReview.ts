import { referenceAuthorNames } from './citationFormat'

// Literature Review Studio (backend docs/OPEN_ITEMS.md #113): types that mirror api/v1/literature-reviews and the
// pure helpers the studio's steps share. Enum values travel as strings ("Thematic", "PotentiallyRelevant").

export type ReviewStatus = 'Scoping' | 'Gathering' | 'Screening' | 'Extracting' | 'Synthesising' | 'Outlining' | 'Drafting' | 'Reviewing' | 'Ready'

export interface ReviewCriteria { include: string[]; exclude: string[] }

export interface ReviewSummary {
  id: string; title: string; question: string; reviewType: string; status: ReviewStatus; currentStep: number
  sourceCount: number; progressPercent: number; createdAt: string; updatedAt: string
}

export interface Review extends ReviewSummary {
  academicLevel: string; discipline: string | null; citationStyle: string; targetWords: number
  yearFrom: number | null; yearTo: number | null; criteria: ReviewCriteria
  researchProjectId: string; literatureMatrixId: string | null; revision: number
  /** The structured scope (setting and terms). Empty fields fall back to what the question says. */
  scope?: ReviewScope | null
}

/** Countries and sector the review is about, and the construct and outcome terms a relevant paper must carry. All optional. */
export interface ReviewScope { countries: string[]; sector: string | null; construct: string[]; outcome: string[] }

export interface ReviewOptions { reviewTypes: string[]; academicLevels: string[]; citationStyles: string[]; minTargetWords: number; maxTargetWords: number; countries?: string[] }

/** Source gate (server flag LiteratureReviewStudio:SourceGate). enabled=false while it is off: show nothing. */
export interface SourceCheck {
  enabled: boolean; included: number; extracted: number; inThemes: number; counted: number; minimum: number; met: boolean; overridden: boolean
  message: string | null; minSourcesPerTheme: number; themes: ThemeCoverage[]; balance: SourceBalance | null
  /** R28: sources from the review's own setting (the country its question names). Null while the question names none. */
  coreCounted?: number | null; coreMinimum?: number | null; coreMet?: boolean | null; coreOverridden?: boolean; coreMessage?: string | null
}
export interface ThemeCoverage { themeId: string; title: string; verified: boolean; evidenceSources: number; thin: boolean; overridden: boolean; suggestedQuery: string }
export type SourceKind = 'Empirical' | 'SystematicOrScoping' | 'NarrativeOrCommentary' | 'GuidelineOrPolicy' | 'Other'
export interface SourceBalance { counts: Record<SourceKind, number>; total: number; warning: string | null; kindBySource: Record<string, SourceKind> }
export interface Landmark { candidateId: string; title: string; authors: string; year: string | null; journal: string | null; citations: number; aiVerdict: string; manualDecision: string | null }

export const SOURCE_KIND_LABELS: Record<SourceKind, string> = {
  Empirical: 'Empirical studies', SystematicOrScoping: 'Systematic or scoping reviews', NarrativeOrCommentary: 'Narrative reviews or commentary',
  GuidelineOrPolicy: 'Guidelines or policy', Other: 'Other',
}

/** The gate's refusal codes (409) from drafting. */
export type GateRefusal = 'SOURCE_GATE' | 'THIN_THEMES' | 'CORE_EVIDENCE_GATE'
export function gateRefusal(err: unknown): GateRefusal | null {
  const code = (err as { serverCode?: string } | null)?.serverCode
  return code === 'SOURCE_GATE' || code === 'THIN_THEMES' || code === 'CORE_EVIDENCE_GATE' ? code : null
}

export interface ScopeAdvice { assessment: 'Clear' | 'Vague' | 'TooBroad' | 'TooNarrow'; issues: string[]; suggestedQuestions: string[]; keyConcepts: string[] }

export interface PoolSource { id: string; title: string; authors: string; year: number | null; journal: string | null; doi: string | null
  /** Structured names (server AuthorsJson); absent for rows not yet backfilled. */
  authorDetails?: AuthorDetail[] | null
  volume?: string | null; issue?: string | null; pages?: string | null; evidenceLevel: 'FullText' | 'AbstractOnly' | 'MetadataOnly'; origin: 'Library' | 'Search'
  /** What drafting read (server flag LiteratureReviewStudio:EvidenceLevels); absent while the flag is off. */
  textLevel?: 'FullText' | 'AbstractOnly' | 'TitleOnly' | null }

export interface ImportResult { added: number; alreadyInPool: number; withoutAbstract: string[]; notFound: number }

/** Suggested: the AI judged it relevant; it joins the review only when the reviewer includes it. */
export type ScreeningState = 'NotScreened' | 'Included' | 'AwaitingFullText' | 'PotentiallyRelevant' | 'NotRelevant' | 'Excluded' | 'UnableToAssess' | 'Suggested'

export interface ScreeningItem {
  candidateId: string; title: string; authors: string; year: string; journal: string; doi: string; abstract: string; foundVia: string[]
  state: ScreeningState; reasonCode: string | null; reasonLabel: string | null; explanation: string; studentNote: string | null
  relevanceScore: number; topicMatchScore: number; evidenceLevel: string; hasFullText: boolean; inPool: boolean
  /** The database this record came from; citations as that database reported them (0 when it gave none). */
  source: string; citations: number
  /** The AI's verdict and reason, kept even when the reviewer decided otherwise. */
  aiVerdict: AiVerdict; aiReason: string
  /** Approved into the review earlier and since taken out of it. */
  removedFromReview: boolean
  /** For an AI suggestion only: Strong (relevant verdict, high score, judged from an abstract) or Partial. Null for every other paper. */
  strength?: 'Strong' | 'Partial' | null
}

export type AiVerdict = 'Pending' | 'Relevant' | 'Uncertain' | 'Excluded'

/**
 * stateCounts follow the search and filters (they label the tabs); overallCounts are the whole review. matchingIds lists every paper
 * in the current view across pages and is sent only while bulk screening is on.
 */
export interface ScreeningList {
  items: ScreeningItem[]; totalCount: number; page: number; pageSize: number; stateCounts: Record<ScreeningState, number>
  screeningStatus: string; screeningProgressPct: number; canApprove: boolean
  overallCounts: Record<ScreeningState, number>; databases: string[]; bulkScreening: boolean; matchingIds: string[] | null
  /** The AI's "relevant" papers are suggestions: only papers the reviewer includes are added to the review. */
  aiSuggestions?: boolean
  /** How many of all the suggestions are Strong; the rest are Partial. */
  strongSuggestions?: number
  /** Papers screening counts as included that are not in the review yet; 0 means the review is up to date. */
  pendingInclusions?: number
  /** Papers the AI has not judged (its service failed for them). */
  unjudgedByAi?: number
  /** Papers with no abstract, judged on the title alone and left to the reviewer. */
  noAbstractToJudge?: number
  /** Papers in the review that the AI judged only a partial match. */
  partialInReview?: number
}

export interface BulkResult { batchId: string | null; changed: number; unchanged: number; leftReview: number; returnedToReview: number }
export interface BulkUndoResult { restored: number; skipped: number }
/** One record set aside at screening. decidedBy is Student, AI or DateRange. */
export interface Exclusion { candidateId: string; title: string; year: string; doi: string; reasonCode: string | null; reason: string; decidedBy: 'Student' | 'AI' | 'DateRange' }

export interface Reason { code: string; label: string }
/** removedAiOnly: papers an earlier approval added only on the AI's verdict, taken out because the reviewer never included them. */
/** excludedUnresolved: records screening could not judge, excluded at the reviewer's request as "not enough information to judge". */
export interface ApproveResult { addedToPool: number; excludedForDateRange: number; poolSize: number; status: ReviewStatus; removedAiOnly?: number; excludedUnresolved?: number }

/** Approval refused because screening left records undecided (backend LiteratureReviewStudio:EvidenceRules). */
export const UNRESOLVED_RECORDS = 'UNRESOLVED_RECORDS'

/** The server's error code carried on a rejected request, if any. */
export function serverCode(err: unknown): string | undefined {
  return (err as { serverCode?: string } | null)?.serverCode
}
export interface ProviderOutcome { id: string; name: string; state: 'NotSearched' | 'Results' | 'NoSearchResults' | 'ProviderUnavailable' | 'Searching'; count: number; message: string }

export interface Coverage {
  discoveryStatus: string; found: number; unique: number; duplicates: number; providers: ProviderOutcome[]; screeningStatus: string
  stateCounts: Record<ScreeningState, number>; excludedByReason: Record<string, number>; poolSize: number; poolFullText: number
  poolAbstractOnly: number; poolMetadataOnly: number; coverageStatus: string; dimensionsCoveredPct: number; uncoveredDimensions: string[]
  yearFrom: number | null; yearTo: number | null
}

export interface MatrixRunInfo { id: string; status: string; studiesTotal: number; studiesDone: number; studiesSkipped: number; studiesFailed: number; message: string | null; creditsPerStudy: number
  /** Credits the run committed (G3, review 398a5e8f). Absent from an older server. */
  creditsCharged?: number }

export interface Extraction {
  matrixId: string | null; matrixAvailable: boolean; poolSize: number; inMatrix: number; extracted: number; notLinked: number
  consentAccepted: boolean; creditsPerStudy: number; run: MatrixRunInfo | null
  /** Matrix rows of sources taken out of the review: kept, with their extracted values, but not shown. */
  hiddenStudyIds?: string[] | null
  /** The most studies one run covers, and how many of the user's daily allowance are left today (0 when unknown). */
  maxStudiesPerRun?: number
  studiesLeftToday?: number
  /** Matrix rows already extracted that lack a field the matrix has since gained: reading them again fills it. Absent from an older server. */
  rereadStudyIds?: string[] | null
}

/**
 * Sources the next extraction will actually read: matrix rows not yet extracted, or, before the matrix exists, the pool minus
 * sources with no identity to link a row to. The credit figure must use this same number (it used the larger pool size).
 */
export function extractable(e: Pick<Extraction, 'matrixId' | 'poolSize' | 'inMatrix' | 'extracted' | 'notLinked'>): number {
  return Math.max(0, e.matrixId ? e.inMatrix - e.extracted : e.poolSize - e.notLinked)
}

export interface ExtractPlan {
  scope: 'all' | 'selected'
  /** Sources the run will read: never one already extracted. */
  count: number
  credits: number
  /** Matrix row ids to send, or null for "everything not yet extracted". */
  ids: string[] | null
  /** Ticked rows left out because they are already extracted (never counted or charged). */
  alreadyExtracted: number
  label: string
  scopeLine: string
}

/**
 * The one Extract button's scope, count, cost and wording, from the same number: the sources named in the label are the sources
 * the credit figure covers and the sources the run is sent. Ticked rows that are already extracted drop out of all three.
 */
export function extractPlan(
  e: Pick<Extraction, 'matrixId' | 'poolSize' | 'inMatrix' | 'extracted' | 'notLinked' | 'creditsPerStudy'>,
  selected: readonly { id: string; extractionState: string }[],
): ExtractPlan {
  const noun = (n: number) => `${n} ${n === 1 ? 'source' : 'sources'}`
  if (selected.length > 0) {
    const pending = selected.filter(r => r.extractionState !== 'Extracted')
    const credits = pending.length * e.creditsPerStudy
    const already = selected.length - pending.length
    return {
      scope: 'selected', count: pending.length, credits, ids: pending.map(r => r.id), alreadyExtracted: already,
      label: pending.length === 0 ? 'Nothing to extract in the selection' : `Extract ${pending.length} selected · up to ${credits} credits`,
      scopeLine: `${selected.length} selected${already ? `, ${already} already extracted and left out` : ''}`,
    }
  }
  const count = extractable(e)
  const credits = count * e.creditsPerStudy
  return {
    scope: 'all', count, credits, ids: null, alreadyExtracted: 0,
    label: `Extract ${noun(count)} · up to ${credits} credits`,
    scopeLine: `All ${count} not yet extracted`,
  }
}

export type RunStatus = 'Queued' | 'Running' | 'Succeeded' | 'PartiallySucceeded' | 'Failed' | 'Cancelled'
/** GET constructs/check: the studies with no recorded outcome construct and what checking them costs (review 398a5e8f, D-5). */
export interface ConstructCheck {
  available: boolean; reason: string | null; studiesToCheck: number; studiesRecorded: number
  creditsPerStudy: number; totalCredits: number; outcome: string | null; outcomeSource: string
}

export interface ReviewRun { id: string; kind: string; status: RunStatus; stage: string | null; done: number; total: number; errorCode: string | null; errorMessage: string | null; creditsCharged: number; startedAt: string; finishedAt: string | null }

export interface Evidence { source: string; field: string; quote: string }
export interface SynthesisPoint { id: string; kind: string; text: string; sourceIds: string[]; evidence: Evidence[]; verified: boolean; failureReason: string | null }
/** label: the chip text "Surname (Year)" from the server's name parser; nameUncertain when the record's name order was a guess. */
export interface ThemeSource { literatureId: string; title: string; authors: string; year: number | null; stance: string; label?: string; nameUncertain?: boolean }
export interface Theme { id: string; title: string; summary: string | null; sortOrder: number; origin: 'Ai' | 'User'; verificationState: 'Unverified' | 'Verified' | 'Failed' | 'Stale'; failureReason: string | null; sources: ThemeSource[]; points: SynthesisPoint[]
  /** Whether the outline is built from this theme. Absent from an older server: treated as included. */
  includeInOutline?: boolean }

export interface Gap {
  id: string; themeId: string | null; gapType: string; explanation: string; justification: string | null; sourceIds: string[]; evidence: Evidence[]
  confidence: 'Low' | 'Medium' | 'High'; classification: 'ResearchGap' | 'CoverageLimit' | 'Rejected'; rejectionReason: string | null; status: 'Proposed' | 'Accepted' | 'Dismissed'
}

export interface OutlineSection { code: string | null; title: string; kind: string; purpose: string | null; themeIds: string[]; targetWords: number }
/**
 * totalWords: the drafted prose the outline asks for (the review's target, shared among the prose sections). generatedWords: the estimate
 * for the sections written from the review's records (search and selection, evidence by design), tables not counted. Absent from an older
 * server, whose totalWords counted every section.
 */
export interface Outline { sections: OutlineSection[]; totalWords: number; generatedWords?: number }

/** The outline's length as the student will get it (review 398a5e8f, E2): the prose total, then the generated sections' estimate apart. */
export function outlineWordsLabel(outline: Pick<Outline, 'sections' | 'totalWords' | 'generatedWords'>): string {
  const n = outline.sections.length
  const base = `${n} ${n === 1 ? 'section' : 'sections'} · about ${outline.totalWords.toLocaleString()} words of written text`
  return outline.generatedWords
    ? `${base}, plus about ${outline.generatedWords.toLocaleString()} words in the sections generated from your records (tables not counted)`
    : base
}

export interface Section {
  code: string; title: string; kind: string; sortOrder: number; status: 'NotDrafted' | 'Drafted' | 'Edited' | 'Failed'; failureReason: string | null
  text: string; wordCount: number; targetWords: number; citedSourceIds: string[]; unknownCitations: string[]; draftedAt: string | null; editedAt: string | null
  /** From the server's section history. All absent from an older server, which is then read with the browser-kept marks instead. */
  reviewed?: boolean; lengthAccepted?: boolean; stale?: boolean; versionCount?: number
}
/** An earlier text of a section, newest first (the server keeps the last five). reason: Regenerate, Edit or Restore. */
export interface SectionVersion { id: string; reason: 'Regenerate' | 'Edit' | 'Restore'; text: string; wordCount: number; createdAt: string }
/** The full search strings and details from the stored search run; text is empty when no database search was run. */
export interface SearchStrategy { text: string; queries: string[] }

export interface Issue {
  id: string; sectionCode: string | null; severity: 'Blocking' | 'Warning'; code: string; message: string; claimText: string | null; sourceIds: string[]
  status: 'Open' | 'Repaired' | 'Dismissed' | 'Stale'; repairAttempts: number; canDismiss: boolean; dismissReason: string | null; createdAt: string
  /** The outline title of sectionCode; absent from an older server or for a review-wide issue. */
  sectionTitle?: string | null
}
/**
 * acknowledgeRequired: export and the editor hand-off go ahead only after the student confirms the open blocking issues (the server
 * records it and marks the file as a draft). Issues are always listed; issuesShown is kept for older servers and no longer hides them.
 */
export interface Readiness {
  ready: boolean; blockingOpen: number; warningsOpen: number; notDrafted: string[]; notVerified: string[]; issuesShown?: boolean; acknowledgeRequired?: boolean
}
export interface IssueList { issues: Issue[]; readiness: Readiness }

// ── Steps ───────────────────────────────────────────────────────────────────────────────────────────────

export const STEPS = [
  { id: 'scope', label: 'Scope', hint: 'Question and scope' },
  { id: 'sources', label: 'Sources', hint: 'Library, search, matrix' },
  { id: 'screen', label: 'Screen & extract', hint: 'Decide and extract' },
  { id: 'themes', label: 'Themes', hint: 'Synthesis and gaps' },
  { id: 'draft', label: 'Draft', hint: 'Write each section' },
  { id: 'review', label: 'Review & export', hint: 'Check and download' },
] as const
export type StepId = (typeof STEPS)[number]['id']

export function stepIndex(id: string | null | undefined): number {
  const i = STEPS.findIndex(s => s.id === id)
  return i < 0 ? 0 : i
}

/** The step each review status belongs to, by step id, so every step number comes from STEPS (G4, review 398a5e8f). */
const STATUS_STEP: Record<ReviewStatus, StepId> = {
  Scoping: 'scope', Gathering: 'sources', Screening: 'screen', Extracting: 'screen',
  Synthesising: 'themes', Outlining: 'themes', Drafting: 'draft', Reviewing: 'review', Ready: 'review',
}

/** The furthest step the review's status says has been reached (the student may always go back). */
export function reachedStep(status: ReviewStatus): number {
  return stepIndex(STATUS_STEP[status])
}

/** 1-based workflow step the review has reached, for "Step 3 of 6". */
export function stepNumber(status: ReviewStatus): number { return reachedStep(status) + 1 }

export type ReviewFilter = 'all' | 'progress' | 'ready'
export function matchesReviewFilter(status: ReviewStatus, filter: ReviewFilter): boolean {
  return filter === 'all' || (filter === 'ready' ? status === 'Ready' : status !== 'Ready')
}

export const STATUS_LABELS: Record<ReviewStatus, string> = {
  Scoping: 'Setting scope', Gathering: 'Gathering sources', Screening: 'Screening', Extracting: 'Extracting evidence',
  Synthesising: 'Finding themes', Outlining: 'Outlining', Drafting: 'Drafting', Reviewing: 'Checking', Ready: 'Ready to export',
}

// Narrative and Thematic behave the same, so both read "Narrative (thematic)"; new reviews store Thematic.
export const REVIEW_TYPE_LABELS: Record<string, string> = {
  Narrative: 'Narrative (thematic)', Thematic: 'Narrative (thematic)', Scoping: 'Scoping', Integrative: 'Integrative',
  Critical: 'Critical', ThesisChapter: 'Thesis literature chapter',
}

export const REVIEW_TYPE_HINTS: Record<string, string> = {
  Narrative: 'Groups the studies into themes and compares what they found.',
  Thematic: 'Groups the studies into themes and compares what they found.',
  Scoping: 'Maps what kinds of evidence exist and where it is thin.',
  Integrative: 'Brings together quantitative, qualitative and conceptual studies.',
  Critical: 'Weighs the strength and limits of the evidence.',
  ThesisChapter: 'The literature chapter of a dissertation or thesis.',
}

/** The types offered for a new review. Critical stays readable on existing reviews but is no longer offered. */
export const OFFERED_REVIEW_TYPES = ['Thematic', 'Scoping', 'Integrative', 'ThesisChapter'] as const

/** The offered types, plus the review's own type when it is an older one, so it stays selected. */
export function reviewTypeChoices(current?: string): string[] {
  const offered: string[] = [...OFFERED_REVIEW_TYPES]
  // An older Narrative review keeps its stored value under the shared "Narrative (thematic)" choice, so saving changes nothing.
  if (current === 'Narrative') return offered.map(t => t === 'Thematic' ? 'Narrative' : t)
  if (!current || offered.includes(current)) return offered
  return [...offered, current]
}

/** POST /literature-reviews/recommend-type. RecommendedType "Systematic" means: use the Systematic Review module. */
export interface TypeRecommendation {
  recommendedType: 'Thematic' | 'Scoping' | 'Integrative' | 'Systematic'
  confidenceLabel: 'High' | 'Medium' | 'Low'
  reasonPlainLanguage: string
  questionSuitability: 'topic' | 'question' | 'focused question'
  suggestedQuestion: string | null
  alternativeQuestion: string | null
  alternativeType: string | null
  alternativeCondition: string | null
  whatItWillDo: string[]
  caution: string | null
  limitations: string[]
  clarifyingQuestion: string | null
  keywords: string[]
  basis: 'rules' | 'rules+model'
}

export function typeLabel(type: string): string {
  return type === 'Systematic' ? 'Systematic review' : REVIEW_TYPE_LABELS[type] ?? type
}

export const LEVEL_LABELS: Record<string, string> = { Undergraduate: 'Undergraduate', Masters: 'Masters', Doctoral: 'Doctoral (PhD)' }

export const STYLE_LABELS: Record<string, string> = { apa7: 'APA 7', harvard: 'Harvard', ieee: 'IEEE', mla: 'MLA', chicago: 'Chicago', vancouver: 'Vancouver' }

export const SCREENING_STATES: { state: ScreeningState; label: string; tone: string }[] = [
  { state: 'PotentiallyRelevant', label: 'Potentially relevant', tone: 'bg-amber-50 text-amber-900 border-amber-300' },
  { state: 'UnableToAssess', label: 'Unable to assess', tone: 'bg-slate-100 text-slate-800 border-slate-300' },
  { state: 'Suggested', label: 'Suggested by AI', tone: 'bg-purple-tint text-purple-text border-purple-accent/40' },
  { state: 'AwaitingFullText', label: 'Awaiting full text', tone: 'bg-sky-50 text-sky-900 border-sky-300' },
  { state: 'Included', label: 'Included', tone: 'bg-green-50 text-green-900 border-green-300' },
  { state: 'NotScreened', label: 'Not screened', tone: 'bg-white text-slate-700 border-slate-300' },
  { state: 'NotRelevant', label: 'Not relevant', tone: 'bg-slate-50 text-slate-700 border-slate-300' },
  { state: 'Excluded', label: 'Excluded', tone: 'bg-red-50 text-red-900 border-red-300' },
]

export const stateLabel = (s: ScreeningState) => SCREENING_STATES.find(x => x.state === s)?.label ?? s

export const PROVIDER_LABELS: Record<ProviderOutcome['state'], string> = {
  NotSearched: 'Not searched', Results: 'Found papers', NoSearchResults: 'No matching papers', ProviderUnavailable: 'No response', Searching: 'Searching',
}

export const EVIDENCE_LABELS: Record<PoolSource['evidenceLevel'], string> = { FullText: 'Full text', AbstractOnly: 'Abstract only', MetadataOnly: 'Details only' }

/** Fewer sources than this triggers a soft warning: a review needs enough studies to compare. */
export const SOFT_MIN_SOURCES = 8

export const isRunActive = (run: { status: string } | null | undefined) => run?.status === 'Queued' || run?.status === 'Running'

// ── Citations in drafted text ───────────────────────────────────────────────────────────────────────────

export type TextPart = { kind: 'text'; text: string } | { kind: 'cite'; sourceId: string; narrative?: true } | { kind: 'unknown'; label: string }

/** {{cite:n:<id>}} is a narrative citation: the authors are the sentence's subject ("Kelly et al. (2019) report …"). */
const NARRATIVE = 'n:'

const TOKEN = /\{\{cite:([^}]+)\}\}/g

/** Splits drafted text into plain text and citation tokens, so the page can render and link each citation. */
export function splitCitations(text: string): TextPart[] {
  const parts: TextPart[] = []
  let last = 0
  for (const m of text.matchAll(TOKEN)) {
    if (m.index! > last) parts.push({ kind: 'text', text: text.slice(last, m.index) })
    const value = m[1]
    parts.push(value.startsWith('unknown:') ? { kind: 'unknown', label: value.slice('unknown:'.length) }
      : value.startsWith(NARRATIVE) ? { kind: 'cite', sourceId: value.slice(NARRATIVE.length), narrative: true }
      : { kind: 'cite', sourceId: value })
    last = m.index! + m[0].length
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) })
  return parts
}

/** Structured author names as the server stores them (project_literature.AuthorsJson); absent for older rows. */
export interface AuthorDetail { family?: string | null; given?: string | null; literal?: string | null; uncertain?: boolean }

/**
 * The family names of a byline, in order, by the one name rule (citationFormat.ts parsePerson): particles stay with the family name
 * ("van der Doef", "de la Cruz"), a PubMed byline is read whole ("Haji Mohamud RY" -> "Haji Mohamud"), and structured
 * authorDetails win when the record has them. An organisation or an unreadable byline is kept whole.
 */
export function authorFamilies(authors: string | null | undefined, authorDetails?: readonly AuthorDetail[] | null): string[] {
  const details = authorDetails?.map(a => ({ family: a.family ?? null, given: a.given ?? null, name: a.literal ?? null }))
  return referenceAuthorNames({ title: '', authors: authors ?? null, authorDetails: details?.length ? details : undefined })
    .map(n => 'family' in n ? n.family : n.literal)
}

/**
 * Short author-year label for a source, as shown in lists ("Nakato, 2019"; narrative "Nakato (2019)"). In-text citations in drafted
 * text use citeTokens.ts instead, which renders them in the review's citation style.
 */
export function shortCite(source: { authors: string; year: number | null; authorDetails?: readonly AuthorDetail[] | null } | undefined, narrative = false): string {
  if (!source) return 'source not in this review'
  const who = citedAuthors(source) ?? 'Unknown'
  const year = source.year ?? 'n.d.'
  return narrative ? `${who} (${year})` : `${who}, ${year}`
}

/** "Nakato", "Nakato and Ruiz" or "Nakato et al." (family names by the one name rule); null when the record names no author. */
export function citedAuthors(source: { authors?: string | null; authorDetails?: readonly AuthorDetail[] | null } | undefined): string | null {
  const people = source ? authorFamilies(source.authors, source.authorDetails) : []
  return people.length === 0 ? null : people.length === 1 ? people[0] : people.length === 2 ? `${people[0]} and ${people[1]}` : `${people[0]} et al.`
}

/** One sentence for the export gate. */
export function readinessText(r: Readiness): string {
  const blocking = `${r.blockingOpen} blocking issue${r.blockingOpen === 1 ? '' : 's'}`
  if (r.ready && r.blockingOpen > 0) return `Ready to export, with ${blocking} open. Read them before you rely on the text.`
  if (!r.ready && r.acknowledgeRequired) {
    const open = [r.blockingOpen > 0 ? `${blocking} open` : '', r.notVerified.length ? `${r.notVerified.length} section${r.notVerified.length === 1 ? '' : 's'} changed since the last check` : ''].filter(Boolean).join(', ')
    return `${open}. Fix them or check again, or export anyway: you will be asked to confirm, the export is recorded and the file is marked as a draft.`
  }
  if (r.ready) return r.warningsOpen > 0 ? `Ready to export. ${r.warningsOpen} warning${r.warningsOpen === 1 ? '' : 's'} to consider.` : 'Ready to export.'
  const parts: string[] = []
  if (r.notDrafted.length) parts.push(`${r.notDrafted.length} section${r.notDrafted.length === 1 ? '' : 's'} not written`)
  if (r.notVerified.length) parts.push(`${r.notVerified.length} section${r.notVerified.length === 1 ? '' : 's'} changed since the last check`)
  if (r.blockingOpen) parts.push(`${r.blockingOpen} blocking issue${r.blockingOpen === 1 ? '' : 's'}`)
  if (parts.length === 0) return 'Not ready to export: build the outline and draft the review first.'
  return `Not ready to export: ${parts.join(', ')}.`
}

/** The server writes its validation messages for the student; anything else gets a plain retry message. */
export function errorMessage(err: unknown, fallback: string): string {
  const e = (err ?? {}) as { message?: string; response?: { status?: number } }
  if (e.response?.status === 429) return 'Too many requests in a short time. Wait a minute and try again.'
  return e.message && e.message.length < 400 && !/^Request failed|Network Error/i.test(e.message) ? e.message : fallback
}

export function cleanList(values: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of values) {
    const v = raw.replace(/\s+/g, ' ').trim()
    if (!v || seen.has(v.toLowerCase())) continue
    seen.add(v.toLowerCase())
    out.push(v)
  }
  return out
}

// ── Editing drafted text ────────────────────────────────────────────────────────────────────────────────

/**
 * Turns stored text into what the student edits: each citation becomes a numbered marker [@1], [@2] … in order of
 * first appearance, and the list of sources says which number is which. An unknown citation stays visible as [@?S9].
 */
export function toEditable(text: string): { editable: string; sources: string[] } {
  const sources: string[] = []
  const editable = text.replace(TOKEN, (_, value: string) => {
    if (value.startsWith('unknown:')) return `[@?${value.slice('unknown:'.length)}]`
    const narrative = value.startsWith(NARRATIVE)
    const id = narrative ? value.slice(NARRATIVE.length) : value
    let n = sources.indexOf(id)
    if (n < 0) { sources.push(id); n = sources.length - 1 }
    return narrative ? `[@n${n + 1}]` : `[@${n + 1}]`
  })
  return { editable, sources }
}

/**
 * Back from the edited text. A marker whose number is not in the list (a typo, or a number the student invented)
 * becomes an unknown citation, which verification then blocks rather than silently dropping.
 */
export function fromEditable(editable: string, sources: string[]): string {
  return editable.replace(/\[@(\?)?([^\]\s]+)\]/g, (_, unknown: string | undefined, value: string) => {
    if (unknown) return `{{cite:unknown:${value}}}`
    const narrative = /^n\d+$/.test(value)
    const n = Number(narrative ? value.slice(1) : value)
    return Number.isInteger(n) && n >= 1 && n <= sources.length ? `{{cite:${narrative ? NARRATIVE : ''}${sources[n - 1]}}}` : `{{cite:unknown:@${value}}}`
  })
}

// ── Hand-off to the editor ──────────────────────────────────────────────────────────────────────────────

const HANDOFF_PREFIX = 'literatureReview.studioHandOff.'

/** The checked review the editor applies once when it opens this document (same path as a generated review). */
export function saveStudioHandOff(documentId: string, payload: { result: unknown; citationStyle: string }): void {
  try { sessionStorage.setItem(HANDOFF_PREFIX + documentId, JSON.stringify(payload)) } catch { /* storage unavailable */ }
}

/** Reads and removes the hand-off for a document, so it is applied at most once. */
export function takeStudioHandOff<T>(documentId: string): { result: T; citationStyle: string } | null {
  try {
    const raw = sessionStorage.getItem(HANDOFF_PREFIX + documentId)
    if (!raw) return null
    sessionStorage.removeItem(HANDOFF_PREFIX + documentId)
    return JSON.parse(raw) as { result: T; citationStyle: string }
  } catch { return null }
}

/** One sentence on what adding sources did. */
export function importSummary(r: ImportResult): string {
  const parts = [`${r.added} added`]
  if (r.alreadyInPool) parts.push(`${r.alreadyInPool} already in the review`)
  if (r.notFound) parts.push(`${r.notFound} not found in your library`)
  let text = parts.join(', ') + '.'
  if (r.withoutAbstract.length) text += ` Left out because they hold details only, no abstract: ${r.withoutAbstract.join('; ')}.`
  return text
}

const STOP_WORDS = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'and', 'or', 'to', 'for', 'with', 'between', 'among', 'how', 'what', 'do', 'does', 'is', 'are', 'by', 'at', 'from'])

function reviewTokens(text: string): string[] {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(t => t.length > 1 && !STOP_WORDS.has(t))
}

/**
 * An existing review that is the same topic or question (normalised text equal, or word overlap of at least 0.8 both ways round),
 * so the form can ask before creating a near-duplicate. Null when nothing is close.
 */
export function findSimilarReview(text: string, reviews: ReviewSummary[]): ReviewSummary | null {
  const a = reviewTokens(text)
  if (a.length < 3) return null
  const setA = new Set(a)
  for (const r of reviews) {
    for (const candidate of [r.question, r.title]) {
      const b = reviewTokens(candidate ?? '')
      if (b.length === 0) continue
      const setB = new Set(b)
      const shared = [...setA].filter(t => setB.has(t)).length
      if (shared / setA.size >= 0.8 && shared / setB.size >= 0.8) return r
    }
  }
  return null
}
