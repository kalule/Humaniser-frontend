import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../lib/utils'
import { PARTITION_LABEL, partitionSources, type PartitionId, type ResultsCounts } from '../../lib/deepResearchCounts'
import { bySourceYearDesc, type SourceGroup } from '../../lib/deepResearchView'
import { isSaved } from '../../lib/deepResearchResultsView'
import { SourceList } from './SourceList'

export type DrawerFilter = PartitionId | 'all'

const EMPTY: Record<DrawerFilter, string> = {
  all: 'No sources here yet.', cited: 'No source is cited yet.', contradicts: 'No accepted source contradicts your question.',
  noEffect: 'No accepted source reported finding no effect.', offTopic: 'No source was judged off-topic.', left: 'Nothing was left out.', other: 'Nothing else.',
}

interface Props {
  open: boolean
  onClose: () => void
  groups: SourceGroup[]
  counts: ResultsCounts
  citedIds: Set<string>
  numbers: Map<string, number>
  filter: DrawerFilter
  onFilter: (f: DrawerFilter) => void
  /** The source a citation chip opened: scrolled to and marked. */
  focusId: string | null
  addedIds: Set<string>
  busyId: string | null
  onCite: (g: SourceGroup) => void
  renderDetail: (g: SourceGroup) => ReactNode
}

/**
 * Every source, once, in a right-hand drawer (a full-screen sheet on a phone). The chips split the total, so their numbers
 * always add up to it. Esc closes it and keyboard focus goes back to whatever opened it.
 */
export function SourcesDrawer({ open, onClose, groups, counts, citedIds, numbers, filter, onFilter, focusId, addedIds, busyId, onCite, renderDetail }: Props) {
  const panel = useRef<HTMLElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const close = useRef(onClose)
  close.current = onClose

  // Opens: remember what had focus and move it in. Closes (or unmounts): put it back.
  useEffect(() => {
    if (!open) return
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    panel.current?.focus({ preventScroll: true })
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close.current() } }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener.current?.focus?.() }
  }, [open])

  useEffect(() => {
    if (!open || !focusId) return
    const el = document.getElementById(`drawer-source-${focusId}`)
    el?.scrollIntoView?.({ block: 'center' })
  }, [open, focusId, filter])

  if (!open) return null
  const parts = partitionSources(groups, citedIds)
  const listed = (filter === 'all' ? groups : parts[filter]).slice().sort((a, b) => (numbers.get(a.id) ?? 1e9) - (numbers.get(b.id) ?? 1e9) || bySourceYearDesc(a, b))
  const chips: { id: DrawerFilter; label: string; n: number }[] = [
    { id: 'all', label: 'All', n: counts.total },
    ...counts.parts.filter(p => p.n > 0 || p.id === filter).map(p => ({ id: p.id as DrawerFilter, label: p.label, n: p.n })),
  ]
  const note = (g: SourceGroup): string | undefined =>
    g.bucket === 'offTopic' ? (g.relevanceReason ?? undefined)
      : g.bucket === 'excluded' ? `Left out${g.exclusionReason ? `: ${g.exclusionReason}` : '.'}`
        : g.bucket === 'unassessed' ? 'Not reviewed before the research stopped.' : undefined

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-slate-900/30" onClick={onClose} aria-hidden="true" />
      <aside ref={panel} role="dialog" aria-modal="true" aria-labelledby="sources-drawer-title" tabIndex={-1} data-testid="sources-drawer"
        className="relative flex h-full w-full flex-col bg-white shadow-xl outline-none md:w-[480px]">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <h2 id="sources-drawer-title" className="text-[15px] font-semibold text-slate-900">Sources ({counts.total})</h2>
          <button type="button" onClick={onClose} aria-label="Close sources" title="Close (Esc)"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="shrink-0 border-b border-slate-100 px-4 py-3">
          <div role="group" aria-label="Filter sources" className="flex flex-wrap gap-1.5">
            {chips.map(c => (
              <button key={c.id} type="button" aria-pressed={filter === c.id} onClick={() => onFilter(c.id)}
                className={cn('min-h-8 rounded-full border px-3 text-[12px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
                  filter === c.id ? 'border-purple-accent bg-purple-tint text-purple-deep' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50')}>
                {c.label} <span className="tabular-nums">{c.n}</span>
              </button>
            ))}
          </div>
          {counts.citedElsewhere > 0 && filter !== 'cited' && (
            <p className="mt-2 text-[12px] text-slate-600">
              {counts.citedElsewhere} cited source{counts.citedElsewhere === 1 ? ' is' : 's are'} listed under {PARTITION_LABEL.contradicts} or {PARTITION_LABEL.noEffect}, so evidence against is never filed under Cited.
            </p>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
          {listed.length === 0
            ? <p className="py-4 text-[13px] text-slate-700">{EMPTY[filter]}</p>
            : <SourceList items={listed} numbers={numbers} variant="full" idPrefix="drawer-source" highlightId={focusId} note={note} label="Sources"
              actions={{ isAdded: g => isSaved(g, addedIds), busyId, onCite, renderDetail }} />}
        </div>
      </aside>
    </div>
  )
}
