import type { InputType } from '../types/citation'

/** A DOI is "10.", a 4-9 digit registrant code, a slash and a suffix. */
const DOI_CORE = /10\.\d{4,9}\/[^\s"<>]+/i

export interface DetectedInput { type: InputType; value: string; label: string }

/** Strips a "doi:" prefix, doi.org links and trailing punctuation; null when the text has no DOI. */
export function normaliseDoi(raw: string): string | null {
  const text = raw.trim().replace(/^doi:\s*/i, '')
  const match = DOI_CORE.exec(text)
  if (!match) return null
  return match[0].replace(/[.,;)\]]+$/, '')
}

/**
 * Decides how one pasted item should be resolved. A bare DOI, "doi:" form or doi.org link is a DOI;
 * any other http(s) address with no spaces is an article URL; everything else is reference text.
 */
/** Drops utm_* and common click-tracking parameters; anything else in the address is kept. */
export function stripTracking(url: string): string {
  try {
    const u = new URL(url)
    for (const k of [...u.searchParams.keys()]) if (/^utm_/i.test(k) || /^(fbclid|gclid|mc_cid|mc_eid)$/i.test(k)) u.searchParams.delete(k)
    return u.toString()
  } catch { return url }
}

export function detectInput(raw: string): DetectedInput | null {
  const text = raw.trim()
  if (!text) return null
  const singleToken = !/\s/.test(text)
  const doi = normaliseDoi(text)
  const doiOnly = doi !== null && (singleToken || /^doi:\s*\S+$/i.test(text))
  if (doiOnly) return { type: 'doi', value: doi, label: 'DOI detected' }
  if (singleToken && /^https?:\/\/\S+$/i.test(text)) {
    const embedded = /^https?:\/\/(?:dx\.)?doi\.org\//i.test(text) ? doi : null
    return embedded ? { type: 'doi', value: embedded, label: 'DOI detected' } : { type: 'url', value: stripTracking(text), label: 'Web address detected' }
  }
  return { type: 'text', value: text, label: 'Reference text detected' }
}

/** One reference per line, or per blank-line-separated paragraph when paragraphs contain several lines. */
export function splitBulk(raw: string): string[] {
  const text = raw.replace(/\r\n?/g, '\n').trim()
  if (!text) return []
  const paragraphs = text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
  const multiLine = paragraphs.some(p => p.includes('\n'))
  const items = multiLine && paragraphs.length > 1
    ? paragraphs.map(p => p.replace(/\s*\n\s*/g, ' '))
    : text.split('\n').map(l => l.trim()).filter(Boolean)
  return items
}

/** Friendlier messages than the raw API text, keyed by what the user pasted and the HTTP status. */
export function describeResolveError(type: string, status: number | undefined, raw: string): string {
  if (type === 'doi' && status === 404) return "This DOI wasn't found. Check it or paste the reference text instead."
  if (status === 429) return 'The lookup service is busy. Wait a moment and try again.'
  if (type === 'text' && status === 422) return "We couldn't read that as a reference. Check the text, or paste a DOI instead."
  if (type === 'url') return "We couldn't read details from that page. Paste its DOI, or the reference text instead."
  if (status && status >= 500) return 'The lookup service is unavailable right now. Try again shortly.'
  return raw || 'Something went wrong. Try again.'
}

