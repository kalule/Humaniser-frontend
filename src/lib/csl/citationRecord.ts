import type { CitationDto, FormatStyle, ResolvedCitation, SaveCitationRequest } from '../../types/citation'
import { renderCslDocument, type CslSource } from './render'
import type { HarvardVariant } from './variants'

export type CitationMetadata = Pick<CitationDto, 'title' | 'authors' | 'itemType' | 'publicationYear' |
  'journalName' | 'publisher' | 'edition' | 'doi' | 'url' | 'volume' | 'issue' | 'pages'>

export function citationRecordSource(c: CitationMetadata, id: string): CslSource {
  return { id, title: c.title,
    authors: c.authors.map(a => [a.firstName, a.middleInitial, a.lastName].filter(Boolean).join(' ')).join('; '),
    authorDetails: c.authors.map(a => ({ family: a.lastName, given: [a.firstName, a.middleInitial].filter(Boolean).join(' ') })),
    year: c.publicationYear, venue: c.journalName, publisher: c.publisher, edition: c.edition, doi: c.doi, url: c.url,
    volume: c.volume, issue: c.issue, pages: c.pages, itemType: c.itemType }
}

/** Cached server labels are deliberately excluded: only structured metadata enters CSL. */
export function citationRecordReference(record: CitationMetadata, style: FormatStyle, variant?: HarvardVariant): string | null {
  try {
    return renderCslDocument([citationRecordSource(record, 'record')], [], style, ['record'], 'text', variant)
      .bibliography[0]?.text || null
  } catch { return null }
}

/** The same reference as HTML (journal and book titles in italics), for the preview and rich copy. */
export function citationRecordReferenceHtml(record: CitationMetadata, style: FormatStyle, variant?: HarvardVariant): string | null {
  try {
    const html = renderCslDocument([citationRecordSource(record, 'record')], [], style, ['record'], 'html', variant).bibliography[0]?.text
    if (!html) return null
    // Numbered styles put the label and the entry in sibling blocks; join them with one space so the rich and plain text agree.
    const flat = html.replace(/<\/div>\s*<div[^>]*csl-right-inline[^>]*>/i, ' ').replace(/<\/?div[^>]*>/gi, '').replace(/\s+/g, ' ').trim()
    return flat.replace(/<(?!\/?(?:i|b|em|strong|sup|sub)\b)[^>]*>/gi, '').replace(/<(i|b|em|strong|sup|sub)\s[^>]*>/gi, '<$1>')
  } catch { return null }
}

/** In-text forms for one record. Numeric styles (IEEE, Vancouver) have no narrative form. */
export function citationRecordInText(record: CitationMetadata, style: FormatStyle, variant?: HarvardVariant): { parenthetical: string | null; narrative: string | null } {
  const render = (narrative: boolean) => {
    try {
      return renderCslDocument([citationRecordSource(record, 'record')], [{ id: 'c', items: [{ sourceId: 'record' }], narrative }], style, [], 'text', variant)
        .citations.get('c') || null
    } catch { return null }
  }
  const numeric = style === 'ieee' || style === 'vancouver'
  return { parenthetical: render(false), narrative: numeric ? null : render(true) }
}

/** Save the same presets that the generator previews, without changing the API contract. */
export function cslCitationSaveRequest(record: ResolvedCitation): SaveCitationRequest | null {
  const cachedApa7 = citationRecordReference(record, 'apa7')
  const cachedHarvard = citationRecordReference(record, 'harvard')
  const cachedIeee = citationRecordReference(record, 'ieee')
  const cachedMla = citationRecordReference(record, 'mla')
  const cachedChicago = citationRecordReference(record, 'chicago')
  const cachedVancouver = citationRecordReference(record, 'vancouver')
  if (!cachedApa7 || !cachedHarvard || !cachedIeee || !cachedMla || !cachedChicago || !cachedVancouver) return null
  const { title, authors, itemType, publicationYear, journalName, publisher, edition, doi, url, volume, issue, pages } = record
  return { title, authors, itemType, publicationYear, journalName, publisher, edition, doi, url, volume, issue, pages,
    cachedApa7, cachedHarvard, cachedIeee, cachedMla, cachedChicago, cachedVancouver }
}
