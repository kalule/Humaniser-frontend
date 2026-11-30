import type { FormatStyle, SaveCitationRequest } from '../../types/citation'
import type { HarvardVariant } from '../csl/variants'
import { citationRecordInText, citationRecordReference, citationRecordReferenceHtml, type CitationMetadata } from '../csl/citationRecord'
import { CITATION_ITEM_TYPE, normalisePaper, paperFromCitation, type Paper, type PaperType } from './canonicalPaper'
import { displayTitle } from './titleCase'

/**
 * The one place a Paper becomes a reference. The Cite popover, the paper drawer and the Citation
 * Generator all call these, so the same paper reads the same everywhere. Layout and punctuation come from
 * the CSL style files, not from this code.
 */
export function paperToCitationMetadata(paper: Paper, options: { rawTitle?: boolean } = {}): CitationMetadata {
  return {
    itemType: CITATION_ITEM_TYPE[paper.type],
    // The stored title is untouched; only what is printed is put into sentence case.
    title: options.rawTitle ? paper.title : displayTitle(paper.title),
    authors: paper.authors.map(a => a.literal
      ? { firstName: '', middleInitial: '', lastName: a.literal }
      : { firstName: a.given ?? '', middleInitial: '', lastName: a.family }),
    publicationYear: paper.year ?? null, journalName: paper.containerTitle ?? null, publisher: paper.publisher ?? null,
    edition: paper.edition ?? null, doi: paper.doi ?? null, url: paper.url ?? null, volume: paper.volume ?? null, issue: paper.issue ?? null, pages: paper.pages ?? null,
  }
}

export interface FormattedReference { html: string; text: string }

/** The reference in a style, as HTML (journal and book titles italic) and plain text. Null when the paper cannot be rendered. */
export function formatReference(paper: Paper, styleId: FormatStyle, variant?: HarvardVariant): FormattedReference | null {
  const meta = paperToCitationMetadata(paper)
  const text = citationRecordReference(meta, styleId, variant)
  if (!text) return null
  // Numbered styles (IEEE, Vancouver) have no rich form in the CSL layer, so their HTML is the plain text, escaped.
  const html = citationRecordReferenceHtml(meta, styleId, variant) ?? escapeHtml(text)
  return { html: linkDoi(html), text }
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The DOI link at the end of a reference is a real link in the HTML form; the plain-text form is left as printed. */
function linkDoi(html: string): string {
  return html.replace(/(?<!["'>])https:\/\/doi\.org\/[^\s<]*[^\s<.,;)]/g, url => `<a href="${url}">${url}</a>`)
}

/** A saved or edited reference (the Citation Generator's form values) as the same canonical Paper. */
export const paperFromRecord = (record: Parameters<typeof paperFromCitation>[0]): Paper => normalisePaper(paperFromCitation(record))

/** The reference for a Citation Generator record, through the same path as every other surface. */
export function formatRecord(record: Parameters<typeof paperFromCitation>[0], styleId: FormatStyle, variant?: HarvardVariant): FormattedReference | null {
  return formatReference(paperFromRecord(record), styleId, variant)
}

/** Form values for the Citation Generator, with the title exactly as stored. */
export const paperToDraft = (paper: Paper) => {
  const { itemType, title, authors, publicationYear, journalName, volume, issue, pages, doi, url, publisher, edition } = paperToCitationMetadata(paper, { rawTitle: true })
  return { itemType, title, authors, publicationYear, journalName, volume, issue, pages, doi, url, publisher, edition }
}

/** The request that saves a paper to the user's references, with every style's text cached as the generator does. */
export function paperSaveRequest(paper: Paper): SaveCitationRequest | null {
  const text = (style: FormatStyle) => formatReference(paper, style)?.text ?? null
  const [cachedApa7, cachedHarvard, cachedIeee, cachedMla, cachedChicago, cachedVancouver] = (['apa7', 'harvard', 'ieee', 'mla', 'chicago', 'vancouver'] as const).map(text)
  if (!cachedApa7 || !cachedHarvard || !cachedIeee || !cachedMla || !cachedChicago || !cachedVancouver) return null
  return { ...paperToDraft(paper), cachedApa7, cachedHarvard, cachedIeee, cachedMla, cachedChicago, cachedVancouver }
}

export type InTextVariant ='parenthetical' | 'narrative'

/** The in-text citation. Numeric styles (IEEE, Vancouver) have no narrative form, so that variant is null. */
export function formatInText(paper: Paper, styleId: FormatStyle, variant: InTextVariant = 'parenthetical', harvard?: HarvardVariant): string | null {
  return citationRecordInText(paperToCitationMetadata(paper), styleId, harvard)[variant]
}

// ── Completeness ────────────────────────────────────────────────────────────────────────────────────────
export type PaperField = 'authors' | 'year' | 'title' | 'containerTitle' | 'volume' | 'issue' | 'pages' | 'publisher' | 'doi' | 'url'

export const PAPER_FIELD_LABEL: Record<PaperField, string> = {
  authors: 'authors', year: 'year', title: 'title', containerTitle: 'journal', volume: 'volume', issue: 'issue', pages: 'pages',
  publisher: 'publisher', doi: 'DOI', url: 'URL',
}

const REQUIRED: Record<PaperType, readonly PaperField[]> = {
  'journal-article': ['authors', 'year', 'title', 'containerTitle'],
  preprint: ['authors', 'year', 'title'],
  book: ['authors', 'year', 'title'],
  chapter: ['authors', 'year', 'title', 'containerTitle'],
  'conference-paper': ['authors', 'year', 'title', 'containerTitle'],
  report: ['authors', 'year', 'title'],
  thesis: ['authors', 'year', 'title'],
  webpage: ['title', 'url'],
  other: ['authors', 'year', 'title'],
}
const RECOMMENDED: Record<PaperType, readonly PaperField[]> = {
  'journal-article': ['volume', 'issue', 'pages'],
  preprint: ['containerTitle', 'doi'],
  book: ['publisher'],
  chapter: ['publisher', 'pages'],
  'conference-paper': ['pages'],
  report: ['publisher'],
  thesis: ['publisher'],
  webpage: [],
  other: [],
}

export interface Completeness { missingRequired: PaperField[]; missingRecommended: PaperField[]; complete: boolean }

const isMissing = (paper: Paper, field: PaperField) => {
  const v = paper[field]
  return Array.isArray(v) ? v.length === 0 : v === undefined || v === null || String(v).trim() === ''
}

/** What a reference of this type still lacks. Required gaps make the reference wrong; recommended gaps only make it thin. */
export function getCompleteness(paper: Paper): Completeness {
  const missingRequired = REQUIRED[paper.type].filter(f => isMissing(paper, f))
  const missingRecommended = RECOMMENDED[paper.type].filter(f => isMissing(paper, f))
  return { missingRequired, missingRecommended, complete: missingRequired.length === 0 && missingRecommended.length === 0 }
}

/** "volume, issue, pages" for a warning line; empty when nothing is missing. */
export function missingLabel(c: Completeness): string {
  return [...c.missingRequired, ...c.missingRecommended].map(f => PAPER_FIELD_LABEL[f]).join(', ')
}
