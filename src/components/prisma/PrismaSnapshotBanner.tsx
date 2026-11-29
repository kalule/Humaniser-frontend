import { AlertTriangle, History } from 'lucide-react'
import { formatCount } from '../../lib/prismaLayout'
import type { PrismaSnapshotStatus } from '../../types/prisma'

const TRIGGER: Record<string, string> = {
  Export: 'exported',
  ManuscriptExport: 'exported with the manuscript',
  MarkedReviewed: 'marked reviewed',
  Manual: 'saved',
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const num = (v: number | null) => (v === null ? 'not reached' : formatCount(v))

/** "Diagram out of date" when the live counts have moved since the last exported snapshot, with the boxes that changed. */
export default function PrismaSnapshotBanner({ status, viewingId, onView }: {
  status:    PrismaSnapshotStatus
  viewingId: string | null
  onView:    (snapshotId: string | null) => void
}) {
  const latest = status.latest
  if (!latest) return null

  return (
    <div className={`rounded-lg border px-3 py-2.5 ${status.outOfDate ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}>
      <div className="flex flex-wrap items-start gap-2">
        {status.outOfDate
          ? <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-800" aria-hidden />
          : <History size={14} className="mt-0.5 shrink-0 text-slate-600" aria-hidden />}
        <div className="min-w-0 flex-1 text-[12px]">
          {status.outOfDate ? (
            <>
              <p className="font-semibold text-amber-900">
                Diagram out of date: counts changed since the snapshot {TRIGGER[latest.trigger] ?? 'saved'} on {when(latest.createdAt)}.
              </p>
              <ul className="mt-1 space-y-0.5 text-amber-900">
                {status.changes.map(c => (
                  <li key={c.boxId}>{c.label}: {num(c.then)} → {num(c.now)}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-slate-700">Matches the snapshot {TRIGGER[latest.trigger] ?? 'saved'} on {when(latest.createdAt)}.</p>
          )}
        </div>
        <label className="flex items-center gap-1.5 text-[11.5px] text-slate-700">
          <span>View</span>
          <select
            value={viewingId ?? ''}
            onChange={e => onView(e.target.value || null)}
            className="rounded-md border border-slate-200 bg-white px-1.5 py-1 text-[11.5px]"
          >
            <option value="">Live counts</option>
            {status.history.map(s => (
              <option key={s.id} value={s.id}>
                {when(s.createdAt)} · {TRIGGER[s.trigger] ?? s.trigger}{s.included !== null ? ` · ${s.included} included` : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  )
}
