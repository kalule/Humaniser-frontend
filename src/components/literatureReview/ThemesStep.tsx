import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import toast from 'react-hot-toast'
import { literatureReviewApi } from '../../api/literatureReview'
import { useConfirm } from '../ui/ConfirmDialog'
import { errorMessage, isRunActive, type Evidence, type Gap, type Outline, type PoolSource, type Review, type SynthesisPoint, type Theme } from '../../lib/literatureReview'
import {
  applyOverlay, countLine, EMPTY_OVERLAY, moveItem, plural, runStage, themesFooter, UNPLACED_GAP_TYPE, type Overlay,
} from '../../lib/literatureReviewThemes'
import { Chip, Loading, Notice, Panel, RunBanner } from './ui'
import { btn } from './styles'
import { useRunPoll } from '../../hooks/useRunPoll'
import { SourceCheckPanel, ThinThemeBar } from './SourceCheck'
import { useSourceCheck } from '../../hooks/useSourceCheck'
import { ThemeCard } from './ThemeCard'
import { MergeDialog, SourcePassageDialog } from './ThemeDialogs'
import { CoverageLine, HowChecked, RunProgress, ThemeSkeletons } from './ThemesParts'
import { StepFooter } from './StepFooter'

/** How long Delete and Merge can be undone. The change is only sent to the server when this runs out (or the student leaves the page). */
export const UNDO_MS = 8000

interface PendingOp { key: string; kind: 'delete' | 'merge'; themeId: string; otherId?: string; phase: 'pending' | 'committing'; commit: () => Promise<unknown>; message: string }

/**
 * Step 4: themes across the sources, each point checked word for word against the extracted passages. Points that failed the checks are
 * shown with the reason and what can be done, and are never used in the draft. The step's one primary action, "Build the outline", is in
 * the shared sticky footer.
 */
export function ThemesStep({ review, onChanged, onNext, onBack }: { review: Review; onChanged: () => void; onNext: () => void; onBack?: () => void }) {
  const [themes, setThemes] = useState<Theme[] | null>(null)
  const [gaps, setGaps] = useState<Gap[]>([])
  const [pool, setPool] = useState<PoolSource[]>([])
  const [outline, setOutline] = useState<Outline | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [ops, setOps] = useState<PendingOp[]>([])
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  const [busyPointId, setBusyPointId] = useState<string | null>(null)
  const [mergeFor, setMergeFor] = useState<Theme | null>(null)
  const [passage, setPassage] = useState<{ theme: Theme | null; literatureId: string; evidence?: Evidence } | null>(null)
  const [announce, setAnnounce] = useState('')
  const [extracted, setExtracted] = useState<number | null>(null)
  const { confirm, dialog } = useConfirm()
  const [checkKey, setCheckKey] = useState(0)
  const { check } = useSourceCheck(review.id, checkKey)
  const timers = useRef(new Map<string, number>())
  const opsRef = useRef<PendingOp[]>([])
  opsRef.current = ops

  const load = useCallback(async () => {
    try {
      const [t, g, p, o, x] = await Promise.all([
        literatureReviewApi.themes(review.id), literatureReviewApi.gaps(review.id), literatureReviewApi.sources(review.id), literatureReviewApi.outline(review.id),
        literatureReviewApi.extraction(review.id).catch(() => null),
      ])
      setThemes(t); setGaps(g); setPool(p); setOutline(o); setExtracted(x ? x.extracted : null); setCheckKey(k => k + 1)
    } catch (e) { setError(errorMessage(e, 'The themes could not be loaded.')) }
  }, [review.id])
  useEffect(() => { void load() }, [load])
  const fetchRun = useCallback(() => literatureReviewApi.latestRun(review.id, 'Themes'), [review.id])
  const { run, setRun } = useRunPoll(fetchRun, () => { void load().then(() => setAnnounce('Themes are ready.')); onChanged() })
  const running = isRunActive(run)

  // Announce each stage of the run once, politely.
  const stageLabel = running && run ? runStage(run).label : null
  useEffect(() => { if (stageLabel) setAnnounce(stageLabel) }, [stageLabel])

  // ── pending changes (undo) ────────────────────────────────────────────────────────────────────────
  const overlay: Overlay = useMemo(() => ({
    deleted: ops.filter(o => o.kind === 'delete').map(o => o.themeId),
    merges: ops.filter(o => o.kind === 'merge').map(o => ({ baseId: o.themeId, otherId: o.otherId! })),
  }), [ops])
  const view = useMemo(() => (themes ? applyOverlay(themes, ops.length ? overlay : EMPTY_OVERLAY) : null), [themes, overlay, ops.length])

  const commit = useCallback(async (key: string) => {
    const op = opsRef.current.find(o => o.key === key)
    if (!op || op.phase === 'committing') return
    window.clearTimeout(timers.current.get(key)); timers.current.delete(key)
    toast.dismiss(key)
    setOps(list => list.map(o => (o.key === key ? { ...o, phase: 'committing' } : o)))
    try { await op.commit(); await load(); onChanged() } catch (e) { setError(errorMessage(e, 'The change could not be saved.')); await load() }
    finally { setOps(list => list.filter(o => o.key !== key)) }
  }, [load, onChanged])
  const flush = useCallback(async () => { await Promise.all(opsRef.current.filter(o => o.phase === 'pending').map(o => commit(o.key))) }, [commit])
  // Leaving the page applies what is pending: the student asked for it, and Undo only exists on this page.
  useEffect(() => () => { for (const o of opsRef.current) if (o.phase === 'pending') { window.clearTimeout(timers.current.get(o.key)); void o.commit().catch(() => {}) } }, [])

  const undo = (key: string) => {
    window.clearTimeout(timers.current.get(key)); timers.current.delete(key)
    toast.dismiss(key)
    setOps(list => list.filter(o => o.key !== key))
    setAnnounce('Undone. The change was not made.')
  }
  const schedule = (op: Omit<PendingOp, 'phase'>) => {
    setOps(list => [...list, { ...op, phase: 'pending' }])
    timers.current.set(op.key, window.setTimeout(() => void commit(op.key), UNDO_MS))
    setAnnounce(op.message)
    toast.custom(() => (
      <div role="status" className="flex items-center gap-3 rounded-lg bg-slate-900 px-4 py-2.5 text-[13px] text-white shadow-lg">
        <span>{op.message}</span>
        <button type="button" onClick={() => undo(op.key)} className="rounded px-1.5 py-0.5 font-semibold text-purple-200 underline outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-white">Undo</button>
      </div>
    ), { id: op.key, duration: UNDO_MS })
  }

  // ── actions ───────────────────────────────────────────────────────────────────────────────────────
  const act = async (fn: () => Promise<unknown>, fallback: string, said?: string) => {
    await flush()
    setBusy(true)
    setError(null)
    try { await fn(); await load(); onChanged(); if (said) setAnnounce(said) } catch (e) { setError(errorMessage(e, fallback)) } finally { setBusy(false) }
  }
  const synthesise = async () => {
    if (themes && themes.length > 0 && !(await confirm({ title: 'Find themes again?', message: 'Themes found by AI are replaced. Themes you created or edited are kept. This uses 10 credits.', confirmLabel: 'Find themes again' }))) return
    await flush()
    setBusy(true)
    setError(null)
    try { setRun(await literatureReviewApi.synthesise(review.id)) } catch (e) { setError(errorMessage(e, 'Themes could not be started.')) } finally { setBusy(false) }
  }
  const cancelRun = async () => {
    if (!run) return
    setCancelling(true)
    try { setRun(await literatureReviewApi.cancelRun(review.id, run.id)); setAnnounce('Cancelled. Nothing was saved or charged.') } catch (e) { setError(errorMessage(e, 'The run could not be cancelled.')) } finally { setCancelling(false) }
  }
  const buildOutline = () => act(async () => setOutline(await literatureReviewApi.buildOutline(review.id)), 'The outline could not be built.', 'Outline built.')

  const requestDelete = async (t: Theme) => {
    const ok = await confirm({
      title: `Delete “${t.title}”?`,
      message: `This removes the theme with its ${plural(t.points.length, 'point')}. Your sources stay in the review. You can undo for a few seconds afterwards.`,
      confirmLabel: 'Delete theme', tone: 'danger',
    })
    if (!ok) return
    schedule({ key: `delete-${t.id}`, kind: 'delete', themeId: t.id, message: `Deleted “${t.title}”.`, commit: () => literatureReviewApi.deleteTheme(review.id, t.id) })
  }
  const confirmMerge = (base: Theme, otherId: string) => {
    const other = themes?.find(t => t.id === otherId)
    setMergeFor(null)
    if (!other) return
    schedule({ key: `merge-${base.id}-${otherId}`, kind: 'merge', themeId: base.id, otherId, message: `Merged “${other.title}” into “${base.title}”.`, commit: () => literatureReviewApi.mergeThemes(review.id, [base.id, otherId]) })
  }

  const persistOrder = async (ids: string[]) => {
    await flush()
    setThemes(prev => (prev ? ids.map(id => prev.find(t => t.id === id)!).filter(Boolean) : prev))
    try { await literatureReviewApi.reorderThemes(review.id, ids); setAnnounce('Order saved.') } catch (e) { setError(errorMessage(e, 'The order could not be saved.')) }
    await load()
  }
  const move = (from: number, to: number) => {
    if (!themes) return
    const order = themes.map(t => t.id)
    const next = moveItem(order, from, to)
    if (next === order) return
    const t = themes[from]
    setAnnounce(`Moved “${t.title}” to position ${to + 1} of ${themes.length}.`)
    void persistOrder(next)
  }

  const recheck = async (t: Theme, pointId: string) => {
    setBusyPointId(pointId); setError(null)
    try {
      const updated = await literatureReviewApi.recheckPoint(review.id, t.id, pointId)
      setThemes(prev => prev?.map(x => (x.id === updated.id ? updated : x)) ?? prev)
      const p = updated.points.find(x => x.id === pointId)
      setAnnounce(p?.verified ? 'The point now passes its checks and is included.' : 'The point still does not pass its checks.')
      setCheckKey(k => k + 1); onChanged()
    } catch (e) { setError(errorMessage(e, 'The point could not be re-checked.')) } finally { setBusyPointId(null) }
  }
  const removePoint = async (t: Theme, p: SynthesisPoint) => {
    const ok = await confirm({ title: 'Remove this point?', message: `“${p.text.length > 140 ? `${p.text.slice(0, 140)}…` : p.text}” is deleted from “${t.title}”.`, confirmLabel: 'Remove point', tone: 'danger' })
    if (ok) await act(() => literatureReviewApi.removePoint(review.id, t.id, p.id), 'The point could not be removed.', 'Point removed.')
  }
  const addToTheme = (literatureId: string, themeId: string) => {
    const t = themes?.find(x => x.id === themeId)
    if (!t) return
    const sources = [...t.sources.map(s => ({ literatureId: s.literatureId, stance: s.stance })), { literatureId, stance: 'Supports' }]
    void act(() => literatureReviewApi.setThemeSources(review.id, themeId, sources), 'The source could not be added.', `Added to “${t.title}”.`)
  }
  const newTheme = (literatureId: string) =>
    void act(() => literatureReviewApi.createTheme(review.id, { title: 'New theme', sources: [{ literatureId, stance: 'Supports' }] }), 'The theme could not be created.', 'New theme created. Rename it and add a second source.')

  const toggle = (id: string) => setExpanded(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const dragFor = (t: Theme, index: number) => ({
    isDragging: dragId === t.id, isOver: overId === t.id && dragId !== t.id,
    onStart: (e: DragEvent) => { setDragId(t.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.id) },
    onOver: (e: DragEvent) => { if (dragId) { e.preventDefault(); setOverId(t.id) } },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      const from = (view ?? []).findIndex(x => x.id === dragId)
      setDragId(null); setOverId(null)
      if (from >= 0) move(from, index)
    },
    onEnd: () => { setDragId(null); setOverId(null) },
  })

  if (!view && !error) return <Panel><Loading /></Panel>
  const list = view ?? []
  const footer = themesFooter(view, { running, outlineBuilt: !!outline, busy })
  const failedRun = !running && run?.status === 'Failed'
  const passage_ = passage ? { source: pool.find(p => p.id === passage.literatureId), themeSource: passage.theme?.sources.find(s => s.literatureId === passage.literatureId) } : null

  return (
    <div>
      <p role="status" aria-live="polite" className="sr-only" data-testid="themes-announce">{announce}</p>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-3">
          <Panel title="Themes across your sources" id="lr-themes"
            description="Each theme rests on at least two sources, and every point quotes them word for word."
            actions={list.length > 0 ? <button type="button" onClick={() => void synthesise()} disabled={busy || running} className={btn.secondary}>Find themes again</button> : null}>
            <div className="space-y-2">
              {running && run ? <RunProgress run={run} onCancel={() => void cancelRun()} cancelling={cancelling} /> : null}
              {!running && run ? <RunBanner run={run} label="Finding themes" /> : null}
              {failedRun ? <div><button type="button" onClick={() => void synthesise()} disabled={busy} className={btn.secondary}>Try again</button>{list.length > 0 ? <span className="ml-2 text-[13px] text-slate-700">Your {plural(list.length, 'theme')} {list.length === 1 ? 'is' : 'are'} kept.</span> : null}</div> : null}
              {error ? <Notice tone="error">{error} {themes === null ? <button type="button" onClick={() => { setError(null); void load() }} className={btn.link}>Try again</button> : null}</Notice> : null}
              {list.length > 0 ? <p className="text-[13px] font-medium text-slate-900" data-testid="themes-count-line">{countLine(list)}</p> : null}
              {list.length > 0 ? <HowChecked /> : null}
              {list.length > 0 ? <CoverageLine themes={list} pool={pool} gaps={gaps} extracted={check?.extracted ?? extracted} busy={busy || running} onAdd={addToTheme} onNewTheme={newTheme} /> : null}
              {list.length === 0 && !running && themes ? (
                <div className="space-y-2">
                  <p className="text-[14px] text-slate-800">No themes yet. Themes are found from the evidence extracted in the previous step.</p>
                  <button type="button" onClick={() => void synthesise()} disabled={busy} className={btn.secondary}>Find themes (10 credits)</button>
                </div>
              ) : null}
            </div>
          </Panel>

          {list.length === 0 && running ? <ThemeSkeletons /> : null}
          <ul className="space-y-3">
            {list.map((t, i) => (
              <li key={t.id}>
                <ThemeCard
                  theme={t} index={i} count={list.length} pool={pool} busy={busy || running} expanded={expanded.has(t.id)} busyPointId={busyPointId}
                  coverage={<ThinThemeBar reviewId={review.id} coverage={check?.themes.find(c => c.themeId === t.id)} busy={busy || running} onSearched={onChanged} />}
                  drag={dragFor(t, i)} onToggle={() => toggle(t.id)}
                  onRename={(title, summary) => void act(() => literatureReviewApi.updateTheme(review.id, t.id, { title, summary }), 'The theme could not be saved.', 'Theme saved.')}
                  onSources={sources => void act(() => literatureReviewApi.setThemeSources(review.id, t.id, sources), 'The sources could not be changed.', 'Sources saved.')}
                  onSplit={ids => void act(() => literatureReviewApi.splitTheme(review.id, t.id, ids), 'The theme could not be split.', 'Theme split.')}
                  onMerge={() => setMergeFor(t)} onMove={dir => move(i, i + dir)} onDelete={() => void requestDelete(t)}
                  onInclude={include => void act(() => literatureReviewApi.updateTheme(review.id, t.id, { includeInOutline: include }), 'The change could not be saved.', include ? `“${t.title}” is in the outline.` : `“${t.title}” is left out of the outline.`)}
                  onRecheck={id => void recheck(t, id)} onRemovePoint={p => void removePoint(t, p)}
                  onOpenSource={(literatureId, evidence) => setPassage({ theme: t, literatureId, evidence })}
                />
              </li>
            ))}
          </ul>
        </div>

        <aside className="space-y-3" aria-label="Gaps and outline">
          <SourceCheckPanel reviewId={review.id} check={check} />
          <GapsCard reviewId={review.id} gaps={gaps.filter(g => g.gapType !== UNPLACED_GAP_TYPE)} onChanged={() => void load()} />
          <Panel title="Outline" id="lr-outline-preview" description="Built from the themes in the outline. You edit it in the next step.">
            {outline ? (
              <>
                <ol className="list-decimal space-y-1 pl-5 text-[13px] text-slate-800">{outline.sections.map(s => <li key={s.code ?? s.title}>{s.title} <span className="text-slate-700">· ~{s.targetWords} words</span></li>)}</ol>
                <button type="button" onClick={() => void buildOutline()} disabled={busy || footer.included === 0} className={`${btn.secondary} mt-3`}>Rebuild from current themes</button>
              </>
            ) : <p className="text-[13px] font-medium text-slate-800">Not built yet</p>}
          </Panel>
        </aside>
      </div>

      <StepFooter
        onBack={onBack} backHint="to sources"
        summary={footer.summary} reason={footer.disabledReason}
        primaryLabel={footer.primaryLabel} busy={busy && !footer.disabledReason}
        onPrimary={() => { if (outline) onNext(); else void buildOutline() }}
      />

      {mergeFor ? <MergeDialog theme={mergeFor} themes={list} onClose={() => setMergeFor(null)} onConfirm={id => confirmMerge(mergeFor, id)} /> : null}
      {passage && passage_ ? (
        <SourcePassageDialog
          source={passage_.source} themeSource={passage_.themeSource} evidence={passage.evidence}
          extra={passage.evidence ? undefined : passage.theme?.points.flatMap(p => p.evidence.filter(e => e.source === passage.literatureId)).slice(0, 3)}
          onClose={() => setPassage(null)}
        />
      ) : null}
      {dialog}
    </div>
  )
}

const GAP_LABELS: Record<Gap['classification'], string> = { ResearchGap: 'Research gap', CoverageLimit: 'May be the search', Rejected: 'Not enough evidence' }

/** Gaps: one line of principle with the full rule one click away, then the proposed gaps. */
function GapsCard({ reviewId, gaps, onChanged }: { reviewId: string; gaps: Gap[]; onChanged: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const update = async (g: Gap, status: 'accept' | 'dismiss' | 'undo') => {
    setError(null)
    try { await literatureReviewApi.updateGap(reviewId, g.id, status); onChanged() } catch (e) { setError(errorMessage(e, 'The gap could not be updated.')) }
  }
  return (
    <Panel title="Gaps" id="lr-gaps" description="Proposed only from points that passed their checks.">
      <details className="mb-2 text-[13px] text-slate-800">
        <summary className="cursor-pointer font-medium text-purple-deep outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">How gaps are decided</summary>
        <p className="mt-1">A gap that may come from a thin search is marked as such, never as a gap in the literature.</p>
      </details>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {gaps.length === 0 ? <p className="text-[13px] text-slate-800">No gaps proposed yet.</p> : (
        <ul className="space-y-2">
          {gaps.map(g => (
            <li key={g.id} className="rounded-lg border border-slate-200 p-2.5 text-[13px]">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <Chip className={g.classification === 'ResearchGap' ? 'border-purple-accent/40 bg-purple-tint text-purple-text' : 'border-slate-300 bg-slate-50 text-slate-800'}>{GAP_LABELS[g.classification]}</Chip>
                <span className="text-[12px] text-slate-700">{g.confidence} confidence · {plural(g.sourceIds.length, 'source')}{g.status !== 'Proposed' ? ` · ${g.status.toLowerCase()}` : ''}</span>
              </div>
              <p className="mt-1 text-slate-900">{g.explanation}</p>
              {g.justification ? <p className="mt-0.5 text-slate-800">{g.justification}</p> : null}
              {g.rejectionReason ? <p className="mt-0.5 text-amber-950">{g.rejectionReason}</p> : null}
              <div className="mt-1.5 flex gap-1.5">
                {g.status === 'Proposed' ? <>
                  {g.classification === 'ResearchGap' ? <button type="button" onClick={() => void update(g, 'accept')} className={btn.small}>Use in the review</button> : null}
                  <button type="button" onClick={() => void update(g, 'dismiss')} className={btn.small}>Dismiss</button>
                </> : <button type="button" onClick={() => void update(g, 'undo')} className={btn.small}>Undo</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

