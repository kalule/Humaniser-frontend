import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence } from 'framer-motion'
import { ChevronDown, ChevronUp, Loader2, UserCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { ledgerErrorMessage, screeningLedgerApi } from '../../../api/screeningLedger'
import type { ScreeningSettings, ScreeningStage } from '../../../types/screeningLedger'
import LedgerScreeningPanel, { type FullTextSlot } from './LedgerScreeningPanel'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import ConfirmActionModal from '../ConfirmActionModal'
import { btn } from '../../literatureReview/styles'

interface LedgerScreeningSectionProps {
  reviewId:  string
  stage:     ScreeningStage
  onChanged?: () => void
  /**
   * The AI screening UI. In reviewer-led mode it is shown collapsed, labelled as suggestions. A function receives the review's
   * screening mode, so the AI controls can describe what they will actually do in that mode.
   */
  children:  ReactNode | ((mode: 'AiAssisted' | 'ReviewerLedger') => ReactNode)
  /** Full text stage only: the text to read and the retrieval tools, shown on each record in reviewer-led screening. */
  fullText?: FullTextSlot
}

/**
 * Puts the reviewer screening ledger into a screening step. AI-assisted reviews (the original workflow) keep their UI and
 * get an opt-in. Reviewer-led reviews screen record by record, and the AI output is demoted to suggestions.
 */
export default function LedgerScreeningSection({ reviewId, stage, onChanged, children, fullText }: LedgerScreeningSectionProps) {
  const [settings, setSettings] = useState<ScreeningSettings | null>(null)
  const [switching, setSwitching] = useState(false)
  const [confirmSwitch, setConfirmSwitch] = useState(false)
  const [showAi, setShowAi] = useState(false)
  const loadDetail = useSystematicReviewStore(s => s.loadDetail)
  const refreshTimer = useRef<number | null>(null)

  // The workspace's step summaries come from the review detail. Refresh it after decisions, at most every few seconds,
  // so screening quickly with the keyboard does not reload the whole review on every key press.
  const changed = useCallback(() => {
    if (refreshTimer.current) window.clearTimeout(refreshTimer.current)
    refreshTimer.current = window.setTimeout(() => {
      loadDetail(reviewId).catch(() => {})
      onChanged?.()
    }, 2500)
  }, [loadDetail, reviewId, onChanged])
  useEffect(() => () => { if (refreshTimer.current) window.clearTimeout(refreshTimer.current) }, [])

  useEffect(() => {
    screeningLedgerApi.getSettings(reviewId).then(setSettings).catch(() => setSettings(null))
  }, [reviewId])

  const switchToLedger = async () => {
    setSwitching(true)
    try {
      setSettings(await screeningLedgerApi.updateSettings(reviewId, { mode: 'ReviewerLedger' }))
      toast.success('Reviewer-led screening is on. Your earlier manual decisions were copied into the record.')
      setConfirmSwitch(false)
      await loadDetail(reviewId).catch(() => {})
      onChanged?.()
    } catch (err) {
      toast.error(ledgerErrorMessage(err, 'Could not switch modes.'))
    } finally {
      setSwitching(false)
    }
  }

  if (!settings || settings.mode === 'AiAssisted') {
    return (
      <>
        {settings?.access === 'owner' && (
          // One line, so the records stay on the first screen. The long explanation is behind "How this works".
          <details className="group mb-4 rounded-xl border border-violet-200 bg-violet-50/50 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <UserCheck size={15} className="shrink-0 text-violet-600" aria-hidden />
              <p className="text-[13px] text-slate-700">
                <span className="font-semibold text-slate-900">AI-assisted</span> — the AI decides records from your criteria.
                {' '}Switch to <span className="font-semibold">Reviewer-led</span> to decide each record yourself (AI suggestions never exclude papers).
              </p>
              <summary className="ml-auto cursor-pointer list-none text-[12px] font-medium text-violet-700 underline">How this works</summary>
              <button type="button" onClick={() => setConfirmSwitch(true)} disabled={switching} className={btn.small}>
                {switching && <Loader2 size={12} className="animate-spin" aria-hidden />} Switch to reviewer-led
              </button>
            </div>
            <p className="mt-2 text-[12px] leading-relaxed text-slate-600">
              Reviewer-led screening records your own decision on each record, at each stage, with reasons and full history. Independent
              second reviewers and adjudication are supported. Unscreened records can be put in a suggested order learned from your
              decisions (ASReview active learning); the order never excludes anything, and AI verdicts stay as suggestions only.
            </p>
          </details>
        )}
        {typeof children === 'function' ? children('AiAssisted') : children}
        <AnimatePresence>
          {confirmSwitch && (
            <ConfirmActionModal
              title="Switch to reviewer-led screening?"
              message="You will decide each record yourself, one at a time. Your earlier manual decisions are copied into the record. AI verdicts become suggestions only: they no longer decide who is included. This page has no way to switch back."
              confirmLabel="Switch to reviewer-led"
              tone="reversible"
              onClose={() => { if (!switching) setConfirmSwitch(false) }}
              onConfirm={switchToLedger}
            />
          )}
        </AnimatePresence>
      </>
    )
  }

  return (
    <>
      <LedgerScreeningPanel reviewId={reviewId} stage={stage} onChanged={changed} fullText={fullText} />
      <div className="border border-slate-200 rounded-xl overflow-hidden">
        <button type="button" aria-expanded={showAi} onClick={() => setShowAi(v => !v)} className="w-full flex items-center gap-2 px-4 py-3 hover:bg-slate-50/60 text-left outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
          <span className="text-[13px] font-bold text-slate-800">AI suggestions</span>
          <span className="text-[12px] text-slate-600">Not screening decisions. Never counted, exported as decisions, or used to train the order.</span>
          <span className="ml-auto">{showAi ? <ChevronUp size={14} className="text-slate-600" /> : <ChevronDown size={14} className="text-slate-600" />}</span>
        </button>
        {showAi && (
          <div className="px-4 pb-4 pt-2 border-t border-slate-100">
            <p className="text-[12px] text-slate-700 mb-3 leading-relaxed">
              In reviewer-led screening, AI suggestions cover the next unresolved records in the suggested order that have none
              yet, the ones you are about to see, rather than the whole pool. Choose how many (100 unless you change it).
            </p>
            {typeof children === 'function' ? children('ReviewerLedger') : children}
          </div>
        )}
      </div>
    </>
  )
}
