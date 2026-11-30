import type { PaperSearchMode } from '../types/webLibrary'

/** What the segmented control offers. DOI is a way of typing, not a server mode: a pasted DOI is always looked up exactly. */
export type SearchUiMode = PaperSearchMode | 'doi'

export const UI_MODES: { value: SearchUiMode; label: string; placeholder: string }[] = [
  { value: 'topic',  label: 'Topic',  placeholder: 'Research question, topic or keywords' },
  { value: 'title',  label: 'Title',  placeholder: 'Paper title' },
  { value: 'author', label: 'Author', placeholder: 'Author name, e.g. Albert Bandura' },
  { value: 'doi',    label: 'DOI',    placeholder: 'Paste a DOI, e.g. 10.1111/j.1813-6982.2010.01250.x' },
]

const WHOLE_DOI = /^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)?(10\.\d{4,9}\/\S+)$/i

/** The bare DOI when the whole input is one (bare, "doi:" prefixed or a doi.org link); otherwise null. */
export function extractDoi(text: string): string | null {
  const m = WHOLE_DOI.exec(text.trim())
  return m ? m[1].replace(/[.,;]+$/, '') : null
}

/**
 * A recent search as shown: one that was typed entirely in lower case gets a capital first letter, so the
 * list reads evenly next to the examples. Anything with its own capitals (AI, HIV, Bandura) is left alone.
 */
export function displayRecent(query: string): string {
  const q = query.trim()
  return q === q.toLowerCase() ? q.charAt(0).toUpperCase() + q.slice(1) : q
}
