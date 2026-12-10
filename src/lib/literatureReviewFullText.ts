// Full text in the Extract sub-step: which sources have none, what that means for the evidence, and what a bulk lookup found. Pure, so tested alone.

import type { MatrixStudy } from './literatureMatrix'

export interface FullTextSummary {
  total: number
  /** Sources read from the abstract or details alone, in the order shown. */
  needText: MatrixStudy[]
  /** Of those, the ones with a DOI, the only ones a free-copy lookup can try. */
  lookupable: MatrixStudy[]
  /** True when most sources have no full text, which is what the banner leads with. */
  mostly: boolean
  /** The sentence for the banner, or null when every source has full text. */
  banner: string | null
}

const sources = (n: number) => `${n} ${n === 1 ? 'source' : 'sources'}`

/** Hidden rows (sources taken out of the review) are not counted: nothing will be extracted from them. */
export function fullTextSummary(rows: readonly MatrixStudy[], hidden: ReadonlySet<string> = new Set()): FullTextSummary {
  const shown = rows.filter(r => !hidden.has(r.id))
  const needText = shown.filter(r => r.material !== 'FullText')
  const lookupable = needText.filter(r => !!r.doi)
  const mostly = shown.length > 0 && needText.length * 2 > shown.length
  let banner: string | null = null
  if (needText.length > 0) {
    banner = mostly
      ? `Evidence will come from abstracts only for most sources (${needText.length} of ${shown.length}). Add full text for stronger extraction.`
      : `${sources(needText.length)} of ${shown.length} ${needText.length === 1 ? 'has' : 'have'} no full text, so ${needText.length === 1 ? 'its' : 'their'} evidence will come from the abstract only.`
  }
  return { total: shown.length, needText, lookupable, mostly, banner }
}

export interface LookupTally {
  found: number; notFound: number; failed: number; done: number; total: number; stopped: boolean
  /** The server's lookup limit was reached: the run stopped and the rest were not checked. */
  limited?: boolean
}

/** The line shown while the lookup runs and after it ends. A lookup costs no credits and uses no model. */
export function lookupSummary(t: LookupTally): string {
  if (t.done < t.total && !t.stopped) return `Looking for free copies: ${t.done} of ${t.total} checked, ${t.found} found.`
  const parts = [`${t.found} free ${t.found === 1 ? 'copy' : 'copies'} found`]
  if (t.notFound > 0) parts.push(`${t.notFound} had none`)
  if (t.failed > 0) parts.push(`${t.failed} could not be checked`)
  const rest = t.total - t.done
  if (t.limited && rest > 0) {
    return `${parts.join(', ')}. The lookup limit was reached, so ${rest} ${rest === 1 ? 'was' : 'were'} not checked. Wait a few minutes and look up again: sources already found are not looked up twice.`
  }
  return `${parts.join(', ')}${t.stopped && rest > 0 ? `; stopped with ${rest} left` : ''}. ${t.notFound > 0 ? 'Upload the PDF for any that matter.' : ''}`.trim()
}
