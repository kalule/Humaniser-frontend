import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Loader2, Search, X } from 'lucide-react'
import { prismaApi } from '../../api/prisma'
import { formatCount } from '../../lib/prismaLayout'
import type { PrismaBoxData, PrismaBoxRecords } from '../../types/prisma'

/**
 * The records behind one PRISMA box, with search. The list is never truncated, so the student can account for every stored record
 * the figure counts; records removed at fetch were never stored, and the gap between the box and the list is stated, not hidden.
 */
export default function PrismaRecordsDrawer({ reviewId, box, line, onClose }: {
  reviewId: string
  box:      PrismaBoxData
  line:     string | null
  onClose:  () => void
}) {
  const [data, setData] = useState<PrismaBoxRecords | null>(null)
  const [error, setError] = useState(false)
  const [query, setQuery] = useState('')
  const [activeLine, setActiveLine] = useState<string | null>(line)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => { closeRef.current?.focus() }, [])
  useEffect(() => { setActiveLine(line) }, [line])

  useEffect(() => {
    let cancelled = false
    setData(null)
    setError(false)
    prismaApi.boxRecords(reviewId, box.id, activeLine)
      .then(d => { if (!cancelled) setData(d) })
      .catch(() => { if (!cancelled) setError(true) })
    return () => { cancelled = true }
  }, [reviewId, box.id, activeLine])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const shown = useMemo(() => {
    if (!data) return []
    const q = query.trim().toLowerCase()
    if (!q) return data.records
    return data.records.filter(r =>
      [r.title, r.authors, r.origin, r.reason ?? '', r.year].some(v => v.toLowerCase().includes(q)))
  }, [data, query])

  const isExclusion = box.id.endsWith('xcluded') || box.id.endsWith('emoved')
  // Hits a database returned that were dropped at fetch (repeats, no id) are counted in "identified" and "removed" but were never
  // stored, so the list cannot show them. Said plainly instead of letting the list look short.
  const counted = activeLine === null ? box.count ?? 0 : box.breakdown.find(l => l.key === activeLine)?.count ?? 0
  const unlisted = data ? Math.max(0, counted - data.total) : 0

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-labelledby="prisma-drawer-title"
      className="absolute inset-y-0 right-0 z-20 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">Records behind this number</p>
          <h4 id="prisma-drawer-title" className="text-[15px] font-bold text-slate-900">
            {data?.label ?? box.label}
            {data && <span className="ml-1.5 font-semibold text-slate-600">({formatCount(data.total)})</span>}
          </h4>
        </div>
        <button ref={closeRef} onClick={onClose} aria-label="Close records list" className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
          <X size={16} />
        </button>
      </div>

      {box.breakdown.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-4 py-2.5" role="group" aria-label="Filter by line">
          <button
            onClick={() => setActiveLine(null)}
            aria-pressed={activeLine === null}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${activeLine === null ? 'border-violet-300 bg-violet-50 text-violet-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
          >
            All ({formatCount(box.count ?? 0)})
          </button>
          {box.breakdown.map(l => (
            <button
              key={l.key}
              onClick={() => setActiveLine(l.key)}
              aria-pressed={activeLine === l.key}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${activeLine === l.key ? 'border-violet-300 bg-violet-50 text-violet-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            >
              {l.label} ({formatCount(l.count)})
            </button>
          ))}
        </div>
      )}

      <div className="px-4 py-2.5">
        <label className="relative block">
          <span className="sr-only">Search these records</span>
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search title, author, source or reason"
            className="w-full rounded-lg border border-slate-200 py-1.5 pl-8 pr-2 text-[12px] text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
          />
        </label>
        {data && query && (
          <p className="mt-1.5 text-[11px] text-slate-500" aria-live="polite">
            {formatCount(shown.length)} of {formatCount(data.total)} match
          </p>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {unlisted > 0 && !error && (
          <p className="mb-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-700">
            {formatCount(unlisted)} of the {formatCount(counted)} records counted here were removed when the searches were fetched
            (returned more than once, or with no record id). They were never stored, so they cannot be listed.
          </p>
        )}
        {error ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
            <AlertCircle size={14} className="mt-0.5 shrink-0 text-red-600" />
            <p className="text-[12px] text-red-700">Couldn't load these records. Please try again.</p>
          </div>
        ) : !data ? (
          <div className="flex justify-center py-10"><Loader2 size={20} className="animate-spin text-slate-400" aria-label="Loading records" /></div>
        ) : data.total === 0 ? (
          unlisted > 0 ? null : <p className="py-8 text-center text-[12px] text-slate-500">No records (n = 0).</p>
        ) : (
          <ol className="divide-y divide-slate-100">
            {shown.map(r => (
              <li key={r.id} className="py-2.5">
                <p className="text-[12.5px] font-semibold leading-snug text-slate-900">{r.title || 'Untitled record'}</p>
                <p className="mt-0.5 text-[11.5px] text-slate-600">
                  {[r.authors, r.year, r.origin].filter(Boolean).join(' · ')}
                </p>
                {(r.reason || (isExclusion && r.decidedBy)) && (
                  <p className="mt-1 text-[11.5px] text-slate-700">
                    {r.reason && <><span className="font-semibold">Reason:</span> {r.reason}</>}
                    {r.decidedBy && (
                      <span className="text-slate-500">
                        {r.reason ? ' · ' : ''}{r.decidedBy}{r.decidedAt ? `, ${new Date(r.decidedAt).toLocaleDateString()}` : ''}
                      </span>
                    )}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </aside>
  )
}
