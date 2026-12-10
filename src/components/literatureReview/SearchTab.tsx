import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, Loader2, MinusCircle, MoveRight } from 'lucide-react'
import { researchApi } from '../../api/research'
import type { ProviderOutcome, Review } from '../../lib/literatureReview'
import { buildSearchLog, capLine, capNote, DATABASE_NOTES, progressLine, runSummary, searchEstimate, searchLogFileName } from '../../lib/literatureReviewSearch'
import { downloadBlob } from '../../lib/utils'
import type { ScreeningCandidate } from '../../types/research'
import { Loading, Notice, Panel } from './ui'
import { btn } from './styles'
import { cn } from '../../lib/utils'
import type { DiscoverySearch } from './useDiscoverySearch'

const dateRange = (r: Pick<Review, 'yearFrom' | 'yearTo'>) =>
  r.yearFrom || r.yearTo ? `${r.yearFrom ?? 'any year'} to ${r.yearTo ?? 'now'}` : 'Any year'

/** Status as an icon and words together: colour alone never carries it. */
function StatusPill({ p }: { p: ProviderOutcome }) {
  const base = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[12px] font-medium'
  if (p.state === 'Results') return <span className={cn(base, 'border-green-300 bg-green-50 text-green-900')}><CheckCircle2 size={13} aria-hidden /> {p.count.toLocaleString()} found</span>
  if (p.state === 'Searching') return <span className={cn(base, 'border-purple-accent/40 bg-purple-tint/60 text-purple-text')}><Loader2 size={13} className="animate-spin motion-reduce:animate-none" aria-hidden /> Searching</span>
  if (p.state === 'NoSearchResults') return <span className={cn(base, 'border-slate-300 bg-slate-50 text-slate-800')}><MinusCircle size={13} aria-hidden /> No matching papers</span>
  if (p.state === 'ProviderUnavailable') {
    return <span className={cn(base, 'border-red-300 bg-red-50 text-red-900')}><AlertTriangle size={13} aria-hidden /> {p.count > 0 ? `Incomplete: ${p.count.toLocaleString()} found` : 'No response'}</span>
  }
  return <span className={cn(base, 'border-slate-300 bg-slate-50 text-slate-800')}>Not searched</span>
}

export function SearchTab({ review, search, onEditScope }: { review: Review; search: DiscoverySearch; onEditScope: () => void }) {
  const { status, phase, busy, error, announcement } = search
  const headingRef = useRef<HTMLHeadingElement>(null)
  const lastPhase = useRef(phase)
  // Move focus to the new state's heading when the state changes (started, finished), not on first load.
  useEffect(() => {
    if (lastPhase.current !== phase) headingRef.current?.focus()
    lastPhase.current = phase
  }, [phase])

  return (
    <div className="space-y-3">
      <p className="text-[13px] text-slate-700">We search scholarly databases with queries built from your question. What they find is screened in the next step before it joins the review.</p>
      <p role="status" aria-live="polite" className="sr-only">{announcement}</p>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {busy ? <Loading label={busy} /> : null}
      {phase === 'idle' ? <IdleSettings review={review} search={search} onEditScope={onEditScope} headingRef={headingRef} /> : null}
      {phase === 'running' ? <Running search={search} headingRef={headingRef} /> : null}
      {phase === 'finished' && status ? <Finished review={review} search={search} headingRef={headingRef} /> : null}
    </div>
  )
}

// ── Idle: what the search will use, and nothing dead ────────────────────────────────────────────────────

function IdleSettings({ review, search, onEditScope, headingRef }: { review: Review; search: DiscoverySearch; onEditScope: () => void; headingRef: React.RefObject<HTMLHeadingElement> }) {
  const { databases, selected, toggle, busy, config, cap, setCap, queries } = search
  const capNow = cap ?? config?.candidateCap ?? null
  return (
    <Panel>
      <div className="flex items-start justify-between gap-3">
        <h2 ref={headingRef} tabIndex={-1} className="text-[16px] font-semibold text-slate-900 outline-none">Search settings</h2>
        <button type="button" onClick={onEditScope} className={cn(btn.link, 'text-[13px]')}>Edit question and dates<span className="sr-only"> in Scope</span></button>
      </div>
      <dl className="mt-3 space-y-2 text-[14px]">
        <div><dt className="text-[12px] font-medium uppercase tracking-wide text-slate-700">Research question</dt><dd className="text-slate-900 [overflow-wrap:anywhere]">{review.question}</dd></div>
        <div><dt className="text-[12px] font-medium uppercase tracking-wide text-slate-700">Publication years</dt><dd className="text-slate-900">{dateRange(review)}</dd></div>
      </dl>
      <fieldset className="mt-4" disabled={!!busy}>
        <legend className="text-[12px] font-medium uppercase tracking-wide text-slate-700">Databases to search</legend>
        <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {databases.map(d => {
            const on = selected.includes(d.id)
            const last = on && selected.length === 1
            const note = DATABASE_NOTES[d.id] ?? d.description
            return (
              <li key={d.id}>
                <label className={cn('flex items-start gap-3 px-3 py-2.5', last ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-slate-50')}>
                  <input type="checkbox" checked={on} onChange={() => toggle(d.id)} aria-disabled={last} aria-describedby={`db-note-${d.id}`}
                    className="mt-1 h-4 w-4 rounded border-slate-400 text-purple-accent focus-visible:ring-2 focus-visible:ring-purple-accent/40" />
                  <span className="min-w-0">
                    <span className="block text-[14px] font-medium text-slate-900">{d.name}</span>
                    <span id={`db-note-${d.id}`} className="block text-[13px] text-slate-700">{note}{d.hint ? <span className="block text-slate-600">{d.hint}</span> : null}</span>
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
        {selected.length === 1 ? <p className="mt-1.5 text-[13px] text-slate-700">Keep at least one database selected.</p> : null}
      </fieldset>
      <p className="mt-3 text-[13px] text-slate-700">
        Each database returns the most relevant records for each query, not everything it holds. {searchEstimate(config?.typicalSearchSeconds)}; the search keeps running if you leave this page.
      </p>
      {capNow ? (
        <p className="mt-1 text-[13px] text-slate-700">{capLine({ cap: capNow, databases: selected.length, queries: queries.length, minPerCall: config?.perCallMinimum })}</p>
      ) : null}
      {capNow ? (
        <details className="mt-2 text-[13px] text-slate-800">
          <summary className="cursor-pointer text-slate-700">Advanced</summary>
          <label className="mt-2 flex flex-wrap items-center gap-2">
            <span>Most unique records to collect</span>
            <input type="number" min={50} max={5000} step={50} value={capNow} disabled={!!busy}
              onChange={e => { const v = Number(e.target.value); if (Number.isFinite(v) && v > 0) setCap(Math.round(v)) }}
              className="w-24 rounded border border-slate-300 px-2 py-1" aria-describedby="lr-cap-note" />
          </label>
          <p id="lr-cap-note" className="mt-1 text-slate-700">
            {config?.recommendedCandidateCap ? `Suggested for this review's level and length: ${config.recommendedCandidateCap.toLocaleString('en-US')}.` : ''} A larger number finds more but takes longer and gives you more to screen.
          </p>
        </details>
      ) : null}
    </Panel>
  )
}

// ── Running ─────────────────────────────────────────────────────────────────────────────────────────────

function Running({ search, headingRef }: { search: DiscoverySearch; headingRef: React.RefObject<HTMLHeadingElement> }) {
  const { status, providers, progress } = search
  return (
    <>
      <div className="rounded-lg border border-slate-200 p-3 text-[13px] text-slate-800">
        <h2 ref={headingRef} tabIndex={-1} className="flex items-center gap-2 text-[15px] font-semibold text-slate-900 outline-none">
          <Loader2 size={15} className="animate-spin text-purple-accent motion-reduce:animate-none" aria-hidden /> Searching
        </h2>
        <p className="mt-1 text-slate-800">{progressLine(progress)}</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
          <div className="h-full bg-purple-accent transition-[width]" style={{ width: `${Math.max(3, status?.progressPct ?? 0)}%` }} />
        </div>
        <p className="mt-2 text-slate-700">{searchEstimate(search.config?.typicalSearchSeconds)}. It keeps running if you leave this page.</p>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2" aria-label="What each database did">
        {providers.map(p => (
          <li key={p.id} className="rounded-lg border border-slate-200 px-3 py-2 text-[13px]">
            <div className="flex items-center justify-between gap-2"><span className="font-medium text-slate-900">{p.name}</span><StatusPill p={p} /></div>
            {p.state === 'ProviderUnavailable' ? (
              <div className="mt-1.5 space-y-1.5">
                <p className="text-slate-800">Your methods section will report this database as incomplete.</p>
                <button type="button" disabled className={btn.small} aria-label={`Retry ${p.name}, available when the search ends`}>Retry</button>
                <span className="ml-2 text-slate-700">You can retry when the search ends.</span>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <Queries search={search} />
    </>
  )
}

// ── Finished ────────────────────────────────────────────────────────────────────────────────────────────

function Finished({ review, search, headingRef }: { review: Review; search: DiscoverySearch; headingRef: React.RefObject<HTMLHeadingElement> }) {
  const { status, providers, busy } = search
  const [confirming, setConfirming] = useState(false)
  if (!status) return null
  const { found, duplicates, toScreen } = runSummary(status)
  const failed = providers.filter(p => p.state === 'ProviderUnavailable')
  const run = status.run
  const capped = providers.filter(p => (run?.databases?.[p.id]?.callsAtLimit ?? 0) > 0)
  const stopped = status.stopReason === 'Stopped by user'
  const ranAt = status.completedAt ?? run?.startedAt ?? null
  const queries = run?.queryCount || search.queries.length
  const names = (list: ProviderOutcome[]) => list.map(p => p.name).join(', ')

  const download = () => {
    const log = buildSearchLog({ question: review.question, yearFrom: review.yearFrom, yearTo: review.yearTo, status, providers, queries: search.queries })
    downloadBlob(new Blob([log], { type: 'text/markdown;charset=utf-8' }), searchLogFileName(ranAt))
  }

  return (
    <>
      <div className="rounded-lg border border-slate-200 p-3">
        <h2 ref={headingRef} tabIndex={-1} className="text-[15px] font-semibold text-slate-900 outline-none">
          {status.status === 'Error' && toScreen === 0 ? (status.statusMessage || 'The search stopped with an error.') : stopped ? 'Search stopped' : 'Search finished'}
        </h2>
        {status.status === 'Error' && toScreen > 0 ? <p className="mt-1 text-[13px] text-amber-950">{status.statusMessage || 'The search stopped with an error.'} The papers listed may be incomplete.</p> : null}
        <ol className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-slate-900" aria-label="Search results">
          <li><strong className="text-[18px]">{found.toLocaleString()}</strong> records found</li>
          <li aria-hidden><MoveRight size={16} className="text-slate-500" /></li>
          <li><strong className="text-[18px]">{duplicates.toLocaleString()}</strong> duplicates removed</li>
          <li aria-hidden><MoveRight size={16} className="text-slate-500" /></li>
          <li><strong className="text-[18px]">{toScreen.toLocaleString()}</strong> to screen</li>
        </ol>
        <p className="mt-2 text-[13px] text-slate-700">
          {ranAt ? `Ran ${new Date(ranAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : 'Run time not recorded'}
          {queries > 0 ? ` · ${queries} ${queries === 1 ? 'query' : 'queries'}` : ''}
        </p>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[520px] text-left text-[13px]">
          <caption className="sr-only">What each database returned</caption>
          <thead className="bg-slate-50 text-slate-800">
            <tr><th scope="col" className="px-3 py-2 font-medium">Database</th><th scope="col" className="px-3 py-2 font-medium">Status</th><th scope="col" className="px-3 py-2 text-right font-medium">Records found</th><th scope="col" className="px-3 py-2 font-medium">Result cap reached</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-900">
            {providers.map(p => {
              const d = run?.databases?.[p.id]
              const cap = capNote(d)
              return (
                <tr key={p.id}>
                  <th scope="row" className="px-3 py-2 font-medium">{p.name}</th>
                  <td className="px-3 py-2"><StatusPill p={p} />
                    {p.state === 'NoSearchResults' ? <span className="mt-1 block text-slate-700">No matching papers for this topic.</span> : null}
                    {p.state === 'NotSearched' ? <span className="mt-1 block text-slate-700">{p.message}</span> : null}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{p.state === 'ProviderUnavailable' && p.count === 0 ? '—' : p.count.toLocaleString()}</td>
                  <td className="px-3 py-2">{p.state === 'ProviderUnavailable' && !d ? '—' : cap ? cap.short : d ? 'No' : 'Not recorded'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {capped.length > 0 ? (
        <Notice tone="warning">
          The result cap was reached for {names(capped)}, so more papers may exist than were retrieved. An exhaustive search was not performed there.
          Do not describe these counts as a complete search; your methods section states the cap.
        </Notice>
      ) : null}
      {failed.length > 0 ? (
        <Notice tone="warning">{names(failed)} did not respond, so your methods section will report {failed.length === 1 ? 'it' : 'them'} as incomplete.</Notice>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {failed.length > 0 ? <button type="button" onClick={() => void search.retryFailed()} disabled={!!busy} className={btn.secondary}>Retry failed databases</button> : null}
        {toScreen > 0 ? <button type="button" onClick={() => setConfirming(true)} disabled={!!busy || confirming} className={btn.secondary}>Run a new search</button> : null}
        <button type="button" onClick={download} className={btn.secondary}><Download size={15} aria-hidden /> Download search log</button>
      </div>

      {confirming ? (
        <div role="group" aria-label="Confirm a new search" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-950">
          <p className="font-medium">This replaces the {toScreen.toLocaleString()} papers. Continue?</p>
          <p className="mt-0.5">Papers you have already decided on or added to the review are kept.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" autoFocus onClick={() => setConfirming(false)} className={btn.secondary}>Keep these papers</button>
            <button type="button" onClick={() => { setConfirming(false); void search.start() }} className={btn.secondary}>Replace and search again</button>
          </div>
        </div>
      ) : null}

      <TopResults projectId={review.researchProjectId} total={toScreen} />
      <Queries search={search} />
    </>
  )
}

/** The best candidates by relevance, read-only, so a student can sanity-check the search before screening 400 papers. */
function TopResults({ projectId, total }: { projectId: string; total: number }) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<ScreeningCandidate[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!open || items || failed) return
    researchApi.getScreeningCandidates(projectId, { page: 1, pageSize: 10 }).then(r => setItems(r.items)).catch(() => setFailed(true))
  }, [open, items, failed, projectId])
  if (total === 0) return null
  return (
    <details className="rounded-lg border border-slate-200 px-3 py-2 text-[13px]" onToggle={e => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer font-medium text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">Preview top results</summary>
      {failed ? <p className="mt-2 text-slate-800">The preview could not be loaded. You can still continue to screening.</p>
        : !items ? <div className="mt-2"><Loading label="Loading the top results" /></div>
        : items.length === 0 ? <p className="mt-2 text-slate-800">No results to preview.</p> : (
          <>
            <p className="mt-2 text-slate-700">The {items.length} closest matches to your question, for a quick relevance check. You decide what to keep in the next step.</p>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5">
              {items.map(c => (
                <li key={c.id} className="text-slate-900">
                  <span className="font-medium [overflow-wrap:anywhere]">{c.title}</span>
                  <span className="text-slate-700"> · {c.publicationYear || 'year unknown'} · {c.source}</span>
                </li>
              ))}
            </ol>
          </>
        )}
    </details>
  )
}

/** The queries actually sent, collapsed by default. A scoping or systematic review has to report its search strategy. */
function Queries({ search }: { search: DiscoverySearch }) {
  const { queries } = search
  if (queries.length === 0) return null
  return (
    <details className="rounded-lg border border-slate-200 px-3 py-2 text-[13px]">
      <summary className="cursor-pointer font-medium text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">What we searched ({queries.length} {queries.length === 1 ? 'query' : 'queries'})</summary>
      <p className="mt-2 text-slate-700">You can copy these into your methods section.</p>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5">
        {queries.map(q => (
          <li key={q.id} className="text-slate-800">
            <code className="rounded bg-slate-50 px-1 text-[12px] [overflow-wrap:anywhere]">{q.queryText}</code>
            {q.targets.length > 0 ? <span className="text-slate-700"> · {q.targets.join(', ')}</span> : null}
          </li>
        ))}
      </ol>
    </details>
  )
}
