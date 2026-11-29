import type { FetchedLiterature } from '../types/research'

export interface LiteratureCounts { documents: number; web: number; saved: number; total: number }

/** Web entries are the committed lines in the project's literature text, minus "[Library] …" document lines. */
export function webLines(literatureText: string): string[] {
  return literatureText.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('[Library] '))
}

export function isSavedSource(l: Pick<FetchedLiterature, 'source'>): boolean {
  return /saved/i.test(l.source ?? '')
}

export function countLiterature(
  selectedDocumentCount: number,
  literatureText: string,
  fetched: Pick<FetchedLiterature, 'source' | 'includedByStudent'>[],
): LiteratureCounts {
  const documents = selectedDocumentCount
  const web = webLines(literatureText).length
  const saved = fetched.filter(l => l.includedByStudent && isSavedSource(l)).length
  return { documents, web, saved, total: documents + web + saved }
}

/** Counts a source-mode tab shows: "Both" is the sum of the other two. Saved sources are not tied to a mode. */
export function tabCounts(c: LiteratureCounts): { documents: number; web: number; both: number } {
  return { documents: c.documents, web: c.web, both: c.documents + c.web }
}

/** Which sections hold approved content whose citations new sources could change. */
export function hasApprovedSections(sections: { status: string }[]): boolean {
  return sections.some(s => s.status === 'Approved')
}
