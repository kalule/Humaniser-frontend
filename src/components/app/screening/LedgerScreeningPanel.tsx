import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AlertTriangle, ExternalLink, FileText, History, Keyboard, Loader2, ShieldCheck, Undo2, Users,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { cn } from '../../../lib/utils'
import { Modal } from '../../ui/Modal'
import { ActionMenu, type MenuItem } from '../../literatureReview/ActionMenu'
import { HighlightedText, EXCLUDE_MARK, INCLUDE_MARK } from './HighlightedText'
import { decidedCount, decisionAnnouncement, progressText, screeningTerms } from '../../../lib/screeningAids'
import { parseChips } from '../../../lib/systematicReviewEligibility'
import { ledgerErrorMessage, screeningLedgerApi } from '../../../api/screeningLedger'
import {
  DECISION_LABELS, STATE_LABELS, decisionForKey, decisionOptions, exclusionReasonError, percent, progressLines, rankingSummary,
} from '../../../lib/screeningLedger'
import type {
  LedgerExportFormat, QueueView, ScreeningLabel, ScreeningLabelDecision, ScreeningQueue, ScreeningQueueItem, ScreeningStage,
} from '../../../types/screeningLedger'
import { basisLabel, basisNote, includeLabel } from '../../../lib/fullTextAids'
import ScreeningSettingsDialog from './ScreeningSettingsDialog'
import StopScreeningDialog from './StopScreeningDialog'

/**
 * What the full text stage adds to a record: the text to read (instead of the abstract) and, when there is no text yet, the tools to
 * get it. Passed by the Full text step only, so the panel stays stage-neutral. While a record has no full text, Include, Exclude and
 * Uncertain are unavailable: a study can't be included, or excluded for a reason, on a report nobody has read.
 */
export interface FullTextSlot {
  renderText: (item: ScreeningQueueItem, ctx: { include: string[]; exclude: string[]; highlight: boolean }) => ReactNode
  renderRetrieval: (item: ScreeningQueueItem, reload: () => void) => ReactNode
}

interface LedgerScreeningPanelProps {
  reviewId: string
  stage:    ScreeningStage
  /** Called after any change that may alter counts shown elsewhere in the workspace. */
  onChanged?: () => void
  fullText?: FullTextSlot
}

const TONE: Record<'green' | 'red' | 'amber' | 'slate', string> = {
  green: 'bg-green-accent hover:brightness-95 text-white',
  red:   'bg-red-500 hover:bg-red-600 text-white',
  amber: 'bg-amber-accent hover:brightness-95 text-white',
  slate: 'bg-slate-600 hover:bg-slate-700 text-white',
}

const CHIP: Record<'green' | 'red' | 'amber' | 'slate', string> = {
  green: 'bg-green-tint text-green-text border-green-200',
  red:   'bg-red-50 text-red-700 border-red-200',
  amber: 'bg-amber-tint text-amber-text border-amber-200',
  slate: 'bg-slate-50 text-slate-600 border-slate-200',
}

const VIEW_LABELS: Record<QueueView, string> = {
  next: 'To screen', unresolved: 'Unresolved', reassess: 'Reassess', conflicts: 'Disagreements', included: 'Included', excluded: 'Excluded',
}

/** A dialog is open (this panel's own or anyone else's): screening shortcuts must not act behind it. */
function dialogOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

export default function LedgerScreeningPanel({ reviewId, stage, onChanged, fullText }: LedgerScreeningPanelProps) {
  const [view, setView] = useState<QueueView>('next')
  const [queue, setQueue] = useState<ScreeningQueue | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [excluding, setExcluding] = useState(false)
  const [criterionId, setCriterionId] = useState<string | null>(null)
  const [reasonText, setReasonText] = useState('')
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const [undoStack, setUndoStack] = useState<{ paperId: string; title: string; adjudication: boolean }[]>([])
  const [history, setHistory] = useState<ScreeningLabel[] | null>(null)
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [showStop, setShowStop] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [focusNext, setFocusNext] = useState(false)
  const [highlight, setHighlight] = useState<boolean>(() => {
    try { return localStorage.getItem('ledger.highlight') !== '0' } catch { return true }
  })
  const cardRef = useRef<HTMLElement>(null)
  const [methodsText, setMethodsText] = useState<string | null>(null)
  const [hideAi, setHideAi] = useState<boolean>(() => {
    try { return localStorage.getItem('ledger.hideAi') === '1' } catch { return false }
  })
  const [consecutiveExcludes, setConsecutiveExcludes] = useState(0)
  const [excludeBannerDismissed, setExcludeBannerDismissed] = useState(false)
  const reasonRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async (nextView: QueueView = view, cursor?: string | null): Promise<ScreeningQueue | null> => {
    setLoading(true)
    try {
      const q = await screeningLedgerApi.getQueue(reviewId, stage, nextView, 25, 0, cursor)
      setQueue(q)
      if (!cursor && q.progress.recordsSinceLastRelevant != null) {
        setConsecutiveExcludes(q.progress.recordsSinceLastRelevant)
      }
      setLoadError(null)
      return q
    } catch (err) {
      setLoadError(ledgerErrorMessage(err, 'Could not load the screening queue.'))
      return null
    } finally {
      setLoading(false)
    }
  }, [reviewId, stage, view])

  useEffect(() => { load(view) }, [reviewId, stage, view]) // eslint-disable-line react-hooks/exhaustive-deps

  // While the order is being updated, poll only its status; the record in front of the reviewer never jumps.
  const rankingState = queue?.ranking.state
  useEffect(() => {
    if (rankingState !== 'queued' && rankingState !== 'running') return
    const timer = window.setInterval(async () => {
      try {
        const ranking = await screeningLedgerApi.getRankingStatus(reviewId, stage)
        setQueue(q => (q ? { ...q, ranking } : q))
      } catch { /* the chip just stays as it was */ }
    }, 4000)
    return () => window.clearInterval(timer)
  }, [rankingState, reviewId, stage])

  const current = queue?.items[0] ?? null
  const canAdjudicate = queue?.access === 'owner' || queue?.access === 'adjudicator'
  const isOwner = queue?.access === 'owner'
  const adjudicating = view === 'conflicts'
  const independent = (queue?.requiredReviewers ?? 1) >= 2
  const aiHidden = hideAi || independent

  const resetForm = () => {
    setExcluding(false)
    setCriterionId(null)
    setReasonText('')
    setNote('')
    setFormError(null)
    setHistory(null)
  }

  const noText = !!fullText && !!current && (current.fullTextBasis ?? 'None') === 'None'
  const needsText = (decision: ScreeningLabelDecision) => noText && decision !== 'FullTextUnavailable'

  const decide = useCallback(async (decision: ScreeningLabelDecision) => {
    if (!current || saving || needsText(decision)) return
    if (decision === 'Exclude' && !excluding) {
      setExcluding(true)
      setTimeout(() => reasonRef.current?.focus(), 0)
      return
    }
    const problem = exclusionReasonError(decision, criterionId, reasonText)
    if (problem) { setFormError(problem); return }

    setSaving(true)
    try {
      await screeningLedgerApi.recordDecision(reviewId, current.paperId, {
        stage, decision,
        reason: decision === 'Exclude' ? (reasonText.trim() || null) : null,
        exclusionCriterionId: decision === 'Exclude' ? criterionId : null,
        note: note.trim() || null,
        rankingRunId: current.rankingRunId,
        rankPosition: current.rankPosition,
        asAdjudication: adjudicating,
        expectedCurrentLabelId: adjudicating ? null : current.currentLabel?.id ?? null,
      })
      setUndoStack(s => [...s.slice(-19), { paperId: current.paperId, title: current.title, adjudication: adjudicating }])
      resetForm()

      if (decision === 'Exclude') {
        setConsecutiveExcludes(c => c + 1)
        setExcludeBannerDismissed(false)
      } else if (decision === 'Include' || decision === 'Uncertain') {
        setConsecutiveExcludes(0)
        setExcludeBannerDismissed(false)
      }

      if (view === 'next' && queue) {
        const remaining = queue.items.filter(i => i.paperId !== current.paperId)
        if (remaining.length > 0) {
          // Keep already-loaded items on screen without reordering; refresh progress/ranking status only.
          const [progress, ranking] = await Promise.all([
            screeningLedgerApi.getProgress(reviewId, stage).catch(() => queue.progress),
            screeningLedgerApi.getRankingStatus(reviewId, stage).catch(() => queue.ranking),
          ])
          setQueue(prev => prev ? { ...prev, items: prev.items.filter(i => i.paperId !== current.paperId), progress, ranking } : prev)
          setAnnouncement(decisionAnnouncement(decision, progress))
        } else if (queue.hasMore && queue.nextCursor) {
          const q = await load('next', queue.nextCursor)
          if (q) setAnnouncement(decisionAnnouncement(decision, q.progress))
        } else {
          const q = await load('next')
          if (q) setAnnouncement(decisionAnnouncement(decision, q.progress))
        }
      } else {
        const q = await load()
        if (q) setAnnouncement(decisionAnnouncement(decision, q.progress))
      }
      setFocusNext(true)
      onChanged?.()
    } catch (err) {
      setFormError(ledgerErrorMessage(err, 'The decision could not be saved. Nothing was changed.'))
    } finally {
      setSaving(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, saving, excluding, criterionId, reasonText, note, reviewId, stage, adjudicating, load, onChanged, noText])

  const undo = useCallback(async () => {
    const last = undoStack[undoStack.length - 1]
    if (!last || saving) return
    setSaving(true)
    try {
      await screeningLedgerApi.undo(reviewId, last.paperId, stage, last.adjudication)
      setUndoStack(s => s.slice(0, -1))
      toast.success(`Decision withdrawn: ${last.title.slice(0, 60)}`)
      resetForm()
      const q = await load()
      setAnnouncement(`Decision withdrawn. ${q ? progressText(q.progress) : ''}`.trim())
      setFocusNext(true)
      onChanged?.()
    } catch (err) {
      toast.error(ledgerErrorMessage(err, 'Could not undo that decision.'))
    } finally {
      setSaving(false)
    }
  }, [undoStack, saving, reviewId, stage, load, onChanged])

  const toggleHistory = useCallback(async () => {
    if (!current) return
    if (history) { setHistory(null); return }
    try { setHistory(await screeningLedgerApi.getHistory(reviewId, current.paperId)) }
    catch (err) { toast.error(ledgerErrorMessage(err, 'Could not load the history.')) }
  }, [current, history, reviewId])

  // The record card takes focus after each decision, so keyboard screening keeps flowing; once focus leaves the card (the footer, another
  // control, another part of the page) single-key shortcuts stop acting, so a stray key press can never record a decision.
  useEffect(() => {
    if (focusNext && !loading) { cardRef.current?.focus({ preventScroll: true }); setFocusNext(false) }
  }, [focusNext, loading, current?.paperId])

  // Keys on the card: I/E/U/N decide, 1-9 pick a criterion while excluding, Enter confirms, Esc cancels, Z undoes, H shows history.
  const onCardKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (dialogOpen()) return
    const onButton = (e.target as HTMLElement).tagName === 'BUTTON'
    if (excluding && e.key === 'Escape') { e.preventDefault(); resetForm(); return }
    if (excluding && e.key === 'Enter' && !onButton) { e.preventDefault(); decide('Exclude'); return }
    if (isTyping(e.target)) return
    if (excluding && /^[1-9]$/.test(e.key) && queue) {
      const c = queue.criteria[Number(e.key) - 1]
      if (c) { e.preventDefault(); setCriterionId(c.id) }
      return
    }
    if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); undo(); return }
    if (e.key === 'h' || e.key === 'H') { e.preventDefault(); toggleHistory(); return }
    if (e.key === '?') { e.preventDefault(); setShowShortcuts(v => !v); return }
    const d = decisionForKey(stage, e.key)
    if (d) { e.preventDefault(); decide(d) }
  }

  const refreshOrder = async () => {
    try {
      const ranking = await screeningLedgerApi.refreshRanking(reviewId, stage)
      setQueue(q => (q ? { ...q, ranking } : q))
    } catch (err) { toast.error(ledgerErrorMessage(err, 'Could not request a new order.')) }
  }

  const runExport = async (format: LedgerExportFormat) => {
    try {
      const blob = await screeningLedgerApi.exportCsv(reviewId, format)
      download(blob, `${format === 'asreview' ? 'asreview-labels' : format === 'audit' ? 'screening-audit' : 'screening-ledger'}-${reviewId}.csv`)
    } catch (err) { toast.error(ledgerErrorMessage(err, 'The export failed.')) }
  }

  const openMethods = async () => {
    try { setMethodsText(await screeningLedgerApi.getMethodsText(reviewId)) }
    catch (err) { toast.error(ledgerErrorMessage(err, 'Could not build the methods text.')) }
  }

  if (loading && !queue) {
    return <div className="flex items-center gap-2 text-[13px] text-slate-600 py-10 justify-center"><Loader2 size={14} className="animate-spin" />Loading screening queue…</div>
  }
  if (loadError && !queue) {
    return <p className="text-[12px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{loadError}</p>
  }
  if (!queue) return null

  const p = queue.progress
  const ranking = rankingSummary(queue.ranking)
  const options = decisionOptions(stage)
  const decided = decidedCount(p)
  const { include: includeTerms, exclude: excludeTerms } = screeningTerms(
    queue.criteria.map(c => ({ include: parseChips(c.include), exclude: parseChips(c.exclude) })), queue.researchQuestion)
  const views: QueueView[] = ['next', 'unresolved', 'reassess', 'included', 'excluded', ...(canAdjudicate ? ['conflicts' as const] : [])]
  const viewCount = (v: QueueView): number | undefined =>
    v === 'unresolved' ? p.unresolved : v === 'reassess' ? p.needsReassessment : v === 'conflicts' ? p.conflicts
      : v === 'included' ? p.myIncluded : v === 'excluded' ? p.myExcluded : p.unscreened
  const menuItems: MenuItem[] = [
    ...(queue.ranking.canTrain ? [{ key: 'refresh', label: 'Refresh suggested order', onSelect: () => { void refreshOrder() } }] : []),
    { key: 'ledger', label: 'Export the screening ledger', description: 'Every record, unscreened included (CSV)', separated: queue.ranking.canTrain, onSelect: () => { void runExport('ledger') } },
    { key: 'audit', label: 'Export the audit history', description: 'Every decision and change (CSV)', onSelect: () => { void runExport('audit') } },
    { key: 'asreview', label: 'Export for ASReview LAB', onSelect: () => { void runExport('asreview') } },
    { key: 'methods', label: 'Methods text from the record', onSelect: () => { void openMethods() } },
    ...(isOwner ? [
      { key: 'stop', label: 'Stop screening', description: 'Record why, and move on with the rest unscreened', separated: true, onSelect: () => setShowStop(true) },
      { key: 'settings', label: 'Screening settings', onSelect: () => setShowSettings(true) },
    ] : []),
  ]

  return (
    <div className="mb-6">
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>

      {/* Toolbar: views, order freshness, options */}
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div role="group" aria-label="Which records to show" className="flex flex-wrap p-0.5 bg-slate-100 rounded-lg border border-slate-200">
          {views.map(v => {
            const count = viewCount(v)
            return (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => { resetForm(); setView(v) }}
                className={cn('px-3 py-1 text-[13px] font-medium rounded-md transition-all outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
                  view === v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-700 hover:text-slate-900')}>
                {VIEW_LABELS[v]}{count !== undefined ? ` (${count})` : ''}
              </button>
            )
          })}
        </div>

        <span className={cn('inline-flex items-center gap-1.5 text-[12px] font-semibold border rounded-full px-2.5 py-1', CHIP[ranking.tone])}
          title={[queue.ranking.message, queue.ranking.modelName && `Model ${queue.ranking.modelName}, ASReview ${queue.ranking.asReviewVersion ?? '?'}, seed ${queue.ranking.seed ?? '?'}`,
            queue.ranking.serviceAvailable === false ? 'Ranking service unreachable' : null, 'The order is only a suggestion of what to screen first. It is not a probability that a record is eligible.']
            .filter(Boolean).join('\n')}>
          {(queue.ranking.state === 'queued' || queue.ranking.state === 'running') && <Loader2 size={11} className="animate-spin" aria-hidden />}
          {ranking.text}
        </span>
        {queue.ranking.canTrain && (queue.ranking.serviceAvailable === false || queue.ranking.state === 'failed') && (
          <button type="button" onClick={() => { void refreshOrder() }}
            className="text-[12px] font-semibold text-purple-700 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 rounded">
            Try again
          </button>
        )}

        <div className="ml-auto"><ActionMenu label="Screening options" items={menuItems} /></div>
      </div>

      {/* Progress: counts only, no recall figure */}
      <div className="border border-slate-200 rounded-xl px-4 py-3 mb-4">
        <div role="progressbar" aria-label="Records decided" aria-valuemin={0} aria-valuemax={p.uniqueRecords} aria-valuenow={decided} aria-valuetext={progressText(p)}
          className="h-2 rounded-full bg-slate-100 overflow-hidden flex mb-2">
          <div className="bg-violet-500" style={{ width: `${percent(p.screened, p.uniqueRecords)}%` }} />
          <div className="bg-amber-400" style={{ width: `${percent(p.unresolved + p.conflicts, p.uniqueRecords)}%` }} />
        </div>
        <p className="mb-1 text-[13px] font-medium text-slate-900">{progressText(p)}</p>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-slate-700">
          {progressLines(p).map(line => <span key={line}>{line}</span>)}
          {p.agreement && (
            <span className="inline-flex items-center gap-1"><Users size={12} aria-hidden />
              Agreement {p.agreement.percentAgreement}% over {p.agreement.pairs} records{p.agreement.cohensKappa !== null && `, κ = ${p.agreement.cohensKappa}`}
            </span>
          )}
        </div>
        {p.latestStop && (
          <p className="text-[12px] text-slate-700 mt-2">
            Screening was stopped on {new Date(p.latestStop.stoppedAt).toLocaleDateString()} ({p.latestStop.reason}); {p.latestStop.unscreenedCount} records were left unscreened and remain unscreened. You can still continue.
          </p>
        )}
      </div>

      {view === 'next' && consecutiveExcludes >= 25 && !excludeBannerDismissed && (
        <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-950">
          <span>
            You&apos;ve excluded {consecutiveExcludes} consecutive records. Consider reviewing remaining uncertain items or proceeding to Full-Text Screening.
          </span>
          <div className="flex items-center gap-2">
            {p.unresolved > 0 && (
              <button type="button" onClick={() => { resetForm(); setView('unresolved') }}
                className="rounded-md border border-amber-400 bg-white px-2.5 py-1 text-[12px] font-medium text-amber-900 hover:bg-amber-100">
                Review uncertain ({p.unresolved})
              </button>
            )}
            <button type="button" onClick={() => { setExcludeBannerDismissed(true); setConsecutiveExcludes(0) }}
              className="rounded-md px-2.5 py-1 text-[12px] font-medium text-amber-900 underline hover:text-amber-950">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {!current ? (
        <div className="py-12 text-center border border-slate-200 border-dashed rounded-xl bg-slate-50/50">
          <p className="text-[14px] font-semibold text-slate-600 mb-1">
            {view === 'next' ? (p.uniqueRecords === 0 ? 'No records are in scope for this stage yet.' : 'Nothing left for you to screen here.') : `No records in "${VIEW_LABELS[view]}".`}
          </p>
          {view === 'next' && p.awaitingOtherReviewers > 0 && <p className="text-[12px] text-slate-600">{p.awaitingOtherReviewers} records are waiting for another reviewer's independent decision.</p>}
          {undoStack.length > 0 && (
            <button onClick={undo} className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-semibold text-violet-600 hover:text-violet-700"><Undo2 size={12} /> Undo last decision</button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-4">
          <section ref={cardRef} tabIndex={-1} aria-label="Record to screen" onKeyDown={onCardKeyDown}
            className="border border-slate-200 rounded-xl overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
            <div className="px-5 py-4 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-2 mb-2 text-[12px]">
                <span className="font-semibold text-slate-700 bg-slate-100 rounded px-1.5 py-0.5">{STATE_LABELS[current.state]}</span>
                {fullText && (
                  <span className="font-semibold text-slate-800 bg-white border border-slate-300 rounded px-1.5 py-0.5">
                    {basisLabel(current.fullTextBasis, current.fullTextSource)}
                  </span>
                )}
                {current.rankPosition !== null && (
                  <span className="text-slate-700" title="Its place in the suggested order. Not a probability of eligibility.">#{current.rankPosition} in the suggested order</span>
                )}
                {current.needsReassessment && <span className="font-semibold text-amber-text bg-amber-tint rounded px-1.5 py-0.5">Decided under earlier criteria</span>}
                {current.linkedDuplicates > 0 && <span className="text-slate-700">{current.linkedDuplicates} duplicate record{current.linkedDuplicates > 1 ? 's' : ''} merged into this one</span>}
                {current.evidenceRole === 'Contextual' && <span className="text-slate-700">Marked as background source</span>}
                {current.otherReviewerCount > 0 && !adjudicating && (
                  <span className="inline-flex items-center gap-1 text-slate-700"><ShieldCheck size={11} />
                    {current.otherReviewerCount} other reviewer{current.otherReviewerCount > 1 ? 's have' : ' has'} decided — hidden until you decide
                  </span>
                )}
              </div>
              <h3 className="text-[16px] font-bold text-slate-900 leading-snug mb-1">
                <HighlightedText text={current.title} include={includeTerms} exclude={excludeTerms} enabled={highlight} />
              </h3>
              <p className="text-[12px] text-slate-700">
                {current.authors || 'Authors not recorded'}
                {current.publicationDate && ` · ${current.publicationDate}`}
                {current.journal && ` · ${current.journal}`}
                {` · ${current.source}`}
                {current.sourceUrl && (
                  <a href={current.sourceUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-0.5 ml-2 text-violet-600 hover:text-violet-700">
                    Source <ExternalLink size={11} />
                  </a>
                )}
              </p>
            </div>

            {fullText ? (
              <div className="px-5 py-4">{fullText.renderText(current, { include: includeTerms, exclude: excludeTerms, highlight })}</div>
            ) : (
            <div className="px-5 py-4 text-[13px] leading-relaxed text-slate-700 max-h-[360px] overflow-y-auto">
              {current.hasAbstract
                ? <p className="whitespace-pre-line"><HighlightedText text={current.abstract ?? ''} include={includeTerms} exclude={excludeTerms} enabled={highlight} /></p>
                : <p className="text-slate-600 italic">No abstract is available. Decide on the title and details, mark it uncertain, or retrieve the full text. A missing abstract is not a reason to exclude.</p>}
            </div>
            )}

            {!aiHidden && current.aiSuggestion && current.aiSuggestion.overall !== 'Pending' && (
              <p className="px-5 pb-3 text-[12px] text-slate-600">
                AI suggestion: {current.aiSuggestion.overall}. This is not a screening decision and is never used to train the order.
              </p>
            )}

            {adjudicating && <AdjudicationContext reviewId={reviewId} paperId={current.paperId} stage={stage} />}

            <div className="px-5 py-4 bg-slate-50/70 border-t border-slate-100">
              {excluding && (
                <div className="mb-3">
                  <p className="text-[12px] font-semibold text-slate-700 uppercase tracking-widest mb-1.5">Reason for exclusion</p>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {queue.criteria.map((c, i) => (
                      <button key={c.id} onClick={() => { setCriterionId(id => (id === c.id ? null : c.id)); setFormError(null) }}
                        className={cn('px-2.5 py-1 text-[12px] rounded-lg border transition',
                          criterionId === c.id ? 'bg-red-50 border-red-300 text-red-700 font-semibold' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300')}>
                        <span className="text-slate-600 mr-1">{i + 1}</span>{c.name || c.type}
                      </button>
                    ))}
                  </div>
                  <input ref={reasonRef} value={reasonText} onChange={e => { setReasonText(e.target.value); setFormError(null) }}
                    placeholder={criterionId ? 'Add detail (optional)' : 'Or write the reason'}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-[13px] outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100" />
                </div>
              )}
              <input value={note} onChange={e => setNote(e.target.value)} placeholder="Note (optional, kept in the audit history)"
                className="w-full mb-3 px-3 py-1.5 border border-slate-200 rounded-lg text-[12px] outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100" />
              {formError && <p className="text-[12px] text-red-600 mb-2">{formError}</p>}

              {fullText && (
                <div className="mb-3">
                  {fullText.renderRetrieval(current, () => { void load() })}
                  <p className="text-[13px] text-slate-800">{basisNote(current.fullTextBasis)}</p>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {options.map(o => (
                  <button key={o.decision} disabled={saving || needsText(o.decision)} onClick={() => decide(o.decision)}
                    title={needsText(o.decision) ? 'Get the full text, or assess on the abstract, first' : o.hint}
                    className={cn('px-4 py-2 rounded-lg text-[13px] font-semibold transition disabled:opacity-60', TONE[o.tone],
                      excluding && o.decision === 'Exclude' && 'ring-2 ring-red-300')}>
                    {excluding && o.decision === 'Exclude' ? 'Confirm exclusion' : fullText && o.decision === 'Include' ? includeLabel(current.fullTextBasis) : o.label}
                    <kbd className="ml-2 text-[10px] opacity-70 uppercase">{excluding && o.decision === 'Exclude' ? '↵' : o.key}</kbd>
                  </button>
                ))}
                {excluding && <button onClick={resetForm} className="text-[12px] text-slate-700 hover:text-slate-700 px-2">Cancel</button>}
                {saving && <Loader2 size={14} className="animate-spin text-slate-600" />}
                <div className="flex items-center gap-1 ml-auto">
                  <button onClick={undo} disabled={undoStack.length === 0 || saving} className="flex items-center gap-1 px-2 py-1.5 text-[12px] text-slate-700 hover:text-slate-700 disabled:opacity-40" title="Undo your last decision (Z)">
                    <Undo2 size={13} /> Undo
                  </button>
                  <button onClick={toggleHistory} className="flex items-center gap-1 px-2 py-1.5 text-[12px] text-slate-700 hover:text-slate-700" title="Decision history (H)">
                    <History size={13} /> History
                  </button>
                  <button onClick={() => setShowShortcuts(v => !v)} className="p-1.5 text-slate-600 hover:text-slate-600" aria-label="Keyboard shortcuts"><Keyboard size={13} /></button>
                </div>
              </div>
              {adjudicating && <p className="text-[12px] text-slate-700 mt-2">Your choice settles the disagreement. Each reviewer's own decision is kept.</p>}
              {showShortcuts && (
                <p className="text-[12px] text-slate-700 mt-2">
                  {options.map(o => `${o.key.toUpperCase()} ${o.label}`).join(' · ')} · 1–9 pick a criterion while excluding · Enter confirm · Esc cancel · Z undo · H history.
                  Shortcut keys work while this record is selected: click it, or press Tab to reach it.
                </p>
              )}
            </div>

            {history && (
              <div className="px-5 py-3 border-t border-slate-100 text-[12px]">
                <p className="text-[12px] font-semibold text-slate-700 uppercase tracking-widest mb-1.5">Decision history</p>
                {history.length === 0 ? <p className="text-slate-600">No decisions you can see yet.</p> : (
                  <ul className="space-y-1">
                    {history.map(h => (
                      <li key={h.id} className={cn('flex flex-wrap gap-x-2', !h.isCurrent && 'text-slate-600')}>
                        <span className="font-semibold">{h.stage === 'FullText' ? 'Full text' : 'Title/abstract'}: {DECISION_LABELS[h.decision]}</span>
                        {h.role === 'Adjudication' && <span>(adjudication)</span>}
                        <span>by {h.reviewerName ?? 'a reviewer'}</span>
                        <span>{new Date(h.decidedAt).toLocaleString()}</span>
                        {h.reason && <span>— {h.reason}</span>}
                        {h.importedFromLegacy && <span>(copied from an earlier manual decision)</span>}
                        {h.needsReassessment && h.isCurrent && <span className="text-amber-text">(earlier criteria)</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          <aside className="border border-slate-200 rounded-xl px-4 py-3 h-fit">
            <p className="text-[12px] font-semibold text-slate-700 uppercase tracking-widest mb-2 flex items-center gap-1.5"><FileText size={12} /> Eligibility criteria</p>
            {queue.criteria.length === 0 ? <p className="text-[13px] text-slate-700">No criteria with a description yet.</p> : (
              <ol className="space-y-3">
                {queue.criteria.map((c, i) => {
                  const inc = parseChips(c.include)
                  const exc = parseChips(c.exclude)
                  return (
                    <li key={c.id} className="text-[13px] text-slate-700">
                      <p className="font-semibold text-slate-900"><span className="text-slate-600 mr-1">{i + 1}.</span>{c.name || c.type}</p>
                      <p>{c.description}</p>
                      {inc.length > 0 && (
                        <div className="mt-1"><p className="font-medium text-green-800">Include</p>
                          <ul className="list-disc pl-4">{inc.map(t => <li key={t}>{t}</li>)}</ul></div>
                      )}
                      {exc.length > 0 && (
                        <div className="mt-1"><p className="font-medium text-red-800">Exclude</p>
                          <ul className="list-disc pl-4">{exc.map(t => <li key={t}>{t}</li>)}</ul></div>
                      )}
                    </li>
                  )
                })}
              </ol>
            )}
            <label className="flex items-start gap-2 mt-4 text-[13px] text-slate-800 cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={highlight} onChange={e => {
                setHighlight(e.target.checked)
                try { localStorage.setItem('ledger.highlight', e.target.checked ? '1' : '0') } catch { /* ignore */ }
              }} />
              <span>Mark my Include and Exclude terms in the record</span>
            </label>
            {highlight && (includeTerms.length > 0 || excludeTerms.length > 0) && (
              <p className="mt-1 text-[12px] text-slate-700">
                <mark className={INCLUDE_MARK}>Include</mark> <mark className={EXCLUDE_MARK}>Exclude</mark>{' '}
                Marks help you scan; they are not a decision, and a record can be eligible without them.
              </p>
            )}
            {!independent && (
              <label className="flex items-center gap-2 mt-4 text-[12px] text-slate-700 cursor-pointer">
                <input type="checkbox" checked={hideAi} onChange={e => {
                  setHideAi(e.target.checked)
                  try { localStorage.setItem('ledger.hideAi', e.target.checked ? '1' : '0') } catch { /* ignore */ }
                }} />
                Hide AI suggestions while I screen
              </label>
            )}
            {independent && <p className="mt-4 text-[12px] text-slate-700">Independent screening: AI suggestions and other reviewers' decisions are hidden until you decide.</p>}
          </aside>
        </div>
      )}

      {showStop && (
        <StopScreeningDialog reviewId={reviewId} stage={stage} progress={p} onClose={() => setShowStop(false)}
          onStopped={() => { setShowStop(false); load(); onChanged?.() }} />
      )}
      {showSettings && (
        <ScreeningSettingsDialog reviewId={reviewId} onClose={() => setShowSettings(false)}
          onChanged={() => { load(); onChanged?.() }} />
      )}
      <Modal isOpen={methodsText !== null} onClose={() => setMethodsText(null)} title="Methods text from the screening record" size="lg">
        <p className="text-[13px] leading-relaxed text-slate-700 whitespace-pre-line mb-3">{methodsText}</p>
        <p className="text-[12px] text-slate-600 mb-3">Built only from recorded decisions, settings and stopping records. It states unfinished work as unfinished.</p>
        <button onClick={() => { navigator.clipboard?.writeText(methodsText ?? ''); toast.success('Copied') }}
          className="px-3 py-1.5 text-[12px] font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-lg">Copy</button>
      </Modal>
    </div>
  )
}

/** For an adjudicator: every reviewer's decision on the disputed record (visible because all required reviewers have decided). */
function AdjudicationContext({ reviewId, paperId, stage }: { reviewId: string; paperId: string; stage: ScreeningStage }) {
  const [labels, setLabels] = useState<ScreeningLabel[] | null>(null)
  useEffect(() => {
    let cancelled = false
    screeningLedgerApi.getHistory(reviewId, paperId)
      .then(h => { if (!cancelled) setLabels(h.filter(l => l.isCurrent && l.stage === stage && l.role === 'Reviewer')) })
      .catch(() => { if (!cancelled) setLabels([]) })
    return () => { cancelled = true }
  }, [reviewId, paperId, stage])
  if (!labels || labels.length === 0) return null
  return (
    <div className="px-5 pb-3">
      <p className="flex items-center gap-1.5 text-[12px] font-semibold text-amber-text mb-1"><AlertTriangle size={12} /> Reviewers disagree</p>
      <ul className="text-[12px] text-slate-600 space-y-0.5">
        {labels.map(l => <li key={l.id}>{l.reviewerName ?? 'Reviewer'}: <span className="font-semibold">{DECISION_LABELS[l.decision]}</span>{l.reason && ` — ${l.reason}`}</li>)}
      </ul>
    </div>
  )
}
