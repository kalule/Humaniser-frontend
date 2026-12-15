import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Loader2, RefreshCw } from 'lucide-react'
import { cn, formatDate } from '../../../lib/utils'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { computeStepStaleness } from '../../../lib/reviewStaleness'
import type { FetchedPaper, SystematicReviewDetail } from '../../../types/systematicReview'
import {
  dedupSummary, duplicateReasonLabel, exclusionReasonLabel, filtersChanged, isTitleMatch, removedTotal, type DedupList,
} from '../../../lib/dedupSummary'
import { yearOf } from '../../../lib/systematicReviewEligibility'
import { Modal } from '../../ui/Modal'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'
import { useSaveTracker } from '../saveTracker'

const TABS: { id: DedupList; label: string }[] = [
  { id: 'duplicates', label: 'Duplicates' },
  { id: 'excluded', label: 'Removed by filters' },
  { id: 'ready', label: 'Ready for screening' },
]
const PAGE_SIZE = 20

function yearsLabel(from: string | null, to: string | null) {
  const f = yearOf(from), t = yearOf(to)
  return f == null && t == null ? 'Any year' : f != null && t != null ? `${f} to ${t}` : f != null ? `${f} onward` : `Up to ${t}`
}

function RecordItem({ paper, busy, onKeepSeparate }: {
  paper: FetchedPaper
  busy: boolean
  onKeepSeparate: (paper: FetchedPaper, keep: boolean) => void
}) {
  const year = paper.publicationDate?.slice(0, 4)
  return (
    <li className="px-4 py-3">
      <p className="text-[14px] font-semibold leading-snug text-slate-900">{paper.title || 'Untitled record'}</p>
      <p className="mt-0.5 text-[13px] text-slate-800">{[paper.authors, year, paper.source].filter(Boolean).join(' · ')}</p>
      {paper.isDuplicate && (
        <div className="mt-1.5 rounded-md bg-slate-50 px-2.5 py-1.5 text-[13px] text-slate-800">
          <p><span className="font-medium">{duplicateReasonLabel(paper.duplicateReason)}</span> as the copy that was kept:</p>
          {paper.duplicateOf
            ? <p className="mt-0.5 text-slate-900">{paper.duplicateOf.title} <span className="text-slate-700">({[paper.duplicateOf.source, paper.duplicateOf.publicationDate?.slice(0, 4)].filter(Boolean).join(', ')})</span></p>
            : <p className="mt-0.5 text-slate-700">The kept copy is no longer in this review.</p>}
          {isTitleMatch(paper.duplicateReason) && (
            <button type="button" className={`${btn.small} mt-2`} disabled={busy} onClick={() => onKeepSeparate(paper, true)}>
              {busy && <Loader2 size={13} className="animate-spin" aria-hidden />} Not a duplicate
            </button>
          )}
        </div>
      )}
      {!paper.isDuplicate && paper.exclusionReason && (
        <p className="mt-1 text-[13px] text-amber-text">{exclusionReasonLabel(paper.exclusionReason)}</p>
      )}
      {!paper.isDuplicate && paper.keepSeparate && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-slate-800">
          Kept separate by you: its title closely matches another record.
          <button type="button" className={btn.small} disabled={busy} onClick={() => onKeepSeparate(paper, false)}>Treat as a duplicate again</button>
        </p>
      )}
    </li>
  )
}

/**
 * Step 4 of a systematic review. One action removes repeat copies of the same paper and applies the protocol's filters; the
 * result reads in PRISMA order, every removal can be reviewed record by record, and a near-identical-title match can be
 * overruled. The filters are shown, not edited: they belong to the protocol, which is edited (and amended) in Step 1.
 */
export function DedupStep({ detail, onEditFilters }: { detail: SystematicReviewDetail; onEditFilters: () => void }) {
  const runDedupe = useSystematicReviewStore(s => s.runDedupeAndFilter)
  const setKeepSeparate = useSystematicReviewStore(s => s.setKeepSeparate)
  const getPapers = useSystematicReviewStore(s => s.getPapers)
  const tracker = useSaveTracker()
  const reviewId = detail.id
  const run = detail.latestDedupeRun
  const p = detail.protocol

  const [running, setRunning] = useState(false)
  const [runError, setRunError] = useState<string | null>(null)
  const [confirmRerun, setConfirmRerun] = useState(false)
  const [tab, setTab] = useState<DedupList>('duplicates')
  const [page, setPage] = useState(1)
  const [items, setItems] = useState<FetchedPaper[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [listError, setListError] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')

  const summary = run ? dedupSummary(run) : null
  const newSince = computeStepStaleness(detail).dedupPending
  const changed = run ? filtersChanged(run, p) : false
  const screeningStarted = !!detail.screeningSummary && detail.screeningSummary.total > 0

  const loadList = useCallback(async () => {
    if (!run) return
    setLoading(true)
    setListError(false)
    try {
      const res = await getPapers(reviewId, { filter: tab, page, pageSize: PAGE_SIZE })
      setItems(res.items)
      setTotal(res.total)
    } catch { setListError(true) } finally { setLoading(false) }
  }, [getPapers, reviewId, tab, page, run])

  useEffect(() => { void loadList() }, [loadList, run?.id])

  const doRun = async () => {
    setConfirmRerun(false)
    setRunning(true)
    setRunError(null)
    try {
      await tracker.track(() => runDedupe(reviewId))
      const r = useSystematicReviewStore.getState().details[reviewId]?.latestDedupeRun
      if (r) setAnnouncement(`Done. ${r.readyForScreeningCount} records are ready for screening.`)
    } catch {
      setRunError("Couldn't remove duplicates and apply the filters. Try again.")
    } finally {
      setRunning(false)
    }
  }
  const requestRun = () => (run && screeningStarted ? setConfirmRerun(true) : void doRun())

  const keepSeparate = async (paper: FetchedPaper, keep: boolean) => {
    setBusyId(paper.id)
    try {
      await tracker.track(() => setKeepSeparate(reviewId, paper.id, keep))
      const message = keep ? `"${paper.title}" is kept as a separate record and moves to screening.` : `"${paper.title}" is treated as a duplicate again.`
      setAnnouncement(message)
      if (keep) {
        toast(t => (
          <span className="flex items-center gap-3 text-[14px]">
            Kept as a separate record.
            <button type="button" className="rounded font-semibold text-purple-deep underline outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"
              onClick={() => { toast.dismiss(t.id); void keepSeparate(paper, false) }}>Undo</button>
          </span>
        ), { duration: 10_000 })
      }
    } catch {
      toast.error("Couldn't change that record. Try again.")
    } finally {
      setBusyId(null)
    }
  }

  const tabCount = (id: DedupList) => !summary ? 0
    : id === 'duplicates' ? summary.duplicates.reduce((n, l) => n + l.count, 0)
    : id === 'excluded' ? summary.automation.reduce((n, l) => n + l.count, 0)
    : summary.ready
  const openList = (id: DedupList) => { setTab(id); setPage(1); document.getElementById('sr-dd-lists')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }) }
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[20px] font-bold text-slate-900">Duplicates and filters</h2>
        <p className="mt-0.5 text-[14px] text-slate-800">Removes repeat copies of the same paper and applies your protocol's filters, before screening.</p>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
      {runError && <Notice tone="error" role="alert">{runError}</Notice>}

      {!run ? (
        <section aria-labelledby="sr-dd-start" className="rounded-xl border border-purple-accent/30 bg-purple-tint/40 p-4 sm:p-5">
          <h3 id="sr-dd-start" className="text-[15px] font-semibold text-slate-900">Remove duplicates and apply filters</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-slate-800">
            <li>Records with the same DOI, PubMed ID or OpenAlex ID, or a near-identical title, are treated as one paper. The copy already screened, or the most complete one, is kept.</li>
            <li>Then your filters remove records outside them. Each removal is counted for the PRISMA diagram, and you can review every record.</li>
          </ul>
          <button type="button" className={`${btn.primary} mt-3`} onClick={() => void doRun()} disabled={running || detail.paperCount === 0}>
            {running && <Loader2 size={15} className="animate-spin" aria-hidden />}
            {running ? 'Working…' : 'Remove duplicates and apply filters'}
          </button>
          {detail.paperCount === 0 && <p className="mt-1 text-[13px] text-slate-700">Fetch papers first.</p>}
        </section>
      ) : summary && (
        <section aria-labelledby="sr-dd-result" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="sr-dd-result" className="mr-auto text-[15px] font-semibold text-slate-900">Result</h3>
            <span className="text-[13px] text-slate-700">Ran {formatDate(run.runAt)}</span>
            <button type="button" className={btn.secondary} onClick={requestRun} disabled={running}>
              {running ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />} Run again
            </button>
          </div>
          <dl className="mt-3 space-y-3 text-[14px]">
            <div className="flex justify-between gap-3 border-b border-slate-100 pb-2">
              <dt className="font-medium text-slate-900">Records fetched</dt><dd className="tabular-nums text-slate-900">{summary.fetched.toLocaleString()}</dd>
            </div>
            {([['Duplicates removed', summary.duplicates], ['Removed by your filters (automation)', summary.automation]] as const).map(([title, lines]) => (
              <div key={title} className="border-b border-slate-100 pb-2">
                <dt className="font-medium text-slate-900">{title}</dt>
                <dd>
                  <ul className="mt-1 space-y-0.5 text-[13px]">
                    {lines.length === 0 && <li className="text-slate-700">None</li>}
                    {lines.map(l => (
                      <li key={l.key} className="flex items-center justify-between gap-3">
                        <span className="text-slate-800">{l.label}</span>
                        <span className="flex items-center gap-3">
                          <span className="tabular-nums text-slate-900">−{l.count.toLocaleString()}</span>
                          {l.count > 0 && l.list && (
                            <button type="button" className={btn.link + ' text-[13px]'} onClick={() => openList(l.list!)}>Review<span className="sr-only">: {l.label}</span></button>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            ))}
            <div className="flex items-center justify-between gap-3">
              <dt className="font-semibold text-slate-900">Ready for screening</dt>
              <dd className="flex items-center gap-3">
                <span className="text-[16px] font-bold tabular-nums text-slate-900">{summary.ready.toLocaleString()}</span>
                <button type="button" className={btn.link + ' text-[13px]'} onClick={() => openList('ready')}>Review<span className="sr-only"> records ready for screening</span></button>
              </dd>
            </div>
          </dl>
          <p className="sr-only">{removedTotal(summary)} records removed in total.</p>
        </section>
      )}

      {run && newSince > 0 && (
        <Notice tone="warning">{newSince.toLocaleString()} {newSince === 1 ? 'record was' : 'records were'} fetched after this ran and {newSince === 1 ? 'is' : 'are'} not counted above. Run again to include {newSince === 1 ? 'it' : 'them'}.</Notice>
      )}
      {run && changed && <Notice tone="warning">Your filters changed after this ran. Run again to apply them.</Notice>}
      {summary && summary.abstractFetchFailed > 0 && (
        <Notice tone="info">
          {summary.abstractFetchFailed.toLocaleString()} {summary.abstractFetchFailed === 1 ? 'record was' : 'records were'} removed because the abstract couldn't be downloaded, not because there is none. Fetch again in Fetch papers to retry, then run this step again.
        </Notice>
      )}

      <section aria-labelledby="sr-dd-filters" className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id="sr-dd-filters" className="mr-auto text-[15px] font-semibold text-slate-900">Filters applied</h3>
          <button type="button" className={btn.link + ' text-[13px]'} onClick={onEditFilters}>Change in Eligibility Criteria</button>
        </div>
        <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-[13px] sm:grid-cols-[auto_1fr]">
          <dt className="text-slate-700">Publication years</dt><dd className="text-slate-900">{yearsLabel(p.dateRangeStart, p.dateRangeEnd)}</dd>
          <dt className="text-slate-700">Language</dt><dd className="text-slate-900">{p.language === 'en' ? 'English only (keep unknown)' : p.language ? p.language : 'All languages'}</dd>
          <dt className="text-slate-700">Abstract required</dt><dd className="text-slate-900">{p.abstractRequired ? 'Yes: records without one are removed' : 'No: records without one are kept'}</dd>
          <dt className="text-slate-700">Minimum citations</dt><dd className="text-slate-900">{p.minCitations > 0 ? p.minCitations : 'None'}</dd>
        </dl>
      </section>

      {run && (
        <section id="sr-dd-lists" aria-labelledby="sr-dd-lists-title" className="scroll-mt-4 rounded-xl border border-slate-200 bg-white">
          <h3 id="sr-dd-lists-title" className="sr-only">Review records</h3>
          <div role="tablist" aria-label="Review records" className="flex flex-wrap gap-1 border-b border-slate-200 px-3 pt-2">
            {TABS.map(t => (
              <button key={t.id} type="button" role="tab" id={`sr-dd-tab-${t.id}`} aria-selected={tab === t.id} aria-controls="sr-dd-panel"
                onClick={() => { setTab(t.id); setPage(1) }}
                className={cn('rounded-t-md border-b-2 px-3 py-2 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
                  tab === t.id ? 'border-purple-accent text-purple-text' : 'border-transparent text-slate-700 hover:text-slate-900')}>
                {t.label} ({tabCount(t.id).toLocaleString()})
              </button>
            ))}
          </div>
          <div id="sr-dd-panel" role="tabpanel" aria-labelledby={`sr-dd-tab-${tab}`}>
            {loading ? (
              <div className="flex justify-center py-10" role="status" aria-label="Loading records"><Loader2 size={20} className="animate-spin text-slate-600" /></div>
            ) : listError ? (
              <div className="p-4"><Notice tone="error" role="alert">Couldn't load these records. <button type="button" className={btn.link} onClick={() => void loadList()}>Try again</button></Notice></div>
            ) : items.length === 0 ? (
              <p className="px-4 py-8 text-center text-[14px] text-slate-800">No records here.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {items.map(i => <RecordItem key={i.id} paper={i} busy={busyId === i.id} onKeepSeparate={(paper, keep) => void keepSeparate(paper, keep)} />)}
              </ul>
            )}
            {total > PAGE_SIZE && (
              <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-4 py-2 text-[13px] text-slate-800">
                <button type="button" className={btn.small} onClick={() => setPage(x => Math.max(1, x - 1))} disabled={page <= 1}>Previous</button>
                <span aria-live="polite">Page {page} of {pages}</span>
                <button type="button" className={btn.small} onClick={() => setPage(x => Math.min(pages, x + 1))} disabled={page >= pages}>Next page</button>
              </div>
            )}
          </div>
        </section>
      )}

      {confirmRerun && (
        <Modal isOpen onClose={() => setConfirmRerun(false)} title="Run again after screening has started?" size="md">
          <p className="text-[14px] text-slate-900">
            Screening decisions already made are kept. Records can move into screening (new or no longer filtered) or out of it (now filtered). The PRISMA counts update to match.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={btn.secondary} onClick={() => setConfirmRerun(false)}>Cancel</button>
            <button type="button" className={btn.primary} onClick={() => void doRun()}>Run again</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
