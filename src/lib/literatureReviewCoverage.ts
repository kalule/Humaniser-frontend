// What limited the search, said specifically and only when it did. Pure, so the wording is tested. Replaces a tick-box that appeared on every review.

import type { ProviderOutcome } from './literatureReview'
import type { DiscoveryRun } from '../types/research'

export interface CoverageInput {
  providers: readonly ProviderOutcome[]
  /** The stored facts of the last search (per-database result limits). Absent from servers that predate them. */
  run?: Pick<DiscoveryRun, 'databases'> | null
  /** The server's rating of how much of the topic the papers cover: Low, Moderate or High. */
  coverageStatus: string
  dimensionsCoveredPct: number
  uncoveredDimensions: readonly string[]
}

export interface CoverageNote {
  /** One short clause each, such as "Consensus did not respond". Empty when nothing limited the search. */
  reasons: string[]
  /** The sentence to show, or null when there is nothing to say. */
  text: string | null
  /** The server will not add the papers until this is acknowledged (its coverage rating is Low). */
  needsAck: boolean
  /** The acknowledgement, in the same specific words, for the one case that needs a tick. */
  ackLabel: string
}

const list = (names: readonly string[]) => names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function coverageNote(i: CoverageInput): CoverageNote {
  const reasons: string[] = []

  const none = i.providers.filter(p => p.state === 'ProviderUnavailable' && p.count === 0).map(p => p.name)
  const some = i.providers.filter(p => p.state === 'ProviderUnavailable' && p.count > 0).map(p => p.name)
  if (none.length) reasons.push(`${list(none)} did not respond`)
  if (some.length) reasons.push(`${list(some)} answered only some searches`)

  // Enabled databases the run never reached because it hit its candidate limit first (an unavailable one is a different matter, and not a limit).
  const skipped = i.providers.filter(p => p.state === 'NotSearched' && /candidate limit/i.test(p.message)).map(p => p.name)
  if (skipped.length) reasons.push(`${list(skipped)} ${skipped.length === 1 ? 'was' : 'were'} not searched (the candidate limit was reached first)`)

  // A database whose searches returned all they were asked for may hold more. Name the limit, and the databases when it is not the same for all.
  const capped = i.providers
    .map(p => ({ name: p.name, run: i.run?.databases?.[p.id] }))
    .filter((c): c is { name: string; run: { limit: number; calls: number; callsAtLimit: number } } => !!c.run && c.run.callsAtLimit > 0)
  if (capped.length) {
    const limits = [...new Set(capped.map(c => c.run.limit))]
    reasons.push(limits.length === 1
      ? `results were capped at ${limits[0]} records per search for ${list(capped.map(c => c.name))}`
      : `results were capped per search (${capped.map(c => `${c.name} at ${c.run.limit}`).join(', ')})`)
  }

  const needsAck = i.coverageStatus === 'Low'
  if (needsAck) {
    const missing = i.uncoveredDimensions.slice(0, 3)
    const more = i.uncoveredDimensions.length - missing.length
    reasons.push(`only ${i.dimensionsCoveredPct}% of the topic's dimensions have papers${missing.length ? ` (none yet for ${list(missing)}${more > 0 ? ` and ${more} more` : ''})` : ''}`)
  }

  const joined = reasons.join('; ')
  return {
    reasons,
    text: reasons.length ? `${capitalise(joined)}. The review may miss relevant studies.` : null,
    needsAck,
    ackLabel: `I understand the review may miss relevant studies: ${joined}.`,
  }
}
