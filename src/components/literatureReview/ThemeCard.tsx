import { useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import {
  ArrowDown, ArrowUp, BadgeCheck, ChevronDown, ChevronRight, CircleAlert, CircleCheck, GripVertical, Merge, Pencil, RefreshCw, Scissors,
  Trash2, TriangleAlert, XCircle,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import type { Evidence, PoolSource, SynthesisPoint, Theme } from '../../lib/literatureReview'
import {
  chipLabel, fixPointMessage, groupAdjacent, isIncluded, plural, POINT_KIND_LABELS, quoteLocation, showStance, themeCheck,
} from '../../lib/literatureReviewThemes'
import { ActionMenu } from './ActionMenu'
import { btn, inputClass } from './styles'

const STANCES = ['Supports', 'Contradicts', 'Mixed', 'Context']

export interface ThemeDrag { isDragging: boolean; isOver: boolean; onStart: (e: DragEvent) => void; onOver: (e: DragEvent) => void; onDrop: (e: DragEvent) => void; onEnd: () => void }

export interface ThemeCardProps {
  theme: Theme; index: number; count: number; pool: PoolSource[]; busy: boolean; expanded: boolean
  busyPointId: string | null
  coverage?: ReactNode
  drag: ThemeDrag
  onToggle: () => void
  onRename: (title: string, summary: string) => void
  onSources: (s: { literatureId: string; stance: string }[]) => void
  onSplit: (ids: string[]) => void
  onMerge: () => void
  onMove: (dir: -1 | 1) => void
  onDelete: () => void
  onInclude: (include: boolean) => void
  onRecheck: (pointId: string) => void
  onRemovePoint: (point: SynthesisPoint) => void
  onOpenSource: (literatureId: string, evidence?: Evidence) => void
}

/** The status pill: an icon and the words, never colour alone. Dark text on a light tint keeps it above WCAG AA contrast. */
export function CheckPill({ theme }: { theme: Pick<Theme, 'verificationState' | 'points'> }) {
  const c = themeCheck(theme)
  const tone = c.state === 'checked' ? 'border-green-700/40 bg-green-50 text-green-950' : c.state === 'partial' ? 'border-amber-700/40 bg-amber-50 text-amber-950' : 'border-red-700/40 bg-red-50 text-red-950'
  const Icon = c.state === 'checked' ? CircleCheck : c.state === 'partial' ? CircleAlert : TriangleAlert
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-semibold', tone)}>
      <Icon size={13} aria-hidden />{c.label}
    </span>
  )
}

export function ThemeCard(p: ThemeCardProps) {
  const { theme, index, count, pool, busy, expanded, drag } = p
  const [mode, setMode] = useState<'view' | 'rename' | 'split' | 'sources'>('view')
  const [title, setTitle] = useState(theme.title)
  const [summary, setSummary] = useState(theme.summary ?? '')
  const [picked, setPicked] = useState<string[]>([])
  const [stances, setStances] = useState<Record<string, string>>(() => Object.fromEntries(theme.sources.map(s => [s.literatureId, s.stance])))
  const check = themeCheck(theme)
  const included = isIncluded(theme) && check.state !== 'review'
  const bodyId = `lr-theme-body-${theme.id}`
  const uncertain = theme.sources.filter(s => s.nameUncertain)
  const sourceOf = (id: string) => theme.sources.find(s => s.literatureId === id)

  const openMode = (m: typeof mode) => {
    setTitle(theme.title); setSummary(theme.summary ?? ''); setPicked([])
    setStances(Object.fromEntries(theme.sources.map(s => [s.literatureId, s.stance])))
    setMode(m)
    if (!expanded) p.onToggle()
  }
  const handleKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp') { e.preventDefault(); p.onMove(-1) }
    else if (e.key === 'ArrowDown') { e.preventDefault(); p.onMove(1) }
  }

  return (
    <article
      aria-labelledby={`lr-theme-${theme.id}`} onDragOver={drag.onOver} onDrop={drag.onDrop}
      className={cn('rounded-xl border bg-white', drag.isOver ? 'border-purple-accent ring-2 ring-purple-accent/30' : 'border-slate-200', drag.isDragging && 'opacity-50')}
    >
      <div className="flex items-start gap-2 p-3 sm:p-4">
        <button
          type="button" draggable={!busy} onDragStart={drag.onStart} onDragEnd={drag.onEnd} onKeyDown={handleKey} disabled={busy}
          aria-label={`Reorder "${theme.title}". Drag, or press the up and down arrow keys.`}
          className="mt-0.5 cursor-grab rounded p-1 text-slate-600 outline-none hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-purple-accent/40 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <GripVertical size={16} aria-hidden />
        </button>

        <div className="min-w-0 flex-1">
          <h3 id={`lr-theme-${theme.id}`} className="text-[15px] font-semibold text-slate-900">
            <button type="button" onClick={p.onToggle} aria-expanded={expanded} aria-controls={bodyId}
              className="flex w-full items-start gap-1.5 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 [overflow-wrap:anywhere]">
              {expanded ? <ChevronDown size={16} className="mt-0.5 shrink-0" aria-hidden /> : <ChevronRight size={16} className="mt-0.5 shrink-0" aria-hidden />}
              <span>{theme.title}</span>
            </button>
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-[22px]">
            <CheckPill theme={theme} />
            <span className="text-[13px] text-slate-700">{plural(theme.sources.length, 'source')}</span>
            <label className={cn('inline-flex items-center gap-1.5 text-[13px] text-slate-800', check.state === 'review' && 'text-slate-600')}
              title={check.state === 'review' ? 'This theme needs review before it can be used in the outline.' : undefined}>
              <input type="checkbox" role="switch" checked={included} disabled={busy || check.state === 'review'} onChange={e => p.onInclude(e.target.checked)}
                aria-label={`Include "${theme.title}" in outline`} className="h-4 w-4 accent-purple-accent" />
              Include in outline
            </label>
          </div>
          {!expanded && theme.summary ? <p className="mt-1.5 line-clamp-1 pl-[22px] text-[13px] text-slate-700">{theme.summary}</p> : null}
        </div>

        <ActionMenu label={`Actions for "${theme.title}"`} disabled={busy} items={[
          { key: 'rename', label: 'Rename', icon: <Pencil size={14} aria-hidden />, onSelect: () => openMode('rename') },
          { key: 'sources', label: 'Edit sources', onSelect: () => openMode('sources') },
          { key: 'split', label: 'Split', icon: <Scissors size={14} aria-hidden />, onSelect: () => openMode('split'), disabled: theme.sources.length < 2 },
          { key: 'merge', label: 'Merge with…', icon: <Merge size={14} aria-hidden />, onSelect: p.onMerge, disabled: count < 2 },
          { key: 'up', label: 'Move up', icon: <ArrowUp size={14} aria-hidden />, onSelect: () => p.onMove(-1), disabled: index === 0, separated: true },
          { key: 'down', label: 'Move down', icon: <ArrowDown size={14} aria-hidden />, onSelect: () => p.onMove(1), disabled: index === count - 1 },
          { key: 'delete', label: 'Delete…', icon: <Trash2 size={14} aria-hidden />, onSelect: p.onDelete, danger: true, separated: true },
        ]} />
      </div>

      {expanded ? (
        <div id={bodyId} className="space-y-3 border-t border-slate-100 px-3 pb-4 pt-3 sm:px-4">
          {theme.summary && mode !== 'rename' ? <p className="text-[13px] text-slate-800">{theme.summary}</p> : null}
          {check.state === 'review' && theme.failureReason ? <p className="text-[13px] font-medium text-red-900">{fixPointMessage(theme.failureReason)}</p> : null}
          {p.coverage}

          <div>
            <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-700">Sources</p>
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {theme.sources.map(s => (
                <li key={s.literatureId}>
                  <button type="button" onClick={() => p.onOpenSource(s.literatureId)} title={s.authors ? `${s.authors} · ${s.title}` : s.title}
                    aria-label={`${chipLabel(s)}${showStance(s.stance) ? `, ${s.stance.toLowerCase()}` : ''}. Open source record.`}
                    className="inline-flex items-center rounded-full border border-slate-300 bg-slate-50 px-2 py-0.5 text-[12px] font-medium text-slate-900 outline-none hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-purple-accent/40">
                    {chipLabel(s)}{showStance(s.stance) ? <span className="ml-1 font-semibold text-amber-900">· {s.stance.toLowerCase()}</span> : null}
                    {s.nameUncertain ? <TriangleAlert size={12} className="ml-1 text-amber-800" aria-hidden /> : null}
                  </button>
                </li>
              ))}
            </ul>
            {uncertain.length > 0 ? (
              <p className="mt-1.5 text-[12px] text-amber-950" role="note">
                <TriangleAlert size={12} className="mr-1 inline" aria-hidden />
                Check the author name for {uncertain.map(s => `${s.authors.split(/[;,]/)[0]?.trim() || s.title} (${s.year ?? 'n.d.'})`).join(', ')}: the order of the name in the record is unclear, so the surname shown may be wrong.
              </p>
            ) : null}
          </div>

          {mode === 'rename' ? (
            <form className="space-y-2" onSubmit={e => { e.preventDefault(); p.onRename(title, summary); setMode('view') }} onKeyDown={e => { if (e.key === 'Escape') setMode('view') }}>
              <label htmlFor={`lr-tt-${theme.id}`} className="sr-only">Theme title</label>
              <input id={`lr-tt-${theme.id}`} autoFocus value={title} maxLength={160} onChange={e => setTitle(e.target.value)} className={inputClass} />
              <label htmlFor={`lr-ts-${theme.id}`} className="sr-only">Theme summary</label>
              <textarea id={`lr-ts-${theme.id}`} value={summary} rows={2} maxLength={4000} onChange={e => setSummary(e.target.value)} className={inputClass} />
              <div className="flex gap-2"><button type="submit" disabled={!title.trim()} className={btn.small}>Save</button><button type="button" onClick={() => setMode('view')} className={btn.small}>Cancel</button></div>
            </form>
          ) : null}
          {mode === 'split' ? (
            <fieldset className="space-y-1.5">
              <legend className="text-[13px] font-medium text-slate-900">Move these sources to a new theme</legend>
              {theme.sources.map(s => (
                <label key={s.literatureId} className="flex items-start gap-2 text-[13px]"><input type="checkbox" checked={picked.includes(s.literatureId)} onChange={e => setPicked(v => e.target.checked ? [...v, s.literatureId] : v.filter(x => x !== s.literatureId))} className="mt-0.5" />{s.title}</label>
              ))}
              <div className="flex gap-2"><button type="button" disabled={picked.length === 0 || picked.length === theme.sources.length} onClick={() => { p.onSplit(picked); setMode('view') }} className={btn.small}>Split</button><button type="button" onClick={() => setMode('view')} className={btn.small}>Cancel</button></div>
            </fieldset>
          ) : null}
          {mode === 'sources' ? (
            <fieldset className="space-y-1.5">
              <legend className="text-[13px] font-medium text-slate-900">Sources in this theme</legend>
              {pool.map(s => (
                <div key={s.id} className="flex flex-wrap items-center gap-2 text-[13px]">
                  <label className="flex min-w-0 flex-1 items-start gap-2"><input type="checkbox" checked={s.id in stances} onChange={e => setStances(v => { const n = { ...v }; if (e.target.checked) n[s.id] = 'Supports'; else delete n[s.id]; return n })} className="mt-0.5" /><span className="[overflow-wrap:anywhere]">{s.title}</span></label>
                  {s.id in stances ? (
                    <select aria-label={`Stance of "${s.title}"`} value={stances[s.id]} onChange={e => setStances(v => ({ ...v, [s.id]: e.target.value }))} className={inputClass + ' w-auto py-1 text-[13px]'}>
                      {STANCES.map(st => <option key={st} value={st}>{st}</option>)}
                    </select>
                  ) : null}
                </div>
              ))}
              <div className="flex gap-2"><button type="button" onClick={() => { p.onSources(Object.entries(stances).map(([literatureId, stance]) => ({ literatureId, stance }))); setMode('view') }} className={btn.small}>Save sources</button><button type="button" onClick={() => setMode('view')} className={btn.small}>Cancel</button></div>
            </fieldset>
          ) : null}

          <div className="space-y-3">
            {groupAdjacent(theme.points).map((g, gi) => (
              <div key={`${g.kind}-${gi}`}>
                <p className="text-[13px] font-semibold text-slate-900">{POINT_KIND_LABELS[g.kind] ?? g.kind}</p>
                <ul className="mt-1 space-y-2.5">
                  {g.points.map(pt => (
                    <PointRow key={pt.id} point={pt} theme={theme} busy={busy || p.busyPointId === pt.id} working={p.busyPointId === pt.id}
                      onRecheck={() => p.onRecheck(pt.id)} onRemove={() => p.onRemovePoint(pt)} onOpenSource={p.onOpenSource} sourceOf={sourceOf} />
                  ))}
                </ul>
              </div>
            ))}
            {theme.points.length === 0 ? <p className="text-[13px] text-slate-700">This theme has no points.</p> : null}
          </div>
        </div>
      ) : null}
    </article>
  )
}

function PointRow({ point, theme, busy, working, onRecheck, onRemove, onOpenSource, sourceOf }: {
  point: SynthesisPoint; theme: Theme; busy: boolean; working: boolean
  onRecheck: () => void; onRemove: () => void; onOpenSource: (literatureId: string, evidence?: Evidence) => void
  sourceOf: (id: string) => Theme['sources'][number] | undefined
}) {
  const [more, setMore] = useState(false)
  const first = point.evidence[0]
  const rest = point.evidence.slice(1)
  const cite = (e: Evidence) => {
    const s = sourceOf(e.source)
    return `${s ? chipLabel(s) : 'A source no longer in the review'} · ${quoteLocation(e.field)}`
  }
  const target = first?.source ?? point.sourceIds[0] ?? theme.sources[0]?.literatureId

  return (
    <li className={cn('rounded-lg border-l-[3px] py-0.5 pl-3', point.verified ? 'border-green-700' : 'border-red-700')}>
      <p className="text-[13px] text-slate-900">{point.text}</p>
      <p className={cn('mt-1 inline-flex items-center gap-1 text-[12px] font-semibold', point.verified ? 'text-green-900' : 'text-red-900')}>
        {point.verified
          ? <><BadgeCheck size={13} aria-hidden />Verified</>
          : <><XCircle size={13} aria-hidden />Not verified (excluded from draft)</>}
      </p>

      {point.verified && first ? (
        <>
          <blockquote className="mt-1 border-l-2 border-slate-300 pl-3 text-[13px] text-slate-800">
            “{first.quote}”
            <footer className="mt-0.5 text-[12px] text-slate-700">{cite(first)}</footer>
          </blockquote>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <button type="button" onClick={() => onOpenSource(first.source, first)} className={cn(btn.link, 'text-[12px]')}>View source passage</button>
            {rest.length > 0 ? (
              <button type="button" aria-expanded={more} onClick={() => setMore(m => !m)} className={cn(btn.link, 'text-[12px] no-underline hover:underline')}>
                {more ? 'Hide' : `${rest.length} more ${rest.length === 1 ? 'quote' : 'quotes'}`}
              </button>
            ) : null}
          </div>
          {more ? (
            <ul className="mt-1 space-y-1.5">
              {rest.map((e, i) => (
                <li key={i}><blockquote className="border-l-2 border-slate-300 pl-3 text-[13px] text-slate-800">“{e.quote}”<footer className="mt-0.5 text-[12px] text-slate-700">{cite(e)}</footer></blockquote></li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}

      {!point.verified ? (
        <>
          <p className="mt-1 text-[13px] text-red-950">{fixPointMessage(point.failureReason) || 'This point could not be checked against the sources.'} It is not used in the draft.</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {target ? <button type="button" disabled={busy} onClick={() => onOpenSource(target, first)} className={btn.small}>View source passage</button> : null}
            <button type="button" disabled={busy} onClick={onRecheck} className={btn.small}><RefreshCw size={13} className={working ? 'animate-spin' : undefined} aria-hidden />{working ? 'Checking…' : 'Re-check'}</button>
            <button type="button" disabled={busy} onClick={onRemove} className={btn.small}><Trash2 size={13} aria-hidden />Remove point</button>
          </div>
        </>
      ) : null}
    </li>
  )
}
