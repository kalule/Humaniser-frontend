import type { AlignmentIssue, CitationFlag, CitationMismatchType, ProjectSection } from '../types/research'
import { STEPS } from '../data/proposalOutline'
import { extractSurnamesFromAuthors } from './citationFormat'
import { chapterNumber, isThesisDocument } from './sectionWorkflow'
import { COMPACT_GROUPS, compactGroupOf, parseProposalLayout } from './proposalLayout'

/**
 * The Document view's outline: the same section records the Guided wizard edits, grouped into
 * chapters in presentation order. Pure, so the outline and the document column cannot disagree.
 */

export interface OutlineChapter {
  key:      string
  /** Reader-facing chapter number; null for the Abstract, appendix and locked placeholders. */
  number:   number | null
  title:    string
  sections: ProjectSection[]
  /**
   * The N.0 section whose title is the chapter title ("1.0 Introduction" in "Introduction").
   * Its own heading is not repeated under the chapter heading.
   */
  leadCode?: string
  /** Set on a chapter that has no sections yet because a gate keeps it shut. */
  lockedReason?: string
  /** Compact layout: section headings carry no number ("Sample Size", not "5.5 Sample Size"). */
  unnumbered?: boolean
}

/** Unlock wording for the thesis chapters a proposal does not have yet. */
export const THESIS_UNLOCK_REASON = 'Added when this proposal becomes a thesis, after the readiness audit passes.'

/** One combined row, not three repeats of the same sentence: a proposal does not have these chapters. */
export const THESIS_PLACEHOLDER_TITLE = 'Results · Discussion · Conclusion'

/**
 * Names for chapters that have no N.0 section to take a title from. A chapter with an N.0 section
 * (1.0 Introduction, 2.0 Literature Review, thesis 6.0 Results) keeps that section's title.
 */
export const CHAPTER_NAMES: Record<number, string> = {
  1: 'Introduction',
  2: 'Literature Review',
  3: 'Problem Statement and Justification',
  4: 'Research Questions and Objectives',
  5: 'Methodology',
  6: 'Work Plan and Budget',
}

/** Section codes that open their own tool instead of a document section. */
const NON_DOCUMENT_CODES = new Set(['defence'])

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function buildOutline(sections: readonly ProjectSection[], documentType?: string, layout?: string | null): OutlineChapter[] {
  const ordered = sections.filter(s => !NON_DOCUMENT_CODES.has(s.code) && !s.isHidden).sort((a, b) => a.order - b.order)
  if (!isThesisDocument(documentType) && parseProposalLayout(layout) === 'Compact') return compactOutline(ordered)
  const abstract = ordered.filter(s => s.code === '0.0')
  const byChapter = new Map<number, ProjectSection[]>()
  const appendix: ProjectSection[] = []
  for (const s of ordered) {
    if (s.code === '0.0') continue
    const n = chapterNumber(s)
    if (n === null) { appendix.push(s); continue }
    if (!byChapter.has(n)) byChapter.set(n, [])
    byChapter.get(n)!.push(s)
  }

  const chapters: OutlineChapter[] = []
  if (abstract.length) chapters.push({ key: 'abstract', number: null, title: 'Abstract', sections: abstract })
  for (const n of [...byChapter.keys()].sort((a, b) => a - b)) {
    const list = byChapter.get(n)!
    const lead = list.find(s => (s.displayCode || s.code) === `${n}.0`)
    const title = lead?.title?.trim() || CHAPTER_NAMES[n] || `Chapter ${n}`
    chapters.push({
      key: `chapter-${n}`, number: n, title, sections: list,
      ...(lead && sameTitle(lead.title, title) ? { leadCode: lead.code } : {}),
    })
  }
  if (!isThesisDocument(documentType)) {
    chapters.push({ key: 'locked-thesis', number: null, title: THESIS_PLACEHOLDER_TITLE, sections: [], lockedReason: THESIS_UNLOCK_REASON })
  }
  if (appendix.length) chapters.push({ key: 'appendix', number: null, title: 'Appendix', sections: appendix })
  return chapters
}

/**
 * The compact proposal layout: the same sections under about ten unnumbered headings (COMPACT_GROUPS), as the exported
 * file has them. A one-section heading whose section has the heading's own title does not repeat it.
 */
function compactOutline(ordered: readonly ProjectSection[]): OutlineChapter[] {
  const chapters: OutlineChapter[] = []
  for (const group of COMPACT_GROUPS) {
    const list = ordered.filter(s => group.codes.includes(s.code))
    if (!list.length) continue
    const lead = list.length === 1 && sameTitle(list[0].title, group.title) ? list[0] : undefined
    chapters.push({ key: `compact-${group.key}`, number: null, title: group.title, sections: list, unnumbered: true,
      ...(lead ? { leadCode: lead.code } : {}) })
  }
  const unplaced = ordered.filter(s => !compactGroupOf(s.code))
  if (unplaced.length) chapters.push({ key: 'appendix', number: null, title: 'Appendix', sections: unplaced, unnumbered: true })
  chapters.push({ key: 'locked-thesis', number: null, title: THESIS_PLACEHOLDER_TITLE, sections: [], lockedReason: THESIS_UNLOCK_REASON })
  return chapters
}

/** "7 of 12 approved": applicable sections only, so a not-applicable 4.4 never blocks 100%. */
export interface DocumentCounts {
  /** Sections the document has: applicable to the methodology, excluding tool-only codes. */
  total:    number
  approved: number
  /** Sections with text (drafted, edited or approved), the number a drafting run has produced. */
  drafted:  number
  writing:  number
}

/**
 * The one count of the document's sections. The outline ("N of total approved"), the whole-proposal
 * run card ("N of total drafted") and the end card all read it, so they cannot disagree; the run's
 * own server-side totalCount covers only the sections that run writes, which is why it said 25
 * where the outline said 27.
 */
/** Sections the document's counts include: real document sections that apply to this methodology. */
export const isCountedSection = (s: Pick<ProjectSection, 'code' | 'isApplicableForMethodology'>) =>
  !NON_DOCUMENT_CODES.has(s.code) && s.isApplicableForMethodology !== false

export function documentCounts(sections: readonly ProjectSection[]): DocumentCounts {
  const counted = sections.filter(s => !NON_DOCUMENT_CODES.has(s.code) && s.isApplicableForMethodology !== false)
  return {
    total:    counted.length,
    approved: counted.filter(s => s.status === 'Approved' && s.content.trim().length > 0).length,
    drafted:  counted.filter(s => s.status !== 'Generating' && (s.status !== 'NotStarted' || s.content.trim().length > 0)).length,
    writing:  counted.filter(s => s.status === 'Generating').length,
  }
}

export function outlineProgress(sections: readonly ProjectSection[]): { approved: number; total: number } {
  const { approved, total } = documentCounts(sections)
  return { approved, total }
}

export type SectionFlagKind = 'alignment' | 'citation' | 'interrupted' | 'stopped'

export interface SectionFlag {
  id:          string
  sectionCode: string
  kind:        SectionFlagKind
  message:     string
  /** Citation flags only: each claim behind the message, so the student sees which sentences are meant. */
  claims?:     FlaggedClaim[]
}

export interface FlaggedClaim {
  /** The stored citation flag, for the actions. */
  flagId:  string
  claim:   string
  /** The source as the project holds it; null when the citation matches none. */
  source:  string | null
  /** What the check said about this claim; the group's message when it gave no words of its own. */
  reason:  string
  /** Why the flag cannot be dismissed; null when it can. The server refuses it on the same ground. */
  keepReason: string | null
}

// Every name the server sends (CitationMismatchType); a missing entry falls back to a vague
// "needs checking", which is what made most Document-view flags unreadable.
const MISMATCH_TEXT: Record<CitationMismatchType, string> = {
  ClaimContentMismatch:             'the source may not support the claim',
  ClaimPartialMatch:                'the source only partly supports the claim',
  WeaklySupported:                  'the source only weakly supports the claim',
  Overstated:                       'the claim says more than the source shows',
  Contradicted:                     'the source contradicts the claim',
  OverclaimedFinding:               'the finding is stated more strongly than the source allows',
  CausalOverreach:                  'the claim is causal but the source is not',
  InsufficientEvidence:             'not enough evidence to check the claim',
  GeneralizationBeyondSample:       'the claim generalises beyond the source’s sample',
  PopulationScopeViolation:         'the claim is about a different population than the source',
  GeographicMismatch:               'the claim is about a different place than the source',
  UnresolvedCitation:               'no matching source in your literature',
  UnresolvedGapMarker:              'a citation is still needed here',
  MissingSourceData:                'the source has no text to check against',
  JournalMismatch:                  'the journal name does not match the source',
  AuthorMismatch:                   'the authors do not match the source',
  VenueMismatch:                    'the venue does not match the source',
  BibliographicDetailMismatch:      'the reference details differ from the source',
  ImplausibleYear:                  'the publication year looks wrong',
  TemporallyImpossibleSource:       'the source is older than a year the claim mentions',
  RetractedSource:                  'the source has been retracted',
  SourceStaleness:                  'the source may be out of date for this claim',
  OverusedInSection:                'the source is cited too often in this section',
  OverusedAcrossDocument:           'the source is also cited in several other sections',
  SourceDiversityWarning:           'the section leans on too few sources',
  UnderCitedStrengthClaim:          'the sentence says "many studies" but cites at most one',
  SecondaryDataPresentedAsPrimary:  'secondary data is described as if you collected it',
  OrphanedReference:                'a reference-list entry is not cited in the text',
  MalformedCitationShape:           'a reference-list line appears without a citing sentence',
  AmbiguousCitation:                'several sources share this author and year',
  StatisticUnknownIdentifier:       'the statistic does not match any analysis result',
  StatisticValueMismatch:           'the number does not match the analysis result',
  StatisticDirectionMismatch:       'the effect direction does not match the analysis result',
  StatisticUnverifiableQualitative: 'the statistical claim cannot be checked against the analysis',
}

function reasonsOf(flag: CitationFlag): string {
  const reasons = flag.mismatchTypes.map(t => MISMATCH_TEXT[t]).filter((r): r is string => !!r)
  return reasons.length ? reasons.join('; ') : 'this citation needs checking'
}

/** "Klishi (2024)": which source of a grouped citation the flag is about. */
function sourceName(flag: CitationFlag): string | null {
  const surname = flag.sourceAuthors ? extractSurnamesFromAuthors(flag.sourceAuthors)[0] : undefined
  if (!surname) return null
  return flag.sourceYear ? `${surname} (${flag.sourceYear})` : surname
}

/** One claim per sentence and source, in the order the server lists them. */
function claimOf(flag: CitationFlag, what: string): FlaggedClaim | null {
  const claim = flag.claimSentence?.trim()
  if (!claim) return null
  const source = [sourceName(flag), flag.sourceTitle?.trim() || flag.doi?.trim()].filter(Boolean).join(' · ')
  const abstractOnly = flag.coverage === 'MetadataOnly' || flag.coverage === 'Abstract'
  return {
    flagId: flag.id, claim, source: source || null, reason: flag.llmReasoning?.trim() || `${what[0].toUpperCase()}${what.slice(1)}.`,
    keepReason: abstractOnly ? 'Checked against the abstract only. Check the full text before you dismiss it.' : null,
  }
}

function citationMessage(raw: string, what: string, sources: string[]): string {
  const base = raw ? `${raw}: ${what}.` : `${what[0].toUpperCase()}${what.slice(1)}.`
  return sources.length ? `${base} Sources concerned: ${sources.join(', ')}.` : base
}

/**
 * The server writes one flag per cited source, so "(A, 2024; B, 2023; C, 2024)" can raise three
 * identical-looking flags. Merge flags with the same citation text and reasons into one, naming
 * the sources concerned when the citation groups several.
 */
function groupCitationFlags(sectionCode: string, flags: readonly CitationFlag[]): SectionFlag[] {
  const groups = new Map<string, { id: string; raw: string; what: string; sources: string[]; claims: FlaggedClaim[] }>()
  for (const flag of flags) {
    const what = reasonsOf(flag)
    const key = `${flag.citationRawText}\u0000${what}`
    let group = groups.get(key)
    if (!group) { group = { id: flag.id, raw: flag.citationRawText, what, sources: [], claims: [] }; groups.set(key, group) }
    const name = flag.citationRawText.includes(';') ? sourceName(flag) : null
    if (name && !group.sources.includes(name)) group.sources.push(name)
    const claim = claimOf(flag, what)
    if (claim) group.claims.push(claim)
  }
  return [...groups.values()].map(g => ({
    id: g.id, sectionCode, kind: 'citation', message: citationMessage(g.raw, g.what, g.sources),
    ...(g.claims.length ? { claims: g.claims } : {}),
  }))
}

/**
 * Everything a reviewer should look at before approving a section, from records that already
 * exist: open citation flags (stored), alignment issues (from the last "Check alignment" run),
 * re-review notices, and an interrupted run.
 */
export function sectionFlags(
  section: ProjectSection,
  citationFlags: readonly CitationFlag[],
  alignmentIssues: readonly AlignmentIssue[],
  /** False hides the "fewer citations than needed" notice (citation flags switched off for this user). */
  includeCitationShortfall = true,
): SectionFlag[] {
  const flags: SectionFlag[] = []
  // An approved section's text is settled: an error left from before its approval (a run's hold) is not shown on it.
  if (section.generationError && section.status !== 'Generating' && section.status !== 'Approved') {
    // A Stop by the student is not a failure; the server's message already says what was kept.
    const stopped = section.generationError.startsWith('Stopped')
    // A run's hold already says what it is ("Held for review: …"); it was not an interruption (2026-12-05: it read
    // "Generation interrupted: Held for review: claim support has not been verified …").
    // "Needs review: …" is the R23 hold for a local fix (a placeholder, a broken cross-reference); same treatment.
    const held = section.generationError.startsWith('Held for review') || section.generationError.startsWith('Needs review')
    flags.push({ id: `${section.code}:interrupted`, sectionCode: section.code, kind: stopped ? 'stopped' : 'interrupted',
      message: stopped || held ? section.generationError : `Generation interrupted: ${section.generationError}` })
  }
  alignmentIssues.filter(i => i.sectionCode === section.code).forEach((issue, i) =>
    flags.push({ id: `${section.code}:alignment:${i}`, sectionCode: section.code, kind: 'alignment', message: issue.issue }))
  if (section.requiresReReview && section.reReviewReason) {
    flags.push({ id: `${section.code}:rereview`, sectionCode: section.code, kind: 'alignment', message: section.reReviewReason })
  }
  if (section.isMethodologyStale && section.methodologyStaleReason) {
    flags.push({ id: `${section.code}:methodology`, sectionCode: section.code, kind: 'alignment', message: section.methodologyStaleReason })
  }
  flags.push(...groupCitationFlags(section.code, citationFlags.filter(f => f.sectionCode === section.code && f.status === 'Open')))
  if (includeCitationShortfall && section.isUnderReferenced && section.status !== 'Approved') {
    flags.push({ id: `${section.code}:under-referenced`, sectionCode: section.code, kind: 'citation',
      message: `Fewer citations than this section needs (${section.resolvedCitationCount} of ${section.citationTarget}).` })
  }
  return flags
}

/**
 * Where Guided opens a section. Proposal sections are steps in the fixed outline ("5.7a" is not a
 * valid ?section= value); thesis-only sections are addressed by ?section=.
 */
export function guidedParamsFor(code: string): Record<string, string> {
  const step = STEPS.findIndex(s => s.id === code)
  return step >= 0 ? { step: String(step) } : { section: code }
}
