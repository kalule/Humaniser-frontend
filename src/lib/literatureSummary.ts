import type { FetchedLiterature } from '../types/research'

export interface LiteratureCounts { documents: number; web: number; saved: number; total: number }

/** Web entries are the committed lines in the project's literature text, minus "[Library] …" document lines. */
export function webLines(literatureText: string): string[] {
  return literatureText.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('[Library] '))
}

type ChosenPaper = Pick<FetchedLiterature, 'title' | 'source' | 'includedByStudent' | 'doi'>

/**
 * The papers the student chose, wherever they came from. A paper the app had already found keeps its first source, so the
 * source does not say whether it was chosen (PS-16). One that came from a pasted reference or a chosen document is already
 * listed as that.
 */
export function chosenPapers<T extends ChosenPaper>(literatureText: string, fetched: T[]): T[] {
  const text = literatureText.toLowerCase()
  const listed = (value?: string) => !!value && value.trim().length > 6 && text.includes(value.trim().toLowerCase())
  return fetched.filter(l => l.includedByStudent && !listed(l.doi?.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')) && !listed(l.title))
}

export function countLiterature(
  selectedDocumentCount: number,
  literatureText: string,
  fetched: ChosenPaper[],
): LiteratureCounts {
  const documents = selectedDocumentCount
  const web = webLines(literatureText).length
  const saved = chosenPapers(literatureText, fetched).length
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
