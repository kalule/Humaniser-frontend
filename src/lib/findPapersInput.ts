import type { PaperSearchMode } from '../types/webLibrary'

/** What the segmented control offers. DOI is a way of typing, not a server mode: a pasted DOI is always looked up exactly. */
export type SearchUiMode = PaperSearchMode | 'doi'

export const UI_MODES: { value: SearchUiMode; label: string; placeholder: string }[] = [
  { value: 'topic',  label: 'Topic',  placeholder: 'Ask a research question or enter keywords' },
  { value: 'title',  label: 'Title',  placeholder: 'Paper title' },
  { value: 'author', label: 'Author', placeholder: 'Author name' },
  { value: 'doi',    label: 'DOI',    placeholder: 'Paste a DOI, e.g. 10.1016/j.jbi.2022.104222' },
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
  const q = query.trim().replace(/^["“'](.*)["”']$/s, '$1').trim()
  return q === q.toLowerCase() ? q.charAt(0).toUpperCase() + q.slice(1) : q
}

/** Examples for a first visit: one question, one DOI. Each switches the mode it needs, then searches. */
export const EXAMPLES: { label: string; query: string; mode: SearchUiMode; icon: 'question' | 'doi' }[] = [
  { label: 'How do LLMs affect medical diagnosis?', query: 'How do LLMs affect medical diagnosis?', mode: 'topic', icon: 'question' },
  { label: '10.1016/j.jbi.2022.104222', query: '10.1016/j.jbi.2022.104222', mode: 'doi', icon: 'doi' },
]

/** Removes utm_* tracking parameters from a URL. Anything that is not a URL comes back unchanged. */
export function stripUtm(text: string): string {
  const t = text.trim()
  if (!/^https?:\/\//i.test(t) || /\s/.test(t)) return text
  try {
    const url = new URL(t)
    const keys = [...url.searchParams.keys()].filter(k => k.toLowerCase().startsWith('utm_'))
    if (keys.length === 0) return text
    keys.forEach(k => url.searchParams.delete(k))
    return url.toString()
  } catch { return text }
}

/** The widest screen at which paper details are an overlay; from this width they sit beside the page. */
export const SPLIT_VIEW_MIN_WIDTH = 1280
