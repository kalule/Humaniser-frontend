import { useCallback, useEffect, useState } from 'react'
import { Square, Trash2 } from 'lucide-react'
import { literatureReviewApi } from '../../api/literatureReview'
import { literatureMatrixApi } from '../../api/literatureMatrix'
import { SavedSourcePicker } from '../webLibrary/SavedSourcePicker'
import {
  errorMessage, EVIDENCE_LABELS, importSummary, SOFT_MIN_SOURCES,
  type ImportResult, type PoolSource, type Reason, type Review,
} from '../../lib/literatureReview'
import { sidePanelLine } from '../../lib/literatureReviewSearch'
import type { DiscoveryStatus } from '../../types/research'
import type { MatrixSummary } from '../../lib/literatureMatrix'
import { Loading, Notice, Panel } from './ui'
import { btn } from './styles'
import { cn } from '../../lib/utils'
import { SearchTab } from './SearchTab'
import { useDiscoverySearch } from './useDiscoverySearch'

type Tab = 'library' | 'search' | 'matrix'
// Search comes first and is the default: a new review usually starts empty, and searching is the one route that works
// without having saved papers or built a matrix first.
const TABS: { id: Tab; label: string }[] = [
  { id: 'search', label: 'Search databases' },
  { id: 'library', label: 'Research Library' },
  { id: 'matrix', label: 'From a Literature Matrix' },
]

/**
 * Step 2: everything that enters the review's source pool. Search results are screened in step 3 before they join.
 * The search's state is held here so the footer, the side panel and the stepper (through onSearchStatus) all read one set of counts.
 */
export function SourcesStep({ review, onChanged, onNext, onBack, onEditScope, onSearchStatus }: {
  review: Review; onChanged: () => void; onNext: () => void; onBack?: () => void; onEditScope?: () => void; onSearchStatus?: (s: DiscoveryStatus) => void
}) {
  const [tab, setTab] = useState<Tab>('search')
  const [pool, setPool] = useState<PoolSource[] | null>(null)
  const [poolError, setPoolError] = useState<string | null>(null)
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const search = useDiscoverySearch(review, s => onSearchStatus?.(s))
  const { status, running, toScreen, busy } = search

  const poolCount = pool?.length ?? 0
  const canContinue = poolCount > 0 || toScreen > 0

  const loadPool = useCallback(() => {
    setPoolError(null)
    literatureReviewApi.sources(review.id).then(setPool).catch(e => setPoolError(errorMessage(e, 'The sources could not be loaded.')))
  }, [review.id])
  useEffect(loadPool, [loadPool])

  const afterImport = (r: ImportResult) => { setMessage({ tone: 'success', text: importSummary(r) }); loadPool(); onChanged() }
  const failed = (e: unknown, fallback: string) => setMessage({ tone: 'error', text: errorMessage(e, fallback) })

  // A search result taken out after screening needs a reason: the methods section accounts for every record screening included,
  // and a marker found "191 included, 20 used" with no reasons the biggest gap in the method.
  const [reasons, setReasons] = useState<Reason[]>([])
  useEffect(() => { literatureReviewApi.reasons().then(r => setReasons(r.filter(x => x.code !== 'NEEDS_FULLTEXT' && x.code !== 'DATE'))).catch(() => setReasons([])) }, [])
  const [removing, setRemoving] = useState<string | null>(null)
  const [reason, setReason] = useState('')

  const remove = async (s: PoolSource, why?: string) => {
    try { await literatureReviewApi.removeSource(review.id, s.id, why); setRemoving(null); setReason(''); loadPool(); onChanged() } catch (e) { failed(e, 'The source could not be removed.') }
  }

  // Stopping keeps every paper already found, so leaving mid-search is safe: stop, wait for the run to end, then screen.
  const stopAndContinue = async () => { if (await search.stop()) onNext() }

  // Exactly one primary action per state, always in the footer. Nothing disabled is shown in its place.
  const idle = search.phase === 'idle'
  const finishedEmpty = search.phase === 'finished' && !canContinue
  const primary: { label: string; onClick: () => void; disabled?: boolean } | null =
    running ? (status && status.resultCount > 0 ? { label: 'Stop and continue to screening', onClick: () => void stopAndContinue() } : { label: 'Stop search', onClick: () => void search.stop() })
    : tab === 'search' && idle ? { label: 'Search databases', onClick: () => void search.start(), disabled: search.selected.length === 0 }
    : tab === 'search' && finishedEmpty ? { label: 'Run a new search', onClick: () => void search.start() }
    : canContinue ? { label: 'Continue to screening', onClick: onNext }
    : null
  const note = !running && canContinue && toScreen > 0 && tab === 'search' && search.phase === 'finished'
    ? `${toScreen.toLocaleString()} papers to screen. They are ranked by how closely they match your question; you decide which to keep.`
    : running ? 'Stopping keeps every paper found so far.' : null

  const line = sidePanelLine(status)
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-3">
        <div role="tablist" aria-label="Where the sources come from" className="flex flex-wrap gap-1 border-b border-slate-200">
          {TABS.map(t => (
            <button key={t.id} id={`lr-tab-${t.id}`} role="tab" type="button" aria-selected={tab === t.id} aria-controls={`lr-panel-${t.id}`}
              onClick={() => setTab(t.id)}
              onKeyDown={e => {
                const i = TABS.findIndex(x => x.id === tab)
                if (e.key === 'ArrowRight') setTab(TABS[(i + 1) % TABS.length].id)
                if (e.key === 'ArrowLeft') setTab(TABS[(i + TABS.length - 1) % TABS.length].id)
              }}
              className={cn('-mb-[2px] border-b-[3px] px-3 py-2 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
                tab === t.id ? 'border-purple-accent bg-purple-tint/50 font-semibold text-purple-text' : 'border-transparent font-medium text-slate-800 hover:bg-slate-50 hover:text-slate-900')}>
              {t.label}
            </button>
          ))}
        </div>
        {message ? <Notice tone={message.tone} role="status">{message.text}</Notice> : null}
        <div role="tabpanel" id={`lr-panel-${tab}`} aria-labelledby={`lr-tab-${tab}`}>
          {tab === 'library' ? <LibraryTab reviewId={review.id} onImported={afterImport} onError={failed} /> : null}
          {tab === 'search' ? <SearchTab review={review} search={search} onEditScope={() => onEditScope?.()} /> : null}
          {tab === 'matrix' ? <MatrixTab reviewId={review.id} ownMatrixId={review.literatureMatrixId} onImported={afterImport} onError={failed} /> : null}
        </div>

        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-slate-200 bg-white/95 py-3 backdrop-blur">
          {onBack ? <button type="button" onClick={onBack} className={btn.secondary} disabled={!!busy}>Back</button> : <span />}
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-3">
            {note ? <p className="max-w-md text-[13px] text-slate-700">{note}</p> : null}
            {primary ? (
              <button type="button" onClick={primary.onClick} disabled={!!busy || primary.disabled} className={btn.primary}>
                {running ? <Square size={14} aria-hidden /> : null}{primary.label}
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <Panel title="In this review" id="lr-pool" className="self-start">
        {poolError ? <Notice tone="error">{poolError}</Notice> : !pool ? <Loading /> : (
          <>
            <p className="text-[14px] text-slate-900" aria-live="polite">
              Added to the review: <strong>{pool.length}</strong> {pool.length === 1 ? 'source' : 'sources'}
            </p>
            {line ? <p className="mt-1.5 text-[13px] text-slate-800">{line}</p> : null}
            {pool.length > 0 && pool.length < SOFT_MIN_SOURCES && !running ? (
              <div className="mt-2"><Notice tone="warning">A review usually needs at least {SOFT_MIN_SOURCES} sources to compare. You can continue with fewer, but themes and gaps will be thin.</Notice></div>
            ) : null}
            {pool.length === 0 && !line ? <p className="mt-1.5 text-[13px] text-slate-700">Search the databases, or add papers from your library or a matrix.</p> : null}
            {pool.length > 0 ? (
              <ul className="mt-2 max-h-[50vh] divide-y divide-slate-100 overflow-y-auto">
                {pool.map(s => (
                  <li key={s.id} className="flex flex-wrap items-start gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium text-slate-900 [overflow-wrap:anywhere]">{s.title}</p>
                      <p className="text-[12px] text-slate-700">{s.authors || 'Unknown authors'}{s.year ? ` · ${s.year}` : ''} · {EVIDENCE_LABELS[s.evidenceLevel]} · {s.origin === 'Search' ? 'from search' : 'from your library'}</p>
                    </div>
                    <button type="button" onClick={() => s.origin === 'Search' ? (setRemoving(removing === s.id ? null : s.id), setReason('')) : void remove(s)}
                      aria-expanded={s.origin === 'Search' ? removing === s.id : undefined}
                      className="rounded p-1 text-slate-700 hover:bg-slate-100 hover:text-red-700 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40" aria-label={`Take "${s.title}" out of the review`}><Trash2 size={15} aria-hidden /></button>
                    {removing === s.id ? (
                      <div className="basis-full rounded border border-slate-200 bg-slate-50 p-2">
                        <label className="block text-[12px] font-medium text-slate-800" htmlFor={`lr-why-${s.id}`}>Why take it out? Your methods section reports this.</label>
                        <select id={`lr-why-${s.id}`} value={reason} onChange={e => setReason(e.target.value)} className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-[13px]">
                          <option value="">Choose a reason</option>
                          {reasons.map(r => <option key={r.code} value={r.code}>{r.label}</option>)}
                        </select>
                        <div className="mt-2 flex gap-2">
                          <button type="button" disabled={!reason} onClick={() => void remove(s, reason)} className={btn.secondary}>Take it out</button>
                          <button type="button" onClick={() => setRemoving(null)} className={btn.secondary}>Cancel</button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="mt-3 text-[12.5px] text-slate-700">Tip: papers you saved earlier can go in now from the Research Library tab.</p>
            <details className="mt-1.5 text-[13px]">
              <summary className="cursor-pointer font-medium text-purple-deep outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">How screening works</summary>
              <p className="mt-1 text-slate-800">Next you go through the papers the search found. Keep each one that answers your question and exclude the rest with a reason. Your methods section reports those numbers.</p>
            </details>
          </>
        )}
      </Panel>
    </div>
  )
}

function LibraryTab({ reviewId, onImported, onError }: { reviewId: string; onImported: (r: ImportResult) => void; onError: (e: unknown, f: string) => void }) {
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const add = async () => {
    setBusy(true)
    try { onImported(await literatureReviewApi.addSaved(reviewId, selected)); setSelected([]) } catch (e) { onError(e, 'The sources could not be added.') } finally { setBusy(false) }
  }
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-slate-700">Choose papers you have saved. Ones with details only (no abstract or text) cannot support a claim, so they cannot be chosen.</p>
      <SavedSourcePicker selectedIds={selected} onChange={setSelected} requireText max={100} listClassName="max-h-[50vh]" />
      <button type="button" disabled={busy || selected.length === 0} onClick={() => void add()} className={btn.secondary}>
        {busy ? 'Adding…' : `Add ${selected.length || ''} selected to the review`.replace('  ', ' ')}
      </button>
    </div>
  )
}

function MatrixTab({ reviewId, ownMatrixId, onImported, onError }: { reviewId: string; ownMatrixId: string | null; onImported: (r: ImportResult) => void; onError: (e: unknown, f: string) => void }) {
  const [matrices, setMatrices] = useState<MatrixSummary[] | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  useEffect(() => { literatureMatrixApi.list().then(setMatrices).catch(() => setUnavailable(true)) }, [])
  const add = async (m: MatrixSummary) => {
    setBusy(m.id)
    try { onImported(await literatureReviewApi.addMatrix(reviewId, m.id)) } catch (e) { onError(e, 'The studies could not be added.') } finally { setBusy(null) }
  }
  if (unavailable) return <Notice>Your matrices could not be loaded. The Literature Matrix may be switched off.</Notice>
  if (!matrices) return <Loading />
  // The review's own extraction matrix is already its pool; every other matrix can be imported.
  const own = matrices.filter(m => m.id !== ownMatrixId)
  if (own.length === 0) return <p className="text-[13px] text-slate-700">You have no Literature Matrix yet. Matrices you build appear here, and their studies can be added in one go.</p>
  return (
    <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
      {own.map(m => (
        <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
          <span className="min-w-0 text-[14px] text-slate-900 [overflow-wrap:anywhere]">{m.name} <span className="text-[13px] text-slate-700">· {m.studyCount} {m.studyCount === 1 ? 'study' : 'studies'}</span></span>
          <button type="button" onClick={() => void add(m)} disabled={busy !== null || m.studyCount === 0} className={btn.small}>{busy === m.id ? 'Adding…' : 'Add its studies'}</button>
        </li>
      ))}
    </ul>
  )
}
