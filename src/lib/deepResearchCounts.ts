import { useMemo } from 'react'
import type { DeepResearchSession } from '../api/deepResearch'
import { idsOf, savableSources, type SourceGroup } from './deepResearchView'

// The ONE place the Deep Research results page gets its numbers from. Components read this; none of them counts anything.
//
// Two kinds of number live here, and they are kept apart on purpose:
//  - the server's counts (found, accepted, cited, contradicts, noEffect, offTopic, leftOut), used for the header and the
//    "How this was researched" funnel. Nothing is estimated; when an old response has no counts, they are read off the list.
//  - the drawer's partition: every source in exactly one of Cited / Contradicts / No effect / Off-topic / Left out / Other, so
//    the chips always add up to the total. The server's counts overlap (a cited source can also be one that contradicts),
//    which is why they cannot be used as chips.

export type PartitionId = 'cited' | 'contradicts' | 'noEffect' | 'offTopic' | 'left' | 'other'

export const PARTITION_LABEL: Record<PartitionId, string> = {
  cited: 'Cited', contradicts: 'Contradicts', noEffect: 'No effect', offTopic: 'Off-topic', left: 'Left out', other: 'Other',
}
/** The order the chips are shown in. */
export const PARTITION_ORDER: PartitionId[] = ['cited', 'contradicts', 'noEffect', 'offTopic', 'left', 'other']

const acceptedStance = (g: SourceGroup, stance: 'Contradicts' | 'NoEffect', polarity: 'Contradicts' | 'Null') =>
  g.links.some(l => l.decision === 'Accepted' && (l.stance ? l.stance === stance : l.polarity === polarity))

export const isCited = (g: SourceGroup, citedIds: Set<string>): boolean => idsOf(g).some(id => citedIds.has(id))

/**
 * Which chip a source belongs to. Counter-evidence is checked first so it is never buried under "Cited": a cited source that
 * contradicts the question is listed under Contradicts (and is still numbered as a citation in the text).
 */
export function partitionOf(g: SourceGroup, citedIds: Set<string>): PartitionId {
  if (g.bucket === 'offTopic') return 'offTopic'
  if (g.bucket === 'excluded' || g.bucket === 'unassessed') return 'left'
  if (acceptedStance(g, 'Contradicts', 'Contradicts')) return 'contradicts'
  if (acceptedStance(g, 'NoEffect', 'Null')) return 'noEffect'
  if (isCited(g, citedIds)) return 'cited'
  return 'other'
}

export function partitionSources(groups: SourceGroup[], citedIds: Set<string>): Record<PartitionId, SourceGroup[]> {
  const out: Record<PartitionId, SourceGroup[]> = { cited: [], contradicts: [], noEffect: [], offTopic: [], left: [], other: [] }
  for (const g of groups) out[partitionOf(g, citedIds)].push(g)
  return out
}

export interface ResultsCounts {
  found: number
  accepted: number
  cited: number
  contradicts: number
  noEffect: number
  offTopic: number
  leftOut: number
  /** Where the numbers came from: the server's counts, or the list when an older response had none. */
  source: 'server' | 'list'
  /** Everything in the drawer. The "All" chip. */
  total: number
  /** The chips; their numbers add up to `total`. */
  parts: { id: PartitionId; label: string; n: number }[]
  /** Cited sources that are listed under Contradicts or No effect, so the Cited chip can say why it is smaller than "cited". */
  citedElsewhere: number
}

export function deepResearchCounts(
  serverCounts: NonNullable<DeepResearchSession['result']>['counts'] | undefined,
  groups: SourceGroup[],
  citedIds: Set<string>,
): ResultsCounts {
  const part = partitionSources(groups, citedIds)
  const parts = PARTITION_ORDER.map(id => ({ id, label: PARTITION_LABEL[id], n: part[id].length }))
  const total = groups.length
  const citedElsewhere = [...part.contradicts, ...part.noEffect].filter(g => isCited(g, citedIds)).length
  const used = groups.filter(g => g.bucket === 'used')
  const derived = {
    found: total, accepted: used.length, cited: groups.filter(g => isCited(g, citedIds)).length,
    contradicts: groups.filter(g => acceptedStance(g, 'Contradicts', 'Contradicts')).length,
    noEffect: groups.filter(g => acceptedStance(g, 'NoEffect', 'Null')).length,
    offTopic: part.offTopic.length, leftOut: part.left.length,
  }
  const c = serverCounts
  return c
    ? { found: c.found, accepted: c.accepted, cited: c.cited, contradicts: c.contradicts, noEffect: c.noEffect, offTopic: c.offTopic, leftOut: c.leftOut,
        source: 'server', total, parts, citedElsewhere }
    : { ...derived, source: 'list', total, parts, citedElsewhere }
}

/**
 * What the two save actions would save, so the labels and the actions read the same numbers. "Cited" is the accepted, verified
 * sources the report cites; "accepted" is every accepted, verified source. Sources already saved to the references are left out
 * of both, which is why these can be smaller than `counts.cited` and `counts.accepted`.
 */
export interface SavePlan { cited: SourceGroup[]; accepted: SourceGroup[] }

export function savePlan(groups: SourceGroup[], citedIds: Set<string>, savedIds: Set<string>): SavePlan {
  const accepted = savableSources(groups, savedIds)
  return { cited: accepted.filter(g => isCited(g, citedIds)), accepted }
}

/** What the save toast says: how many were saved and how many were already there. */
export function savedToastMessage({ added, already, failed }: { added: number; already: number; failed: number }): { ok: boolean; text: string } {
  const there = already > 0 ? `${already} already in your references` : ''
  if (failed > 0) return { ok: false, text: `${[`${added} saved`, there].filter(Boolean).join(', ')}, but ${failed} could not be added.` }
  if (added === 0) return { ok: true, text: `All ${already} already in your references.` }
  return { ok: true, text: `${[`${added} saved`, there].filter(Boolean).join(', ')}.` }
}

/** The page's numbers, computed once per change of data. */
export function useDeepResearchCounts(session: Pick<DeepResearchSession, 'result'>, groups: SourceGroup[], citedIds: Set<string>): ResultsCounts {
  const server = session.result?.counts ?? undefined
  return useMemo(() => deepResearchCounts(server, groups, citedIds), [server, groups, citedIds])
}
