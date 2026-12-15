import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { ChevronDown, Loader2, Plus, RefreshCw, Sparkles } from 'lucide-react'
import { cn, formatDate } from '../../../lib/utils'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import type { SearchStringHistoryItem, SearchStringItem, SystematicReviewDetail } from '../../../types/systematicReview'
import { criterionTitle, parseChips } from '../../../lib/systematicReviewEligibility'
import { MAX_TOTAL_RECORDS, effectiveSearchCaps } from '../../../lib/searchQuery'
import { Modal } from '../../ui/Modal'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'
import { useSaveTracker } from '../saveTracker'
import { ProtocolLockPanel } from '../eligibility/ProtocolLockPanel'
import { SearchStringCard } from './SearchStringCard'

const FALLBACK_WARNING = "Couldn't draft searches with AI just now, so this is a basic search built from your criteria names. Edit it, or try Regenerate, before fetching."

function undoToast(message: string, undo: () => Promise<void>) {
  toast(t => (
    <span className="flex items-center gap-3 text-[14px]">
      {message}
      <button
        type="button"
        onClick={() => { toast.dismiss(t.id); void undo().then(() => toast.success('Undone.')).catch(() => toast.error("Couldn't undo. Please check your searches.")) }}
        className="rounded font-semibold text-purple-deep underline outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"
      >
        Undo
      </button>
    </span>
  ), { duration: 10_000 })
}

/** Which criteria shape the search, with their Include terms, and which are only used at screening. */
function CriteriaStrip({ detail, onEditCriteria }: { detail: SystematicReviewDetail; onEditCriteria: () => void }) {
  const search = detail.criteria.filter(c => c.searchStringUse === 'DatabaseFilter')
  const screening = detail.criteria.filter(c => c.searchStringUse === 'ScreeningOnly')
  return (
    <section aria-labelledby="sr-ss-criteria" className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id="sr-ss-criteria" className="mr-auto text-[15px] font-semibold text-slate-900">Criteria that shape the search</h3>
        <button type="button" onClick={onEditCriteria} className="rounded text-[13px] font-medium text-purple-deep underline outline-none hover:text-purple-accent focus-visible:ring-2 focus-visible:ring-purple-accent/40">
          Edit criteria
        </button>
      </div>
      {search.length === 0 ? (
        <p className="mt-1 text-[13px] text-slate-800">No criteria are set to "Use to find papers", so drafts use your research question alone.</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {search.map(c => (
            <li key={c.id} className="text-[13px]">
              <span className="font-semibold text-slate-900">{criterionTitle(c)}</span>
              {parseChips(c.include).length > 0
                ? <span className="text-slate-800">: {parseChips(c.include).join(' · ')}</span>
                : <span className="text-amber-text">: no Include terms yet</span>}
            </li>
          ))}
        </ul>
      )}
      {screening.length > 0 && (
        <p className="mt-2 text-[13px] text-slate-700">
          Not searched (screening only): {screening.map(criterionTitle).join(', ')}. Exclude terms are applied at screening too, never in the search.
        </p>
      )}
    </section>
  )
}

function HistoryPanel({ history, readOnly, onRestore }: {
  history: SearchStringHistoryItem[]
  readOnly: boolean
  onRestore: (h: SearchStringHistoryItem) => void
}) {
  const [open, setOpen] = useState(false)
  if (history.length === 0) return null
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <button type="button" aria-expanded={open} aria-controls="sr-ss-history" onClick={() => setOpen(v => !v)}
        className="flex w-full items-center gap-1.5 rounded text-left text-[14px] font-semibold text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
        <ChevronDown size={15} aria-hidden className={cn('transition-transform', open && 'rotate-180')} />
        Earlier searches ({history.length})
      </button>
      {open && (
        <div id="sr-ss-history">
          <p className="mt-1 text-[13px] text-slate-700">Kept whenever searches are regenerated, so the exact search behind earlier results can be reported.</p>
          <ol className="mt-2 space-y-2">
            {history.map(h => (
              <li key={h.id} className="rounded-lg border border-slate-200 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-700">
                  <span>Replaced {formatDate(h.archivedAt)}</span>
                  <span>· {h.fetchedPaperCount} {h.fetchedPaperCount === 1 ? 'paper' : 'papers'} fetched with it</span>
                  {!readOnly && (
                    <button type="button" className={`${btn.small} ml-auto`} onClick={() => onRestore(h)}>Restore as a new search</button>
                  )}
                </div>
                <p className="mt-1 break-words font-mono text-[12px] text-slate-800">{h.queryText}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  )
}

/**
 * Step 2 of a systematic review. While there are no searches, one card drafts them from the criteria (the step's single primary
 * action). Each search is edited as concepts or as text, shows how each chosen database reads it, and can count its results for
 * free. Regenerate says which hand-edited searches it replaces and can be undone; earlier versions can be restored. Once the
 * protocol is locked, searches are read-only until the student amends the protocol with a reason.
 */
export function SearchStringsStep({ detail, onEditCriteria }: { detail: SystematicReviewDetail; onEditCriteria: () => void }) {
  const store = useSystematicReviewStore()
  const getHistory = useSystematicReviewStore(s => s.getSearchStringHistory)
  const getAmendments = useSystematicReviewStore(s => s.getProtocolAmendments)
  const tracker = useSaveTracker()
  const reviewId = detail.id
  const [generating, setGenerating] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)
  const [confirmRegen, setConfirmRegen] = useState(false)
  const [deleting, setDeleting] = useState<{ item: SearchStringItem; index: number } | null>(null)
  const [amendmentReason, setAmendmentReason] = useState<string | null>(null)
  const [history, setHistory] = useState<SearchStringHistoryItem[]>([])
  const [historyKey, setHistoryKey] = useState(0)
  const [expandId, setExpandId] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')

  const lockedAt = detail.protocol.lockedAt ?? null
  const readOnly = !!lockedAt && !amendmentReason
  const strings = detail.searchStrings
  const sources = detail.protocol.databasesSearched.length ? detail.protocol.databasesSearched : []
  const edited = strings.filter(s => s.isUserEdited && s.queryText.trim())
  const caps = effectiveSearchCaps(strings)

  useEffect(() => {
    let cancelled = false
    getHistory(reviewId).then(h => { if (!cancelled) setHistory(h) }).catch(() => {})
    return () => { cancelled = true }
  }, [getHistory, reviewId, historyKey])
  const loadAmendments = useCallback(() => getAmendments(reviewId), [getAmendments, reviewId])

  /** Re-creates searches from their text (used by Undo and Restore). */
  const recreate = async (texts: string[]) => {
    for (const t of texts) {
      const created = await store.createSearchString(reviewId, amendmentReason)
      if (t.trim()) await store.updateSearchString(reviewId, created.id, t, amendmentReason)
    }
  }

  const generate = async () => {
    const before = strings.map(s => s.queryText).filter(t => t.trim())
    setGenerating(true)
    setGenError(null)
    try {
      const { usedFallback } = await tracker.track(() => store.generateSearchStrings(reviewId, amendmentReason))
      setFallback(usedFallback)
      setConfirmRegen(false)
      setHistoryKey(k => k + 1)
      const n = useSystematicReviewStore.getState().details[reviewId]?.searchStrings.length ?? 0
      const message = usedFallback ? FALLBACK_WARNING : `${n} ${n === 1 ? 'search' : 'searches'} drafted from your criteria.`
      setAnnouncement(message)
      if (before.length > 0) {
        undoToast(`${n} ${n === 1 ? 'search' : 'searches'} replaced.`, () => tracker.track(async () => {
          for (const s of useSystematicReviewStore.getState().details[reviewId]?.searchStrings ?? []) await store.deleteSearchString(reviewId, s.id, amendmentReason)
          await recreate(before)
        }))
      }
    } catch {
      setGenError("Couldn't draft searches just now. Try again, or write your own.")
    } finally {
      setGenerating(false)
    }
  }

  const addBlank = async () => {
    try {
      const created = await tracker.track(() => store.createSearchString(reviewId, amendmentReason))
      setExpandId(created.id)
      setAnnouncement('Empty search added.')
    } catch { toast.error("Couldn't add a search.") }
  }

  const restore = async (h: SearchStringHistoryItem) => {
    try {
      await tracker.track(() => recreate([h.queryText]))
      setAnnouncement('Earlier search restored as a new search.')
    } catch { toast.error("Couldn't restore that search.") }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    const { item, index } = deleting
    try {
      await tracker.track(() => store.deleteSearchString(reviewId, item.id, amendmentReason))
      setDeleting(null)
      setAnnouncement(`Search ${index + 1} deleted.`)
      if (item.queryText.trim()) undoToast(`Search ${index + 1} deleted.`, () => tracker.track(() => recreate([item.queryText])))
    } catch { toast.error("Couldn't delete the search.") }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[20px] font-bold text-slate-900">Search strings</h2>
        <p className="mt-0.5 text-[14px] text-slate-800">
          Each search runs on every database you chose. The records it finds go on to screening.
        </p>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>

      {lockedAt && (
        <ProtocolLockPanel
          detail={detail}
          amendmentReason={amendmentReason}
          onStartAmend={r => { setAmendmentReason(r); setAnnouncement('Amending the protocol. Changes will be logged with your reason.') }}
          onFinishAmend={() => { setAmendmentReason(null); setAnnouncement('Amendment finished. Searches are read-only again.') }}
          onLock={async () => {}}
          loadAmendments={loadAmendments}
          refreshKey={historyKey}
        />
      )}

      <CriteriaStrip detail={detail} onEditCriteria={onEditCriteria} />

      {fallback && <Notice tone="warning" role="alert">{FALLBACK_WARNING}</Notice>}

      {strings.length === 0 && !readOnly && (
        <section aria-labelledby="sr-ss-gen" className="rounded-xl border border-purple-accent/30 bg-purple-tint/40 p-4 sm:p-5">
          <h3 id="sr-ss-gen" className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
            <Sparkles size={16} className="text-purple-accent" aria-hidden /> Draft searches from your criteria
          </h3>
          <p className="mt-1 text-[13px] text-slate-800">
            We combine your search criteria and their Include terms into two or three searches. You can edit every term before fetching.
          </p>
          {genError && <div className="mt-3"><Notice tone="error" role="alert">{genError}</Notice></div>}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" className={btn.primary} onClick={() => void generate()} disabled={generating}>
              {generating ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null}
              {generating ? 'Drafting searches…' : 'Draft searches from your criteria'}
            </button>
            <button type="button" className={btn.secondary} onClick={() => void addBlank()} disabled={generating}>Write my own</button>
          </div>
        </section>
      )}

      {strings.length > 0 && (
        <section aria-labelledby="sr-ss-list" className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="sr-ss-list" className="mr-auto text-[15px] font-semibold text-slate-900">
              Searches <span className="font-normal text-slate-700">({strings.length})</span>
            </h3>
            {!readOnly && (
              <>
                <button type="button" className={btn.secondary} onClick={() => void addBlank()}><Plus size={15} aria-hidden /> Add search</button>
                <button type="button" className={btn.secondary} onClick={() => setConfirmRegen(true)} disabled={generating}>
                  <RefreshCw size={14} aria-hidden /> Regenerate
                </button>
              </>
            )}
          </div>
          {sources.length === 0 && (
            <Notice tone="warning">No databases are chosen yet. Choose them in Eligibility Criteria under Sources and selection filters.</Notice>
          )}
          {caps.isSplit && (
            <Notice tone="warning">
              Configured limits total {caps.totalConfigured} records, which exceeds the {MAX_TOTAL_RECORDS}-record review cap. The {MAX_TOTAL_RECORDS}-record budget is split evenly ({caps.evenCap} per search).
            </Notice>
          )}
          <ul className="space-y-2">
            {strings.map((s, i) => (
              <li key={s.id}>
                <SearchStringCard
                  reviewId={reviewId} item={s} index={i} criteria={detail.criteria} sources={sources}
                  readOnly={readOnly} amendmentReason={amendmentReason}
                  defaultExpanded={s.id === expandId || (strings.length === 1 && !s.queryText)}
                  effectiveCap={caps.perString.get(s.id)}
                  isBudgetSplit={caps.isSplit}
                  onDelete={(item, index) => setDeleting({ item, index })}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <HistoryPanel history={history} readOnly={readOnly} onRestore={h => void restore(h)} />

      {confirmRegen && (
        <Modal isOpen onClose={() => { if (!generating) setConfirmRegen(false) }} title="Replace all searches?" size="md">
          <div className="space-y-3 text-[14px] text-slate-900">
            <p>New searches are drafted from your current criteria and replace all {strings.length}.</p>
            {edited.length > 0 && (
              <>
                <p className="font-medium">These include searches you edited yourself:</p>
                <ul className="list-disc space-y-0.5 pl-5">{edited.map(s => <li key={s.id}>Search {strings.indexOf(s) + 1}</li>)}</ul>
              </>
            )}
            <p className="text-[13px] text-slate-700">The current searches are kept under Earlier searches, and you can undo straight afterwards.</p>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={btn.secondary} onClick={() => setConfirmRegen(false)} disabled={generating}>Cancel</button>
            <button type="button" className={btn.primary} onClick={() => void generate()} disabled={generating}>
              {generating ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />} Replace all searches
            </button>
          </div>
          {genError && <div className="mt-3"><Notice tone="error" role="alert">{genError}</Notice></div>}
        </Modal>
      )}

      {deleting && (
        <Modal isOpen onClose={() => setDeleting(null)} title={`Delete Search ${deleting.index + 1}?`} size="md">
          <p className="text-[14px] text-slate-900">It won't be run when you fetch papers. You can undo straight afterwards.</p>
          {deleting.item.queryText && <p className="mt-2 break-words rounded-md bg-slate-50 px-2.5 py-1.5 font-mono text-[12px] text-slate-800">{deleting.item.queryText}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={btn.secondary} onClick={() => setDeleting(null)}>Cancel</button>
            <button type="button" onClick={() => void confirmDelete()}
              className="inline-flex items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-[14px] font-medium text-white outline-none hover:bg-red-800 focus-visible:ring-2 focus-visible:ring-red-700/40">
              Delete Search {deleting.index + 1}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
