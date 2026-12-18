import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react'
import { AlertTriangle, ChevronDown, ExternalLink, Loader2, Search } from 'lucide-react'
import { cn, formatDate } from '../../../lib/utils'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import type { FetchStatus, FetchedPaper, SearchRunRow, SystematicReviewDetail } from '../../../types/systematicReview'
import { listSearches, minutesSince, runOutcome, runPlan, searchLabel, summariseRun } from '../../../lib/fetchRun'
import { Notice } from '../../literatureReview/ui'
import { btn, inputClass } from '../../literatureReview/styles'
import { useSaveTracker } from '../saveTracker'

const PAGE_SIZES = [10, 25, 50]
const sourceName = (s: string) => (s === 'Snowball' ? 'Citation chaining' : s)

function RecordRow({ paper, searchName }: { paper: FetchedPaper; searchName: string | null }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const year = paper.publicationDate?.slice(0, 4)
  return (
    <li className="px-4 py-3">
      <p className="text-[14px] font-semibold leading-snug text-slate-900">
        {paper.doi
          ? <a href={`https://doi.org/${paper.doi}`} target="_blank" rel="noreferrer" className="rounded outline-none hover:text-purple-deep hover:underline focus-visible:ring-2 focus-visible:ring-purple-accent/40">
              {paper.title || 'Untitled record'} <ExternalLink size={11} className="inline align-baseline text-slate-600" aria-label="(opens the publisher page)" />
            </a>
          : paper.title || 'Untitled record'}
      </p>
      <p className="mt-0.5 text-[13px] text-slate-800">
        {[paper.authors, year, paper.journal].filter(Boolean).join(' · ')}
      </p>
      <p className="mt-0.5 text-[12px] text-slate-700">
        {sourceName(paper.source)}{searchName ? ` · ${searchName}` : ''}{paper.citations ? ` · ${paper.citations} citations` : ''}{paper.doi ? ` · DOI ${paper.doi}` : ' · No DOI'}
      </p>
      {paper.abstract
        ? (
          <>
            <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}
              className="mt-1 inline-flex items-center gap-1 rounded text-[12px] font-medium text-purple-deep outline-none hover:underline focus-visible:ring-2 focus-visible:ring-purple-accent/40">
              <ChevronDown size={12} aria-hidden className={cn('transition-transform', open && 'rotate-180')} /> {open ? 'Hide abstract' : 'Show abstract'}
            </button>
            {open && <p id={id} className="mt-1 text-[13px] leading-relaxed text-slate-800">{paper.abstract}</p>}
          </>
        )
        : <p className="mt-1 text-[12px] text-slate-600">No abstract retrieved.</p>}
    </li>
  )
}

/** One search's result in words. A failed or refused search is never "Complete", and a real zero reads differently from both (#118.2). */
function RunOutcome({ row: r }: { row: SearchRunRow }) {
  switch (runOutcome(r)) {
    case 'Failed':
      return <span className="text-red-800"><span className="font-medium">Failed.</span> {r.error ?? 'No reason given.'} Fetching again retries it.</span>
    case 'QueryNotAccepted':
      return <span className="text-red-800"><span className="font-medium">Not searched.</span> {r.error ?? 'The database did not accept this search as written.'} Edit the search, or leave this database out.</span>
    case 'Capped':
      return <span className="text-amber-text"><span className="font-medium">Incomplete.</span> {r.totalAvailable != null ? `${r.hitsReturned.toLocaleString()} of ${r.totalAvailable.toLocaleString()} matching records were fetched` : 'Not every matching record could be fetched'}; the database had more. Narrow or split this search, or fetch again.</span>
    case 'NoResults':
      return <span className="text-slate-800"><span className="font-medium">No matching papers.</span> The database searched and found nothing. This is reported as a zero, and the database is not named as a source of records.</span>
    case 'SearchedWithOlderMethod':
      return <span className="text-amber-text"><span className="font-medium">Not searched properly.</span> This search ran before Semantic Scholar could read Boolean searches, so its 0 is not a real result. Fetch again to search it.</span>
    default:
      return <span className="text-slate-800">Complete{r.exhausted && r.pagesFetched ? ` (all ${r.pagesFetched.toLocaleString()} ${r.pagesFetched === 1 ? 'page' : 'pages'} fetched)` : ''}</span>
  }
}

/** PRISMA-S detail for one search: the query as the database received it, filters, the database's own total and its notes. */
function RunDetail({ row: r }: { row: SearchRunRow }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  if (!r.translatedQuery && !r.filters && !(r.messages?.length)) return null
  return (
    <>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}
        className="mt-0.5 inline-flex items-center gap-1 rounded text-[12px] font-medium text-purple-deep outline-none hover:underline focus-visible:ring-2 focus-visible:ring-purple-accent/40">
        <ChevronDown size={12} aria-hidden className={cn('transition-transform', open && 'rotate-180')} /> {open ? 'Hide search details' : 'Search details'}
      </button>
      {open && (
        <dl id={id} className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12px]">
          {r.translatedQuery && <><dt className="text-slate-700">Query sent</dt><dd className="break-words font-mono text-slate-900">{r.translatedQuery}</dd></>}
          {r.filters && <><dt className="text-slate-700">Filters</dt><dd className="text-slate-900">{r.filters}</dd></>}
          {r.totalAvailable != null && <><dt className="text-slate-700">Database total</dt><dd className="text-slate-900">{r.totalAvailable.toLocaleString()}</dd></>}
          {(r.messages ?? []).map((m, i) => <Fragment key={i}><dt className="text-slate-700">Note</dt><dd className="text-slate-900">{m}</dd></Fragment>)}
        </dl>
      )}
    </>
  )
}

function RunReport({ detail, rows }: { detail: SystematicReviewDetail; rows: SearchRunRow[] }) {
  const sum = summariseRun(rows)
  return (
    <section aria-labelledby="sr-fp-report" className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 id="sr-fp-report" className="text-[15px] font-semibold text-slate-900">Last fetch</h3>
      <p className="mt-0.5 text-[13px] text-slate-800">
        {sum.ranAt ? `${formatDate(sum.ranAt)} · ` : ''}{sum.found.toLocaleString()} records found, {sum.added.toLocaleString()} new to this review.
      </p>
      {sum.zeroDatabases.length > 0 && (
        <p className="mt-1 flex items-start gap-1.5 text-[13px] text-amber-text">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />
          {sum.zeroDatabases.join(', ')} returned no records for any search. The report says so and does not list {sum.zeroDatabases.length === 1 ? 'it' : 'them'} among the sources of records.
        </p>
      )}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-left text-[13px]">
          <caption className="sr-only">Records each search returned from each database in the last fetch</caption>
          <thead>
            <tr className="border-b border-slate-200 text-[12px] uppercase tracking-wide text-slate-700">
              <th scope="col" className="py-1.5 pr-3 font-semibold">Search</th>
              <th scope="col" className="py-1.5 pr-3 font-semibold">Database</th>
              <th scope="col" className="py-1.5 pr-3 text-right font-semibold">Found</th>
              <th scope="col" className="py-1.5 pr-3 text-right font-semibold">New</th>
              <th scope="col" className="py-1.5 font-semibold">Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-slate-100 align-top">
                <td className="py-1.5 pr-3 text-slate-900">{searchLabel(detail, r.searchStringId) ?? 'Earlier search'}</td>
                <td className="py-1.5 pr-3 text-slate-900">{r.source}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums text-slate-900">{r.failed ? '—' : r.hitsReturned.toLocaleString()}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums text-slate-900">{r.failed ? '—' : r.recordsAdded.toLocaleString()}</td>
                <td className="py-1.5"><RunOutcome row={r} /><br /><RunDetail row={r} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/**
 * Step 3 of a systematic review. Says exactly what a fetch will run (searches × databases, years), runs it as the step's one
 * primary action, follows it truthfully (running, stalled, failed), reports what each search returned from each database, and
 * lists the records found. Duplicates and filters are the next step, so nothing here claims a screening count.
 */
export function FetchPapersStep({ detail }: { detail: SystematicReviewDetail }) {
  const fetchPapers = useSystematicReviewStore(s => s.fetchPapers)
  const getFetchStatus = useSystematicReviewStore(s => s.getFetchStatus)
  const getPapers = useSystematicReviewStore(s => s.getPapers)
  const loadDetail = useSystematicReviewStore(s => s.loadDetail)
  const tracker = useSaveTracker()
  const reviewId = detail.id
  const plan = runPlan(detail)

  const [status, setStatus] = useState<FetchStatus | null>(null)
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  const [pollFailures, setPollFailures] = useState(0)
  const [announcement, setAnnouncement] = useState('')
  const [, setTick] = useState(0)

  const [papers, setPapers] = useState<FetchedPaper[]>([])
  const [total, setTotal] = useState(0)
  const [loadingPapers, setLoadingPapers] = useState(false)
  const [listError, setListError] = useState(false)
  const [searchFilter, setSearchFilter] = useState('all')
  const [sourceFilter, setSourceFilter] = useState('all')
  const [text, setText] = useState('')
  const [debounced, setDebounced] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const running = !!status?.isFetching && !status.stalled
  const wasRunning = useRef(false)

  useEffect(() => { const t = setTimeout(() => setDebounced(text), 350); return () => clearTimeout(t) }, [text])

  const loadList = useCallback(async () => {
    setLoadingPapers(true)
    setListError(false)
    try {
      const res = await getPapers(reviewId, {
        queryId: searchFilter === 'all' ? undefined : searchFilter,
        source: sourceFilter === 'all' ? undefined : sourceFilter,
        search: debounced || undefined,
        page, pageSize,
      })
      setPapers(res.items)
      setTotal(res.total)
    } catch { setListError(true) } finally { setLoadingPapers(false) }
  }, [getPapers, reviewId, searchFilter, sourceFilter, debounced, page, pageSize])

  useEffect(() => { void loadList() }, [loadList])

  // Status: read once, then follow a run every 2 s (5 s after the first minute) until the server says it has ended.
  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const poll = async () => {
      try {
        const s = await getFetchStatus(reviewId)
        if (cancelled) return
        setStatus(s)
        setPollFailures(0)
        const live = s.isFetching && !s.stalled
        if (live) {
          wasRunning.current = true
          const age = minutesSince(s.fetchStartedAt) ?? 0
          timer = setTimeout(poll, age >= 1 ? 5000 : 2000)
        } else if (wasRunning.current) {
          wasRunning.current = false
          const sum = summariseRun(s.lastRun)
          setAnnouncement(s.lastFetchError ? `Fetch stopped: ${s.lastFetchError}` : `Fetch finished: ${sum.found} records found, ${sum.added} new.`)
          tracker.markSaved()
          void loadDetail(reviewId)
          void loadList()
        }
      } catch {
        if (cancelled) return
        setPollFailures(n => n + 1)
        timer = setTimeout(poll, 5000)
      }
    }
    void poll()
    return () => { cancelled = true; if (timer) clearTimeout(timer) }
    // Re-armed when a run is started (starting flips back to false).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewId, starting])

  // Keeps "started N min ago" current while a run is live.
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setTick(n => n + 1), 30_000)
    return () => clearInterval(t)
  }, [running])

  const start = async () => {
    setStarting(true)
    setStartError(null)
    try {
      await fetchPapers(reviewId)
      wasRunning.current = true
      setAnnouncement('Fetch started.')
    } catch (err) {
      const r = (err as { response?: { status?: number; data?: { message?: string; error?: string } } })?.response
      setStartError(r?.status === 409
        ? 'Papers are already being fetched for this review. This page will update when that run ends.'
        : r?.data?.message ?? r?.data?.error ?? "Couldn't start the fetch. Try again.")
    } finally {
      setStarting(false)
    }
  }

  const hasPapers = (status?.totalFetched ?? detail.paperCount) > 0
  const changed = listSearches(detail, status?.changedSearchIds)
  const notRun = hasPapers ? listSearches(detail, status?.notYetRunSearchIds) : ''
  const databasesWithRecords = Object.entries(status?.sourceCounts ?? {}).filter(([k, n]) => n > 0 && k !== 'Library').map(([k]) => k)
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const startedAgo = minutesSince(status?.fetchStartedAt)

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[20px] font-bold text-slate-900">Fetch papers</h2>
        <p className="mt-0.5 text-[14px] text-slate-800">Run your searches on the chosen databases. Duplicates and filters come in the next step.</p>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>

      <section aria-labelledby="sr-fp-plan" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <h3 id="sr-fp-plan" className="text-[15px] font-semibold text-slate-900">What will run</h3>
        <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-[13px] sm:grid-cols-[auto_1fr]">
          <dt className="text-slate-700">Searches</dt>
          <dd className="text-slate-900">{plan.searches === 0 ? 'None yet. Add a search in the previous step.' : `${plan.searches} ${plan.searches === 1 ? 'search' : 'searches'}, each run on every database`}</dd>
          <dt className="text-slate-700">Databases</dt>
          <dd className="text-slate-900">
            {plan.databases.map(d => d.name).join(', ')}
            {plan.usingAllDatabases && <span className="block text-amber-text">None were chosen, so the {plan.databases.length} default databases are searched. Choose databases in Eligibility Criteria.</span>}
          </dd>
          <dt className="text-slate-700">Years</dt>
          <dd className="text-slate-900">{plan.yearsLabel}</dd>
          <dt className="text-slate-700">Records</dt>
          <dd className="text-slate-900">
            Every matching record, with no limit: each search is translated into each database&apos;s own syntax and fetched page by page to the end.
            {plan.databases.some(d => !d.exhaustive) && (
              <span className="block text-slate-700">{plan.databases.filter(d => !d.exhaustive).map(d => d.name).join(', ')} {plan.databases.filter(d => !d.exhaustive).length === 1 ? 'takes' : 'take'} one request per search; the search log says if a request was full.</span>
            )}
          </dd>
        </dl>
        {hasPapers && !running && (
          <p className="mt-3 text-[13px] text-slate-800">Fetching again runs every search again. Records already in this review are not added twice.</p>
        )}
        {startError && <div className="mt-3"><Notice tone="error" role="alert">{startError}</Notice></div>}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" className={btn.primary} onClick={() => void start()} disabled={starting || running || plan.searches === 0}>
            {(starting || running) && <Loader2 size={15} className="animate-spin" aria-hidden />}
            {running ? 'Fetching…' : hasPapers ? 'Fetch again' : 'Fetch papers'}
          </button>
          {running && (
            <span className="text-[13px] text-slate-800">
              Searching the databases{startedAgo != null ? `, started ${startedAgo === 0 ? 'just now' : `${startedAgo} min ago`}` : ''}. You can leave this page; the fetch carries on.
            </span>
          )}
        </div>
      </section>

      {status?.stalled && (
        <Notice tone="warning" role="alert">
          The last fetch never reported finishing, so it probably stopped. Records it found before that were kept. Use Fetch again to run the searches again.
        </Notice>
      )}
      {!running && status?.lastFetchError && <Notice tone="error" role="alert">{status.lastFetchError} Use Fetch again to retry.</Notice>}
      {pollFailures >= 3 && <Notice tone="warning" role="alert">Can't reach the server to check the fetch. Still trying every few seconds.</Notice>}
      {!running && changed && <Notice tone="warning">{changed} changed after {changed.includes(' and ') ? 'they were' : 'it was'} last fetched. Fetch again to run the new text.</Notice>}
      {!running && notRun && <Notice tone="info">{notRun} {notRun.includes(' and ') ? 'have' : 'has'} not been run yet. Fetch again to include {notRun.includes(' and ') ? 'them' : 'it'}.</Notice>}

      {(status?.lastRun?.length ?? 0) > 0 && <RunReport detail={detail} rows={status!.lastRun!} />}

      <section aria-labelledby="sr-fp-records" className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
          <h3 id="sr-fp-records" className="mr-auto self-center text-[15px] font-semibold text-slate-900">
            Records found <span className="font-normal text-slate-700">({(status?.totalFetched ?? detail.paperCount).toLocaleString()})</span>
          </h3>
          <div className="relative w-full sm:w-64">
            <label htmlFor="sr-fp-text" className="sr-only">Filter by title, author, journal or DOI</label>
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" aria-hidden />
            <input id="sr-fp-text" value={text} onChange={e => { setText(e.target.value); setPage(1) }} placeholder="Filter by title, author, journal or DOI"
              className={cn(inputClass, 'pl-8 text-[13px]')} />
          </div>
          <div>
            <label htmlFor="sr-fp-search" className="mb-0.5 block text-[12px] font-medium text-slate-700">Search</label>
            <select id="sr-fp-search" value={searchFilter} onChange={e => { setSearchFilter(e.target.value); setPage(1) }} className={cn(inputClass, 'w-auto py-1.5 text-[13px]')}>
              <option value="all">All searches</option>
              {detail.searchStrings.map((s, i) => <option key={s.id} value={s.id}>Search {i + 1}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="sr-fp-source" className="mb-0.5 block text-[12px] font-medium text-slate-700">Database</label>
            <select id="sr-fp-source" value={sourceFilter} onChange={e => { setSourceFilter(e.target.value); setPage(1) }} className={cn(inputClass, 'w-auto py-1.5 text-[13px]')}>
              <option value="all">All databases</option>
              {databasesWithRecords.map(s => <option key={s} value={s}>{sourceName(s)}</option>)}
            </select>
          </div>
        </div>

        {loadingPapers ? (
          <div className="flex justify-center py-12" role="status" aria-label="Loading records"><Loader2 size={20} className="animate-spin text-slate-600" /></div>
        ) : listError ? (
          <div className="p-4"><Notice tone="error" role="alert">Couldn't load the records. <button type="button" className={btn.link} onClick={() => void loadList()}>Try again</button></Notice></div>
        ) : papers.length === 0 ? (
          <p className="px-4 py-10 text-center text-[14px] text-slate-800">
            {hasPapers ? 'No records match these filters.' : 'No records yet. Fetch papers to run your searches.'}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {papers.map(p => <RecordRow key={p.id} paper={p} searchName={searchLabel(detail, p.searchStringId)} />)}
          </ul>
        )}

        {total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-[13px] text-slate-800">
            <span>Showing {((page - 1) * pageSize + 1).toLocaleString()}–{Math.min(page * pageSize, total).toLocaleString()} of {total.toLocaleString()}</span>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5">
                Per page
                <select value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1) }} className="rounded-md border border-slate-300 bg-white px-1.5 py-1 text-[13px]">
                  {PAGE_SIZES.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              <button type="button" className={btn.small} onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}>Previous</button>
              <span aria-live="polite">Page {page} of {pages}</span>
              <button type="button" className={btn.small} onClick={() => setPage(p => Math.min(pages, p + 1))} disabled={page >= pages}>Next page</button>
            </div>
          </div>
        )}
      </section>

      {status && status.truncatedSources.length > 0 && !(status.lastRun?.length) && (
        <p className="flex items-start gap-1.5 text-[13px] text-amber-text">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />
          {status.truncatedSources.join(', ')} could not be fetched to the last record for at least one search, so it had more matches than were fetched.
        </p>
      )}
    </div>
  )
}
