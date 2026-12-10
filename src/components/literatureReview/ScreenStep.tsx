import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, Download } from 'lucide-react'
import { literatureReviewApi } from '../../api/literatureReview'
import { literatureMatrixApi } from '../../api/literatureMatrix'
import { researchApi } from '../../api/research'
import { MatrixWorkspace } from '../literatureMatrix/MatrixWorkspace'
import type { Matrix, MatrixStudy } from '../../lib/literatureMatrix'
import {
  errorMessage, extractPlan, extractable, isRunActive, serverCode, UNRESOLVED_RECORDS,
  type BulkResult, type Extraction, type Reason, type Review, type ScreeningItem, type ScreeningList,
} from '../../lib/literatureReview'
import {
  activeSegment, exclusionsCsv, filterKey, pickSample, rangeBetween, readView, toQuery, writeView, type ScreeningView,
} from '../../lib/literatureReviewScreening'
import {
  afterDecision, decisionAnnouncement, displayTitle, highlightTerms, moveFocus, shortcutFor, SHORTCUTS, studentDecision, type DecisionKind, type TriageAction,
} from '../../lib/literatureReviewTriage'
import { rescreenInfo } from '../../lib/literatureReviewRescreen'
import { excludedByReason, screeningFlow, screeningFlowCsv } from '../../lib/literatureReviewFlow'
import { coverageNote } from '../../lib/literatureReviewCoverage'
import { ScreeningFlowSummary } from './ScreeningFlowSummary'
import type { Coverage } from '../../lib/literatureReview'
import type { DiscoveryRun } from '../../types/research'
import { batchLimit, chargeable, chargedLine, countsInfo, creditNote, keepMatrix, relevanceGate, rereadOffer, sourceQuality, withChargeable } from '../../lib/literatureReviewExtractInfo'
import { refreshCredits } from '../../lib/refreshCredits'
import { useAuthStore } from '../../store/authStore'
import { evidenceFooter, extractFooter, footerSummary, readSub, screenFooter, SUB_STEPS, writeSub, type FlowFacts, type SubStep } from '../../lib/literatureReviewScreenFlow'
import { Loading, Notice, Panel } from './ui'
import { StepFooter } from './StepFooter'
import { BulkBar, BulkExcludeDialog, MoreMenu, ScreeningFilters, ScreeningSegments } from './ScreeningTools'
import { ScreeningRow } from './ScreeningRow'
import { FullTextPanel } from './FullTextPanel'
import { btn } from './styles'
import { cn } from '../../lib/utils'
import { SourceCountLine } from './SourceCheck'
import { TextLevelSummary } from './TextLevel'
import { useSourceCheck } from '../../hooks/useSourceCheck'

const PAGE_SIZE = 25

/**
 * Step 3 in three sub-steps, each deep-linked (?sub=) and each ending in the shared sticky footer with one primary action:
 * Screen (decide, then add the included papers), Extract (the one Extract button), Review evidence (the matrix, then on to themes).
 */
export function ScreenStep({ review, onChanged, onNext, onBack }: { review: Review; onChanged: () => void; onNext: () => void; onBack?: () => void }) {
  // Refreshed with the review (its revision changes on every decision and approval).
  const { check } = useSourceCheck(review.id, review.revision)
  const [params, setParams] = useSearchParams()
  const sub = readSub(params)
  // A new history entry, so the browser's Back button walks back through the sub-steps.
  const goSub = useCallback((next: SubStep) => setParams(p => writeSub(p, next)), [setParams])
  // Figures the sub-steps know, kept here so the footer's live line is the same on all three.
  const [facts, setFacts] = useState<FlowFacts>({})
  // What approval just did (added, left out as outside the date range, and so on). It must outlive the Screen sub-step it was made in.
  const [committed, setCommitted] = useState<string | null>(null)
  const addFacts = useCallback((f: FlowFacts) => setFacts(c => (Object.entries(f) as [keyof FlowFacts, number][]).every(([k, v]) => c[k] === v) ? c : { ...c, ...f }), [])
  const summary = footerSummary(review.sourceCount, facts)
  // Back to Screen on a particular set of papers (the filters are replaced, so the list is exactly what was asked for).
  const goScreenOn = useCallback((patch: Record<string, string>) => setParams(p => {
    const next = writeSub(p, 'screen')
    for (const k of ['state', 'q', 'from', 'to', 'db', 'abstract', 'verdict', 'strength', 'page']) next.delete(k)
    for (const [k, v] of Object.entries(patch)) next.set(k, v)
    return next
  }), [setParams])
  return (
    <div className="space-y-4">
      <SourceCountLine check={check} />
      <SubNav sub={sub} onSelect={goSub} />
      {sub === 'screen' ? <ScreeningPanel review={review} onChanged={onChanged} summary={summary} onFacts={addFacts} onBack={onBack} onCommitted={setCommitted} onContinue={() => goSub('extract')} onGoExtract={() => goSub('extract')} /> : null}
      {sub !== 'screen' && committed ? (
        <Notice tone="success" role="status">
          <span className="flex flex-wrap items-start gap-2"><span className="min-w-0 flex-1">{committed}</span>
            <button type="button" className={btn.link} onClick={() => setCommitted(null)}>Dismiss</button></span>
        </Notice>
      ) : null}
      {sub === 'extract' ? <ExtractionPanel part="extract" review={review} onChanged={onChanged} summary={summary} onFacts={addFacts} onBack={() => goSub('screen')} onContinue={() => goSub('evidence')}
        onReviewSources={() => goScreenOn({ state: 'Included,AwaitingFullText' })} onReviewPartial={() => goScreenOn({ state: 'Included,AwaitingFullText', strength: 'Partial' })} /> : null}
      {sub === 'evidence' ? <ExtractionPanel part="evidence" review={review} onChanged={onChanged} summary={summary} onFacts={addFacts} onBack={() => goSub('extract')} onContinue={onNext} onGoExtract={() => goSub('extract')} /> : null}
    </div>
  )
}

/** The sub-stepper. A row of buttons (it wraps on a narrow screen), the current one marked with aria-current and a tick on the finished ones is left out: no sub-step is "finished", they can be revisited in any order. */
function SubNav({ sub, onSelect }: { sub: SubStep; onSelect: (s: SubStep) => void }) {
  return (
    <nav aria-label="Screen and extract sections">
      <ol className="flex flex-wrap gap-2">
        {SUB_STEPS.map((st, i) => {
          const current = st.id === sub
          return (
            <li key={st.id}>
              <button type="button" aria-current={current ? 'step' : undefined} onClick={() => onSelect(st.id)}
                className={cn('flex items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
                  current ? 'border-purple-accent bg-purple-tint text-purple-text' : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50')}>
                <span aria-hidden className={cn('flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold', current ? 'bg-purple-accent text-white' : 'bg-slate-200 text-slate-800')}>{i + 1}</span>
                <span><span className="block font-medium">{st.label}</span><span className="hidden text-[12px] text-slate-700 sm:block">{st.hint}</span></span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/** The view (tab, search, filters, sort, page) lives in the URL next to ?step=, so a refresh or a shared link keeps it. */
function useScreeningView() {
  const [params, setParams] = useSearchParams()
  const view = useMemo(() => readView(params), [params])
  // setSearchParams(fn) hands fn the params of the last render, so two changes before a re-render (a filter changed as the search
  // debounce fires) lost the first. Each change builds on the latest written params instead; navigation (Back) resets them.
  const latest = useRef(params)
  useLayoutEffect(() => { latest.current = params }, [params])
  // Any change but a page change starts again on page 1, so a narrower list is never shown from an empty page.
  const update = useCallback((patch: Partial<ScreeningView>) => {
    const next = writeView(latest.current, { ...readView(latest.current), page: 1, ...patch })
    latest.current = next
    setParams(next, { replace: true })
  }, [setParams])
  return [view, update] as const
}

interface LastBulk { batchId: string; summary: string }

function bulkSummary(r: BulkResult, verb: string): string {
  const parts = [`${r.changed} ${r.changed === 1 ? 'paper' : 'papers'} ${verb}`]
  if (r.unchanged) parts.push(`${r.unchanged} already so`)
  if (r.leftReview) parts.push(`${r.leftReview} taken out of the review (extracted data kept)`)
  if (r.returnedToReview) parts.push(`${r.returnedToReview} back in the review`)
  return parts.join('; ') + '.'
}

function downloadText(text: string, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function ScreeningPanel({ review, onChanged, summary, onFacts, onBack, onCommitted, onContinue, onGoExtract }: {
  review: Review; onChanged: () => void; summary: string; onFacts: (f: FlowFacts) => void; onBack?: () => void; onCommitted: (message: string) => void; onContinue: () => void; onGoExtract: () => void
}) {
  const [view, setView] = useScreeningView()
  const [list, setList] = useState<ScreeningList | null>(null)
  const [loading, setLoading] = useState(true)
  const [reloadToken, setReloadToken] = useState(0)
  const [reasons, setReasons] = useState<Reason[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [unresolved, setUnresolved] = useState<string | null>(null)
  const [ack, setAck] = useState(false)
  // The search's own figures and what limited it, for the counts at the top and the coverage note. Read-only: a failure just leaves them out.
  const [coverage, setCoverage] = useState<Coverage | null>(null)
  const [searchRun, setSearchRun] = useState<DiscoveryRun | null>(null)
  // Set when the server refuses to add papers without the acknowledgement although the coverage report did not say so (it failed to load).
  const [serverWantsAck, setServerWantsAck] = useState(false)
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [excluding, setExcluding] = useState(false)
  const [lastBulk, setLastBulk] = useState<LastBulk | null>(null)
  // "Include all" asks first, naming how many of the suggestions are only partial matches.
  const [confirmAll, setConfirmAll] = useState(false)
  // "Re-screen all" replaces the AI's verdicts, so it asks first.
  const [confirmRescreenAll, setConfirmRescreenAll] = useState(false)
  // A random sample of the exclusions to check by eye (null when not in use).
  const [sample, setSample] = useState<{ items: ScreeningItem[]; of: number } | null>(null)
  // Triage: the paper the shortcuts act on, the abstracts open, the paper whose exclude reason is being chosen, and what is said aloud.
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [reasonRow, setReasonRow] = useState<string | null>(null)
  const [busyRow, setBusyRow] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')
  // The papers decided here, newest last, so Undo takes back the last decision even when that paper has left the current view.
  const history = useRef<{ id: string; title: string }[]>([])
  const anchor = useRef<string | null>(null)

  const queryKey = JSON.stringify(toQuery(view, PAGE_SIZE))
  const reload = useCallback(() => setReloadToken(t => t + 1), [])
  useEffect(() => {
    // Abort the request of a view the reviewer has already left, so a slow answer never overwrites a newer one.
    const controller = new AbortController()
    setLoading(true)
    literatureReviewApi.screening(review.id, JSON.parse(queryKey), controller.signal)
      .then(l => { setList(l); setError(null) })
      .catch(e => { if (!controller.signal.aborted) setError(errorMessage(e, 'The papers could not be loaded.')) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [review.id, queryKey, reloadToken])
  useEffect(() => { literatureReviewApi.reasons().then(setReasons).catch(() => setReasons([])) }, [])
  useEffect(() => {
    if (list?.screeningStatus !== 'Running') return
    const t = window.setTimeout(reload, 3000)
    return () => window.clearTimeout(t)
  }, [list, reload])

  // Selection belongs to one filtered view: changing the search, a filter or the tab starts a new one. Within the view it
  // survives paging, and it drops papers that a decision moved out of the view.
  const viewKey = filterKey(view)
  useEffect(() => { setSelected(new Set()); anchor.current = null }, [viewKey])
  useEffect(() => {
    const matching = list?.matchingIds
    if (!matching) return
    const inView = new Set(matching)
    setSelected(s => [...s].every(id => inView.has(id)) ? s : new Set([...s].filter(id => inView.has(id))))
  }, [list])

  // A decision can empty the last page; step back to the last page that has papers rather than showing "no matches".
  useEffect(() => {
    if (!list || loading || list.items.length > 0 || list.totalCount === 0) return
    const last = Math.max(1, Math.ceil(list.totalCount / PAGE_SIZE))
    if (view.page > last) setView({ ...view, page: last })
  }, [list, loading, view, setView])

  const bulkOn = !!list?.bulkScreening
  const pageIds = useMemo(() => list?.items.map(i => i.candidateId) ?? [], [list])
  const toggle = useCallback((id: string, range: boolean) => {
    // Read the anchor now: the updater below runs later, after the anchor has moved to this paper.
    const ids = range && anchor.current ? rangeBetween(pageIds, anchor.current, id) : []
    setSelected(current => {
      const next = new Set(current)
      if (ids.length > 0) {
        // Shift+click sets the whole range to the state of the paper clicked, like a file manager.
        const select = !current.has(id)
        ids.forEach(x => { if (select) next.add(x); else next.delete(x) })
      } else if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    anchor.current = id
  }, [pageIds])

  const startScreening = async (all = false) => {
    setBusy(true)
    setConfirmRescreenAll(false)
    try { await researchApi.startScreening(review.researchProjectId, all ? { all: true } : undefined); reload() } catch (e) { setError(errorMessage(e, 'Screening could not be started.')) } finally { setBusy(false) }
  }
  const approve = async (excludeUnresolved = false): Promise<boolean> => {
    setBusy(true)
    setNotice(null)
    setUnresolved(null)
    try {
      const r = await literatureReviewApi.approve(review.id, ack, excludeUnresolved)
      const removed = r.removedAiOnly ?? 0
      const unjudged = r.excludedUnresolved ?? 0
      const message = `${r.addedToPool} paper${r.addedToPool === 1 ? '' : 's'} added to the review${r.excludedForDateRange ? `; ${r.excludedForDateRange} excluded as outside your date range (you can include them again)` : ''}${unjudged ? `; ${unjudged} that could not be judged ${unjudged === 1 ? 'was' : 'were'} excluded as not enough information (you can include them again)` : ''}${removed ? `; ${removed} the AI had picked but you never included ${removed === 1 ? 'was' : 'were'} taken out (include ${removed === 1 ? 'it' : 'them'} to bring ${removed === 1 ? 'it' : 'them'} back)` : ''}. The review now has ${r.poolSize} sources.`
      setNotice(message)
      onCommitted(message)
      reload(); onChanged()
      return true
    } catch (e) {
      // Records screening could not judge must be decided, or excluded as not enough information, before the review can go on.
      if (serverCode(e) === UNRESOLVED_RECORDS) setUnresolved(errorMessage(e, 'Some records could not be judged from their title and abstract.'))
      else if (/coverage is limited/i.test(errorMessage(e, ''))) setServerWantsAck(true)   // show the tick instead of an error to puzzle over
      else setError(errorMessage(e, 'The papers could not be approved.'))
      return false
    } finally { setBusy(false) }
  }
  const acceptSuggestions = async (strongOnly = false) => {
    setBusy(true)
    setError(null)
    setNotice(null)
    setConfirmAll(false)
    try {
      const r = await literatureReviewApi.acceptSuggestions(review.id, strongOnly)
      setLastBulk(r.batchId ? { batchId: r.batchId, summary: bulkSummary(r, strongOnly ? 'included from the strong AI suggestions' : 'included from the AI suggestions') } : null)
      if (!r.batchId) setNotice('There were no AI suggestions left to include.')
      reload()
      if (r.returnedToReview) onChanged()
    } catch (e) { setError(errorMessage(e, 'The suggestions could not be included. Nothing was changed.')) } finally { setBusy(false) }
  }
  // A single decision shows at once, then the list reloads so counts, tabs and order follow it.
  const decided = (item: ScreeningItem) => {
    setList(l => l && { ...l, items: l.items.map(i => i.candidateId === item.candidateId ? item : i) })
    setSample(sm => sm && { ...sm, items: sm.items.map(i => i.candidateId === item.candidateId ? item : i) })
    reload()
    if (item.inPool !== list?.items.find(i => i.candidateId === item.candidateId)?.inPool) onChanged()
  }
  // The papers in the order shown; the sample replaces the list while it is open.
  const shownItems = useMemo(() => sample ? sample.items : list?.items ?? [], [sample, list])
  const shownIds = useMemo(() => shownItems.map(i => i.candidateId), [shownItems])
  const focus = focusedId !== null && shownIds.includes(focusedId) ? focusedId : shownIds[0] ?? null
  const terms = useMemo(() => highlightTerms(view.search), [view.search])

  // One decision on one paper: save it, then move focus to the next paper (auto-advance) and say what happened.
  const decideOn = async (item: ScreeningItem, kind: DecisionKind, reasonCode?: string) => {
    setBusyRow(item.candidateId)
    setError(null)
    try {
      const updated = await literatureReviewApi.decide(review.id, item.candidateId, {
        decision: kind === 'exclude' ? 'exclude' : 'include', reasonCode: kind === 'fulltext' ? 'NEEDS_FULLTEXT' : reasonCode,
      })
      history.current.push({ id: item.candidateId, title: displayTitle(item.title) })
      setReasonRow(null)
      decided(updated)
      const next = afterDecision(shownIds, item.candidateId)
      setFocusedId(next ?? item.candidateId)
      const nextItem = next ? shownItems.find(i => i.candidateId === next) : undefined
      setAnnounce(decisionAnnouncement(kind, displayTitle(item.title), nextItem ? displayTitle(nextItem.title) : null))
    } catch (e) { setError(errorMessage(e, 'Your decision could not be saved.')) } finally { setBusyRow(null) }
  }
  const undoOn = async (id: string, title: string) => {
    setBusyRow(id)
    setError(null)
    try {
      decided(await literatureReviewApi.decide(review.id, id, { decision: 'undo' }))
      history.current = history.current.filter(h => h.id !== id)
      setFocusedId(id)
      setAnnounce(`Undid your decision on ${title}.`)
    } catch (e) { setError(errorMessage(e, 'Your decision could not be undone.')) } finally { setBusyRow(null) }
  }
  const canDecideItem = (i: ScreeningItem) => !i.inPool || bulkOn || aiSuggests

  // The shortcut handler is kept in a ref so the one document listener always calls the latest one.
  const act = useRef<(a: TriageAction) => boolean>(() => false)
  act.current = (action: TriageAction) => {
    if (shownItems.length === 0 || busyRow !== null) return false
    const item = shownItems.find(i => i.candidateId === focus)
    switch (action) {
      case 'next': case 'prev': setFocusedId(moveFocus(shownIds, focus, action === 'next' ? 1 : -1)); return true
      case 'abstract':
        if (!item?.abstract) return false
        toggleAbstract(item.candidateId); return true
      case 'include': case 'fulltext':
        if (!item || !canDecideItem(item)) return false
        void decideOn(item, action); return true
      case 'exclude':
        if (!item || !canDecideItem(item)) return false
        setReasonRow(item.candidateId); return true
      case 'undo': {
        const last = history.current[history.current.length - 1]
        if (last) { void undoOn(last.id, last.title); return true }
        if (item && studentDecision(item)) { void undoOn(item.candidateId, displayTitle(item.title)); return true }
        return false
      }
    }
  }
  const toggleAbstract = (id: string) => setExpanded(cur => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A dialog (the bulk exclude one) owns the keyboard while it is open.
      if (document.querySelector('[aria-modal="true"]')) return
      const action = shortcutFor(e)
      if (action && act.current(action)) e.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  // Keep the focused paper in view as J and K move through a long list.
  useEffect(() => {
    if (focus) document.querySelector(`[data-candidate="${focus}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }, [focus])
  const runBulk = async (decision: 'include' | 'exclude', reasonCode?: string, note?: string) => {
    const ids = [...selected]
    if (ids.length === 0) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const r = await literatureReviewApi.bulkDecide(review.id, { candidateIds: ids, decision, reasonCode, note })
      setLastBulk(r.batchId ? { batchId: r.batchId, summary: bulkSummary(r, decision === 'include' ? 'included' : 'excluded') } : null)
      if (!r.batchId) setNotice(bulkSummary(r, decision === 'include' ? 'included' : 'excluded'))
      setSelected(new Set())
      setExcluding(false)
      reload()
      if (r.leftReview || r.returnedToReview) onChanged()
    } catch (e) {
      // The server applies all or nothing, so the selection is kept for another try.
      setError(errorMessage(e, 'The papers could not be updated. Nothing was changed.'))
    } finally { setBusy(false) }
  }
  const undoBulk = async () => {
    if (!lastBulk) return
    setBusy(true)
    setError(null)
    try {
      const r = await literatureReviewApi.undoBulk(review.id, lastBulk.batchId)
      setLastBulk(null)
      setNotice(`Undone: ${r.restored} ${r.restored === 1 ? 'paper' : 'papers'} restored${r.skipped ? `; ${r.skipped} decided again since then kept the newer decision` : ''}.`)
      reload(); onChanged()
    } catch (e) { setError(errorMessage(e, 'The last action could not be undone.')) } finally { setBusy(false) }
  }
  const exportExclusions = async () => {
    setBusy(true)
    try {
      const rows = await literatureReviewApi.exclusions(review.id)
      downloadText(exclusionsCsv(rows), `excluded-records-${review.id.slice(0, 8)}.csv`, 'text/csv;charset=utf-8')
    } catch (e) { setError(errorMessage(e, 'The excluded records could not be downloaded.')) } finally { setBusy(false) }
  }

  // Pulls every excluded paper (200 a page, the server's limit) and keeps 20 at random, so the sample is fair across all of them.
  const sampleExclusions = async () => {
    setBusy(true)
    setError(null)
    try {
      const all: ScreeningItem[] = []
      for (let page = 1; page <= 10; page++) {
        const part = await literatureReviewApi.screening(review.id, { state: 'Excluded,NotRelevant', page, pageSize: 200 })
        all.push(...part.items)
        if (all.length >= part.totalCount || part.items.length === 0) break
      }
      setSample({ items: pickSample(all, 20), of: all.length })
    } catch (e) { setError(errorMessage(e, 'The excluded papers could not be loaded.')) } finally { setBusy(false) }
  }

  const needDecision = list ? ((list.overallCounts ?? list.stateCounts).PotentiallyRelevant ?? 0) + ((list.overallCounts ?? list.stateCounts).UnableToAssess ?? 0) : undefined
  useEffect(() => { if (needDecision !== undefined) onFacts({ needDecision }) }, [needDecision, onFacts])

  // Refetched when the counts that matter change (a decision moves a paper in or out), after a short pause so a run of keystrokes is one request.
  const overallForKey = list?.overallCounts ?? list?.stateCounts
  const flowKey = overallForKey ? `${overallForKey.Included ?? 0}-${overallForKey.AwaitingFullText ?? 0}-${(overallForKey.Excluded ?? 0) + (overallForKey.NotRelevant ?? 0)}-${review.revision}` : ''
  useEffect(() => {
    if (!flowKey) return
    let live = true
    const t = window.setTimeout(() => {
      // Each call is started inside a promise, so a missing function (an older server or a test) is a failed call, not a crash.
      Promise.resolve().then(() => literatureReviewApi.coverage(review.id)).then(c => { if (live) setCoverage(c) }).catch(() => { if (live) setCoverage(null) })
      Promise.resolve().then(() => researchApi.getDiscoveryStatus(review.researchProjectId)).then(d => { if (live) setSearchRun(d?.run ?? null) }).catch(() => { if (live) setSearchRun(null) })
    }, 400)
    return () => { live = false; window.clearTimeout(t) }
  }, [flowKey, review.id, review.researchProjectId])

  if (!list && !error) return <Panel title="Screen what the search found" id="lr-screen"><Loading /></Panel>
  const overall = list?.overallCounts ?? list?.stateCounts
  const total = overall ? Object.values(overall).reduce((a, b) => a + b, 0) : 0
  const pages = list ? Math.max(1, Math.ceil(list.totalCount / PAGE_SIZE)) : 1
  const needsScreening = !!list && list.screeningStatus !== 'Completed' && list.screeningStatus !== 'Running' && total > 0
  // Papers the AI did not judge stay pending on the server, so screening again judges just those; the ones with no abstract are the
  // reviewer's call and screening cannot help them. The two are said apart.
  const rescreen = rescreenInfo({ screeningStatus: list?.screeningStatus ?? '', unjudgedByAi: list?.unjudgedByAi ?? 0, noAbstract: list?.noAbstractToJudge ?? 0, total })
  const awaitingText = overall?.AwaitingFullText ?? 0
  const matching = list?.matchingIds ?? []
  const allSelected = matching.length > 0 && matching.every(id => selected.has(id))
  const excludedTotal = overall ? (overall.Excluded ?? 0) + (overall.NotRelevant ?? 0) : 0
  const aiSuggests = !!list?.aiSuggestions
  const suggested = overall?.Suggested ?? 0
  // The server counts only strong suggestions still awaiting a decision (G1, review 398a5e8f), so no clamp is needed here.
  const strong = list?.strongSuggestions ?? 0
  const partial = suggested - strong
  const segment = activeSegment(view)
  const inExcluded = segment?.key === 'excluded'
  // A decision on a paper already in the review moves it in or out when bulk screening is on, or when AI verdicts are only suggestions.
  const membershipFollowsDecisions = bulkOn || aiSuggests

  const note = coverage ? coverageNote({ providers: coverage.providers, run: searchRun, coverageStatus: coverage.coverageStatus, dimensionsCoveredPct: coverage.dimensionsCoveredPct, uncoveredDimensions: coverage.uncoveredDimensions }) : null
  const needsAck = (note?.needsAck ?? false) || serverWantsAck
  const flow = coverage && overall ? screeningFlow({ found: coverage.found, unique: coverage.unique }, overall) : null
  const reasonLabels = Object.fromEntries(reasons.map(r => [r.code, r.label]))
  const exportFlow = () => {
    if (!flow || !coverage) return
    downloadText(screeningFlowCsv(flow, excludedByReason(coverage.excludedByReason, reasonLabels), new Date()), `screening-counts-${review.id.slice(0, 8)}.csv`, 'text/csv;charset=utf-8')
  }
  const footer = screenFooter({ canApprove: !!list?.canApprove, pendingInclusions: list?.pendingInclusions ?? 0, sourceCount: review.sourceCount, busy, needsAck, acked: ack })
  const onPrimary = async () => { if (footer.action === 'continue' || (await approve())) onContinue() }
  const upToDate = !!list && list.canApprove && (list.pendingInclusions ?? 0) === 0 && review.sourceCount > 0
  return (
    <>
    <Panel title="Screen what the search found" id="lr-screen"
      description={total === 0 ? 'No search results yet. Sources you added from your library or a matrix are already in the review.' : `${total} papers found. Papers that need your decision are listed first; nothing is thrown away.`}>
      {error ? <div className="mb-3"><Notice tone="error">{error}</Notice></div> : null}
      {notice ? <div className="mb-3"><Notice tone="success" role="status">{notice}</Notice></div> : null}
      {lastBulk ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-green-300 bg-green-50 p-3 text-[13px] text-green-900" role="status">
          <span className="min-w-0 flex-1">{lastBulk.summary}</span>
          <button type="button" onClick={() => void undoBulk()} disabled={busy} className={btn.small}>Undo</button>
        </div>
      ) : null}
      {list?.screeningStatus === 'Running' ? <Notice role="status">Screening… {list.screeningProgressPct}%</Notice> : null}
      {list?.screeningStatus === 'Error' ? <div className="mb-3"><Notice tone="error">Screening failed: the screening service could not be reached, so no paper was judged. Run screening again.</Notice></div> : null}
      {needsScreening ? (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void startScreening()} disabled={busy} className={btn.secondary}>Screen {total} papers with AI</button>
          <span className="text-[13px] text-slate-700">Each paper gets a verdict and a reason against your question and criteria. You decide in the end.</span>
        </div>
      ) : null}
      {rescreen.noAbstractText ? (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[13px] text-slate-800">
          <span className="min-w-0 flex-1">{rescreen.noAbstractText}</span>
          <button type="button" className={btn.small} onClick={() => setView({ state: 'PotentiallyRelevant,UnableToAssess', hasAbstract: false })}>Show them</button>
        </div>
      ) : null}
      {rescreen.unjudgedButton ? (
        <div className="mb-3 space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-950">
          <div className="flex flex-wrap items-center gap-3">
            <span className="min-w-0 flex-1">{rescreen.unjudgedText}</span>
            <button type="button" onClick={() => void startScreening()} disabled={busy} className={btn.small}>{rescreen.unjudgedButton}</button>
          </div>
          <p className="text-[12px]">{rescreen.unjudgedNote}</p>
        </div>
      ) : null}
      {confirmRescreenAll ? (
        <div role="alertdialog" aria-label="Re-screen all papers" className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-950">
          <span className="min-w-0 flex-1">{rescreen.rescreenAllConfirm}</span>
          <button type="button" onClick={() => void startScreening(true)} disabled={busy} className={btn.small}>Re-screen all {total}</button>
          <button type="button" onClick={() => setConfirmRescreenAll(false)} className={btn.small}>Cancel</button>
        </div>
      ) : null}
      {list && total > 0 ? (
        <>
          {flow && flow.identified > 0 ? <ScreeningFlowSummary flow={flow} reasons={excludedByReason(coverage?.excludedByReason ?? {}, reasonLabels)} onExport={exportFlow} /> : null}
          {aiSuggests && suggested > 0 ? (
            <div className="mb-3 space-y-2 rounded-lg border border-purple-accent/30 bg-purple-tint/40 p-3 text-[13px] text-slate-800">
              <div className="flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1">
                  The AI suggests {suggested} {suggested === 1 ? 'paper' : 'papers'}: {strong} strong, {partial} partial. Suggestions join the review only if you include them.
                </span>
                <button type="button" onClick={() => setView({ state: 'Suggested' })} className={btn.small}>Show suggestions</button>
                {strong > 0 ? <button type="button" onClick={() => void acceptSuggestions(true)} disabled={busy} className={btn.small}>Include {strong} strong {strong === 1 ? 'suggestion' : 'suggestions'}</button> : null}
                <button type="button" onClick={() => partial > 0 ? setConfirmAll(true) : void acceptSuggestions(false)} disabled={busy} className={btn.small}>Include all {suggested}</button>
              </div>
              {confirmAll ? (
                <div role="alertdialog" aria-label="Include all suggestions" className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-amber-950">
                  <span className="min-w-0 flex-1">{partial} of the {suggested} {partial === 1 ? 'is' : 'are'} only a partial match (for example a different setting, or judged without an abstract). Include them all anyway?</span>
                  <button type="button" onClick={() => void acceptSuggestions(false)} disabled={busy} className={btn.small}>Include all {suggested}</button>
                  <button type="button" onClick={() => setConfirmAll(false)} className={btn.small}>Cancel</button>
                </div>
              ) : null}
            </div>
          ) : null}
          <ScreeningSegments counts={list.stateCounts} view={view} onSelect={state => setView({ state })} />
          <ScreeningFilters view={view} databases={list.databases ?? []} matches={loading ? null : list.totalCount} total={total} onChange={setView} />
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
            {bulkOn && list.totalCount > 0 ? (
              <>
                <button type="button" className={btn.small} disabled={allSelected} onClick={() => setSelected(new Set(matching))}>
                  Select all in this view ({list.totalCount})
                </button>
                <button type="button" className={btn.small} disabled={selected.size === 0} onClick={() => setSelected(new Set())}>Select none</button>
              </>
            ) : null}
            {excludedTotal > 0 || rescreen.canRescreenAll ? (
              <div className="ml-auto">
                <MoreMenu>
                  {excludedTotal > 0 ? (
                    <button type="button" className={btn.small} disabled={busy} onClick={() => void exportExclusions()}>
                      <Download size={13} aria-hidden />Excluded records with reasons (CSV)
                    </button>
                  ) : null}
                  {rescreen.canRescreenAll ? (
                    <button type="button" className={btn.small} disabled={busy} onClick={() => setConfirmRescreenAll(true)}>{rescreen.rescreenAllLabel}</button>
                  ) : null}
                </MoreMenu>
              </div>
            ) : null}
          </div>
          {awaitingText > 0 ? (
            <div className="mb-3 space-y-1 rounded-lg border border-sky-300 bg-sky-50 p-3 text-[13px] text-sky-950">
              <div className="flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1 font-medium">{awaitingText} {awaitingText === 1 ? 'paper needs' : 'papers need'} full text.</span>
                {segment?.key !== 'fulltext' ? <button type="button" className={btn.small} onClick={() => setView({ state: 'AwaitingFullText' })}>Show them</button> : null}
              </div>
              <p>
                They join the review when you continue. In Extract, a free open-access copy of each is looked up by its DOI (no credits), and you can upload the PDF for any it cannot find.
                A paper with neither is read from its abstract only, and the draft says so.
              </p>
            </div>
          ) : null}
          {inExcluded ? (
            <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[13px] text-slate-800">
              <span className="min-w-0 flex-1">
                These {excludedTotal} papers are not in your review. Each shows who set it aside and why. AI screening can miss relevant papers, so restore any that belong.
              </span>
              <button type="button" onClick={() => void sampleExclusions()} disabled={busy || excludedTotal === 0} className={btn.small}>Review a random sample of 20 exclusions</button>
            </div>
          ) : null}
          {sample ? (
            <div role="status" className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-purple-accent/30 bg-purple-tint/40 p-3 text-[13px] text-slate-800">
              <span className="min-w-0 flex-1">A random sample of {sample.items.length} of the {sample.of} excluded papers. Restore any that belong in the review.</span>
              <button type="button" onClick={() => setSample(null)} className={btn.small}>Back to the list</button>
            </div>
          ) : null}
          {bulkOn && selected.size > 0 ? (
            <BulkBar count={selected.size} busy={busy}
              includeLabel={inExcluded ? 'Restore' : 'Include'}
              onInclude={() => void runBulk('include')}
              onIncludeNeedsFullText={() => void runBulk('include', 'NEEDS_FULLTEXT')}
              onExclude={() => setExcluding(true)}
              onClear={() => setSelected(new Set())} />
          ) : null}
          {list.items.length === 0 && list.totalCount === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-[14px] text-slate-700">
              No papers match this search and these filters.
              <button type="button" className={cn(btn.link, 'ml-1')} onClick={() => setView({ state: '', search: '', yearFrom: null, yearTo: null, database: '', hasAbstract: null, verdict: '', strength: '' })}>Show all papers</button>
            </div>
          ) : (
            <>
              <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-slate-700">
                <p className="hidden flex-wrap items-center gap-x-3 gap-y-1 sm:flex">
                  <span className="font-medium text-slate-800">Keyboard</span>
                  {SHORTCUTS.map(k => (
                    <span key={k.key}><kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-px font-mono text-[11px] text-slate-900">{k.key}</kbd> {k.label}</span>
                  ))}
                </p>
                {shownItems.some(i => i.abstract) ? (
                  <button type="button" className={cn(btn.link, 'ml-auto')}
                    onClick={() => setExpanded(shownItems.filter(i => i.abstract).every(i => expanded.has(i.candidateId)) ? new Set() : new Set(shownItems.filter(i => i.abstract).map(i => i.candidateId)))}>
                    {shownItems.filter(i => i.abstract).every(i => expanded.has(i.candidateId)) ? 'Collapse all abstracts' : 'Expand all abstracts'}
                  </button>
                ) : null}
              </div>
              <p aria-live="polite" className="sr-only">{announce}</p>
              <ul className={cn('space-y-2', loading && 'opacity-60 transition-opacity')} aria-busy={loading}>
                {shownItems.map(item => (
                  <ScreeningRow key={item.candidateId} item={item} reasons={reasons} bulkOn={bulkOn} canChangeReview={membershipFollowsDecisions}
                    selected={selected.has(item.candidateId)} focused={focus === item.candidateId} expanded={expanded.has(item.candidateId)}
                    busy={busyRow === item.candidateId} reasonOpen={reasonRow === item.candidateId} terms={terms}
                    onToggle={toggle} onFocusRow={setFocusedId} onToggleAbstract={toggleAbstract}
                    onDecide={(i, kind, reason) => void decideOn(i, kind, reason)} onUndo={i => void undoOn(i.candidateId, displayTitle(i.title))}
                    onOpenReason={setReasonRow} onGoExtract={onGoExtract} />
                ))}
              </ul>
            </>
          )}
          {pages > 1 ? (
            <nav aria-label="Pages" className="mt-3 flex items-center gap-2 text-[13px]">
              <button type="button" disabled={view.page <= 1} onClick={() => setView({ ...view, page: view.page - 1 })} className={btn.small}>Previous</button>
              <span>Page {Math.min(view.page, pages)} of {pages}</span>
              <button type="button" disabled={view.page >= pages} onClick={() => setView({ ...view, page: view.page + 1 })} className={btn.small}>Next</button>
            </nav>
          ) : null}
          <div className="mt-4 space-y-2 border-t border-slate-200 pt-3">
            {/* Said only when something limited the search. A tick is asked for only when the server will not add the papers without one. */}
            {note?.text ? <Notice tone="warning">{note.text}</Notice> : null}
            {needsAck ? (
              <label className="flex items-start gap-2 text-[13px] text-slate-800">
                <input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} className="mt-0.5" />
                {note?.needsAck ? note.ackLabel : 'I understand that the search coverage is limited, so the review may miss relevant studies.'}
              </label>
            ) : null}
            {upToDate ? (
              <p role="status" className="flex items-center gap-1.5 text-[13px] font-medium text-green-900"><Check size={15} aria-hidden />{review.sourceCount} {review.sourceCount === 1 ? 'paper' : 'papers'} in the review</p>
            ) : null}
            {unresolved ? (
              <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-950">
                <p>{unresolved}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => void approve(true).then(ok => { if (ok) onContinue() })} disabled={busy} className={btn.secondary}>
                    Exclude them as not enough information, and add the papers
                  </button>
                  <button type="button" onClick={() => setUnresolved(null)} className={btn.small}>I will decide them myself</button>
                </div>
              </div>
            ) : null}
            {list.canApprove && aiSuggests && suggested > 0 ? (
              <p className="text-[12px] text-slate-600">The {suggested} AI {suggested === 1 ? 'suggestion' : 'suggestions'} you have not included {suggested === 1 ? 'is' : 'are'} left out.</p>
            ) : null}
          </div>
        </>
      ) : null}
      {excluding ? (
        <BulkExcludeDialog count={selected.size} reasons={reasons} busy={busy}
          onCancel={() => setExcluding(false)} onConfirm={(code, note) => void runBulk('exclude', code, note)} />
      ) : null}
    </Panel>
    <StepFooter onBack={onBack} backHint="to sources" summary={summary} reason={footer.reason} primaryLabel={footer.primaryLabel}
      onPrimary={() => void onPrimary()} busy={busy} />
    </>
  )
}

function ExtractionPanel({ part, review, onChanged, summary, onFacts, onBack, onContinue, onGoExtract, onReviewSources, onReviewPartial }: {
  part: 'extract' | 'evidence'; review: Review; onChanged: () => void; summary: string; onFacts: (f: FlowFacts) => void
  onBack: () => void; onContinue: () => void; onGoExtract?: () => void
  /** Opens the Screen sub-step on the papers that are in the review. */
  onReviewSources?: () => void
  /** Opens the Screen sub-step on the included papers that were only partial matches. */
  onReviewPartial?: () => void
}) {
  const user = useAuthStore(s => s.user)
  const [state, setState] = useState<Extraction | null>(null)
  const [matrix, setMatrix] = useState<Matrix | null>(null)
  // The matrix rows, loaded once here for the full-text panel and the source-quality line (the table below loads its own).
  const [rows, setRows] = useState<MatrixStudy[] | null>(null)
  const [partialInReview, setPartialInReview] = useState(0)
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // The ticked rows of the table below, reported up so the one Extract button can name its scope.
  const [picked, setPicked] = useState<MatrixStudy[]>([])
  const [resetPicked, setResetPicked] = useState(0)
  const [refreshRows, setRefreshRows] = useState(0)

  const load = useCallback(async () => {
    try {
      const e = await literatureReviewApi.extraction(review.id)
      setState(e)
      if (e.matrixId) {
        const [m, page] = await Promise.all([literatureMatrixApi.get(e.matrixId), literatureMatrixApi.studies(e.matrixId)])
        setMatrix(cur => keepMatrix(cur, m))
        setRows(page.items)
      }
    } catch (err) { setError(errorMessage(err, 'The extraction status could not be loaded.')) }
    // review.sourceCount is a deliberate dependency: adding the screened papers changes it, and without the reload this panel kept
    // saying "0 sources in the review" (and 0 credits) until the page was refreshed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [review.id, review.sourceCount])
  useEffect(() => { void load() }, [load])
  // How many papers in the review the AI only partly backed, for the gate before spending. A failure just leaves the gate out.
  useEffect(() => {
    if (part !== 'extract') return
    literatureReviewApi.screening(review.id, { page: 1, pageSize: 1 }).then(l => setPartialInReview(l.partialInReview ?? 0)).catch(() => setPartialInReview(0))
  }, [part, review.id, review.revision])
  // G2 (review 398a5e8f): while a run is going only the run is polled. The review, the matrix and its rows are reloaded once, when it
  // ends; reloading them every tick replaced the matrix and re-rendered the whole step every 3 seconds. The table does not poll the run too.
  const runActive = isRunActive(state?.run)
  useEffect(() => {
    if (!runActive) return
    const timer = window.setInterval(() => { literatureReviewApi.extraction(review.id).then(setState).catch(() => undefined) }, 3000)
    return () => window.clearInterval(timer)
  }, [runActive, review.id])
  const onChangedRef = useRef(onChanged)
  onChangedRef.current = onChanged
  const wasActive = useRef(runActive)
  useEffect(() => {
    if (wasActive.current && !runActive) {
      void load(); setRefreshRows(n => n + 1); onChangedRef.current()
      void refreshCredits() // G3: the run charged credits; show the balance the server now holds
    }
    wasActive.current = runActive
  }, [runActive, load])

  const extractedNow = state?.extracted
  useEffect(() => { if (extractedNow !== undefined) onFacts({ extracted: extractedNow }) }, [extractedNow, onFacts])

  const hiddenIds = state?.hiddenStudyIds
  const hidden = useMemo(() => hiddenIds ?? [], [hiddenIds])
  const hiddenSet = useMemo(() => new Set(hidden), [hidden])
  const plan = state ? extractPlan(state, picked) : null
  // One run takes at most so many sources, and a user so many a day: say so, and send only what will run now. The rest is a next batch.
  const limit = state && plan && state.matrixId ? batchLimit(plan.count, state.maxStudiesPerRun, state.studiesLeftToday) : null
  const sendIds = (() => {
    if (!plan || !limit || limit.later === 0 || limit.blocked) return plan?.ids ?? undefined
    const pool = plan.ids ?? (rows ?? []).filter(r => !hiddenSet.has(r.id) && r.extractionState !== 'Extracted').map(r => r.id)
    return pool.slice(0, limit.now)
  })()

  const start = async () => {
    setBusy(true)
    setError(null)
    setNote(null)
    try {
      setState(await literatureReviewApi.startExtraction(review.id, consent || !!state?.consentAccepted, false, sendIds))
      setResetPicked(n => n + 1); setRefreshRows(n => n + 1); onChanged(); void load()
    }
    catch (e) { setError(errorMessage(e, 'Extraction could not be started.')) } finally { setBusy(false) }
  }
  const reread = async (ids: string[]) => {
    setBusy(true)
    setError(null)
    setNote(null)
    try {
      setState(await literatureReviewApi.startExtraction(review.id, consent || !!state?.consentAccepted, false, ids))
      setResetPicked(n => n + 1); setRefreshRows(n => n + 1); onChanged(); void load()
    }
    catch (e) { setError(errorMessage(e, 'The sources could not be read again.')) } finally { setBusy(false) }
  }
  const stop = async () => {
    if (!matrix) return
    setBusy(true)
    setError(null)
    try {
      await literatureMatrixApi.cancelExtraction(matrix.id)
      setNote('Stopped. Sources already read are kept; the rest were not read and not charged.')
      setRefreshRows(n => n + 1); onChanged(); await load()
    } catch (e) { setError(errorMessage(e, 'The run could not be stopped.')) } finally { setBusy(false) }
  }
  const withdrawConsent = async () => {
    if (!matrix) return
    setBusy(true)
    setError(null)
    try {
      await literatureMatrixApi.revokeConsent(matrix.id)
      setConsent(false)
      setNote('Your agreement is withdrawn. Nothing is sent to an AI service until you agree again; extracted values are kept.')
      await load()
    } catch (e) { setError(errorMessage(e, 'Your agreement could not be withdrawn.')) } finally { setBusy(false) }
  }

  if (!state || !plan) return <Panel title="Extract the evidence" id="lr-extract">{error ? <Notice tone="error">{error}</Notice> : <Loading />}</Panel>
  if (!state.matrixAvailable) return <Panel title="Extract the evidence" id="lr-extract"><Notice>Evidence extraction uses the Literature Matrix, which is switched off on this server.</Notice></Panel>
  const running = isRunActive(state.run)
  const remaining = extractable(state)
  const consentOk = state.consentAccepted || consent
  const extracting = part === 'extract'
  // The plan the footer's button carries: the clamped one when a limit applies, so its label, credits and ids all agree.
  const eff = limit && limit.later > 0 && !limit.blocked
    ? { ...plan, count: limit.now, credits: limit.now * state.creditsPerStudy, ids: sendIds ?? null,
        label: `Extract ${limit.now} of ${plan.count} ${plan.count === 1 ? 'source' : 'sources'} now · up to ${limit.now * state.creditsPerStudy} credits` }
    : plan
  // G3: the estimate counts only the sources the run will really send (not extracted yet, with text); details-only ones are skipped free.
  const sendable = chargeable(rows, eff.ids, eff.count, hiddenSet)
  const sendableEff = sendable ? withChargeable(eff, sendable.charged, state.creditsPerStudy) : eff
  const footer = extracting
    ? extractFooter({ plan: sendableEff, remaining, matrixRows: state.inMatrix, poolSize: state.poolSize, running, consentOk, limitReason: limit?.blocked ? limit.note : null })
    : evidenceFooter({ extracted: state.extracted })
  const onPrimary = () => { if (footer.action === 'extract') void start(); else onContinue() }
  const title = extracting ? 'Extract the evidence' : 'Review the evidence'
  const info = countsInfo(state)
  const rereadNow = rereadOffer(state)
  const quality = rows ? sourceQuality(rows, hiddenSet) : null
  const gate = extracting && remaining > 0 ? relevanceGate(partialInReview) : null
  const creditsLeft = user ? user.creditsLimit + (user.bonusCredits ?? 0) - user.creditsUsed : null
  const cost = creditNote({ creditsPerStudy: state.creditsPerStudy, count: sendable?.charged ?? eff.count, free: sendable?.free, creditsLeft, unlimitedWords: user?.plan === 'Unlimited' })
  const table = matrix ? (
    <div className="mt-4 h-[70vh] min-h-[420px] overflow-hidden rounded-xl border border-slate-200">
      <MatrixWorkspace embedded runOwnedByParent evidence={!extracting} matrix={matrix} onMatrixChange={setMatrix} onDeleted={() => { setMatrix(null); void load() }} hiddenStudyIds={hidden}
        onSelectionChange={setPicked} resetSelectionToken={resetPicked} refreshToken={refreshRows} />
    </div>
  ) : null
  const run = state.run
  return (
    <>
      <Panel title={title} id={extracting ? 'lr-extract' : 'lr-evidence'}
        description={extracting
          ? "Each source's aim, context, method, sample, findings and limitations, every value tied to the passage it came from. Unchanged sources are never extracted or charged twice."
          : 'Check what was extracted. Click a study to see the passage behind each value, and edit a value you disagree with.'}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {note ? <div className="mb-2"><Notice tone="success" role="status">{note}</Notice></div> : null}
        <div className="mb-2"><TextLevelSummary reviewId={review.id} refreshKey={`${state.extracted}-${review.revision}`} /></div>
        <div className="space-y-1 text-[13px] text-slate-800">
          <p className="font-medium text-slate-900">{info.summary}</p>
          {info.explanation ? (
            <p>{info.explanation}{info.actionable && onReviewSources ? <button type="button" className={cn(btn.link, 'ml-2')} onClick={onReviewSources}>Review the sources</button> : null}</p>
          ) : null}
          {quality ? <p>{quality}</p> : null}
          {hidden.length ? <p>{hidden.length} source{hidden.length === 1 ? '' : 's'} taken out of the review {hidden.length === 1 ? 'is' : 'are'} hidden below; anything extracted from them is kept.</p> : null}
        </div>
        {gate ? (
          <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-950">
            <span className="min-w-0 flex-1">{gate} You can extract now; extraction is not blocked.</span>
            {onReviewPartial ? <button type="button" className={btn.small} onClick={onReviewPartial}>Review them</button> : null}
          </div>
        ) : null}
        {run ? (
          <div className="mt-2">
            <Notice tone={run.status === 'Failed' ? 'error' : 'info'} role="status">
              {running ? (
                <span className="flex flex-wrap items-center gap-3">
                  <span className="min-w-0 flex-1">
                    Extracting… {run.studiesDone} of {run.studiesTotal} done.
                    <progress className="mt-1 block h-1.5 w-full" aria-label="Extraction progress" value={run.studiesDone} max={Math.max(1, run.studiesTotal)} />
                    <span className="block text-[12px]">You can leave this page: the run continues and this status is here when you come back.</span>
                  </span>
                  <button type="button" className={btn.small} disabled={busy} onClick={() => void stop()}>Stop</button>
                </span>
              ) : `Last run: ${run.status.toLowerCase()}, ${run.studiesDone} done, ${run.studiesSkipped} unchanged, ${run.studiesFailed} could not be read.${chargedLine(run, running)}`}
              {run.message ? ` ${run.message}` : ''}
            </Notice>
          </div>
        ) : null}
        {extracting && !state.consentAccepted ? (
          <label className="mt-3 flex items-start gap-2 text-[13px] text-slate-800">
            <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-0.5" />
            I agree that the text of these sources is sent to an AI service to extract the evidence.
          </label>
        ) : null}
        {extracting && state.consentAccepted ? (
          <p className="mt-2 text-[12px] text-slate-700">
            You agreed that the text of these sources is sent to an AI service.
            <button type="button" className={cn(btn.link, 'ml-2')} disabled={busy || running} onClick={() => void withdrawConsent()}>Withdraw agreement</button>
          </p>
        ) : null}
        {extracting && (remaining > 0 || state.inMatrix === 0) ? (
          <div className="mt-3 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {/* The scope the footer's Extract button covers, with the way back to all when rows are ticked. */}
              <span className="text-[13px] text-slate-800" role="status">
                {plan.scopeLine}
                {plan.scope === 'selected' ? <button type="button" className={cn(btn.link, 'ml-2')} onClick={() => setResetPicked(n => n + 1)}>Switch back to all</button> : null}
              </span>
              {state.extracted >= 2 ? <button type="button" onClick={onContinue} className={btn.secondary}>Continue with what is extracted</button> : null}
            </div>
            <p className="text-[13px] text-slate-800">{cost.line}</p>
            {cost.warning ? <p className="text-[13px] text-amber-900">{cost.warning}</p> : null}
            {limit?.note ? <p className="text-[13px] text-slate-800">{limit.note}</p> : null}
          </div>
        ) : null}
        {extracting && !running && rereadNow ? (
          <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[13px] text-slate-800" role="region" aria-label="Read sources again">
            <p>{rereadNow.line}</p>
            {rereadNow.note ? <p className="mt-1">{rereadNow.note}</p> : null}
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button type="button" className={btn.secondary} disabled={busy || !consentOk || rereadNow.blocked} onClick={() => void reread(rereadNow.ids)}>{rereadNow.label}</button>
              {!consentOk ? <span className="text-[12px] text-slate-700">Agree to the AI-service notice above first.</span> : null}
            </div>
          </div>
        ) : null}
        {extracting && matrix ? (
          <FullTextPanel rows={rows} onRowsChange={fn => setRows(cur => cur ? fn(cur) : cur)} hiddenIds={hiddenSet}
            uploadAllowed={consentOk} uploadBlockedReason="Agree to the AI-service notice above before uploading a file."
            onChanged={() => { setRefreshRows(n => n + 1); void load() }} />
        ) : null}
        {extracting ? table : state.extracted > 0 ? table : (
          <div className="mt-4 rounded-lg border border-dashed border-slate-300 p-6 text-center text-[14px] text-slate-700">
            Nothing has been extracted yet, so there is nothing to review.
            {onGoExtract ? <button type="button" className={cn(btn.link, 'ml-1')} onClick={onGoExtract}>Go to Extract</button> : null}
          </div>
        )}
      </Panel>
      <StepFooter onBack={onBack} backHint={extracting ? 'to screening' : 'to extraction'} summary={summary} reason={footer.reason}
        primaryLabel={footer.primaryLabel} onPrimary={onPrimary} busy={busy || running} />
    </>
  )
}
