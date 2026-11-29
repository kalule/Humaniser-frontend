import { Fragment } from 'react'
import { AlertTriangle } from 'lucide-react'
import { NOT_REACHED, formatCount } from '../../lib/prismaLayout'
import type { PrismaBoxData, PrismaFlowData } from '../../types/prisma'

const STEP_LABEL: Record<string, string> = {
  'fetch-papers': 'Fetch Papers',
  dedup: 'Deduplication & filters',
  'screening-ta': 'Title and abstract screening',
  'screening-ft': 'Full text screening',
}

/**
 * The PRISMA numbers as a table: the accessible equivalent of the diagram and the default on narrow screens. Same boxes, same
 * order, same numbers; each row opens the records behind it.
 */
export default function PrismaTableView({ flow, flaggedIds, onOpenBox }: {
  flow:       PrismaFlowData
  flaggedIds: Set<string>
  onOpenBox:  (box: PrismaBoxData, line?: string | null) => void
}) {
  const branches: { key: 'main' | 'other'; title: string }[] = [
    { key: 'main', title: 'Identification via databases and registers' },
    ...(flow.hasOtherMethods ? [{ key: 'other' as const, title: 'Identification via other methods' }] : []),
  ]

  const row = (b: PrismaBoxData) => (
    <Fragment key={b.id}>
      <tr className="border-t border-slate-100 align-top">
        <th scope="row" className="py-2 pr-3 text-left text-[12.5px] font-semibold text-slate-900">
          <button type="button" onClick={() => onOpenBox(b)} className="text-left underline-offset-2 hover:text-violet-800 hover:underline">
            {b.id === 'included' ? 'Studies included in review' : b.label}
          </button>
          {flaggedIds.has(b.id) && (
            <span className="ml-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800">
              <AlertTriangle size={12} aria-hidden /> Check
            </span>
          )}
        </th>
        <td className="py-2 pr-3 text-right text-[12.5px] tabular-nums text-slate-900">
          {b.count === null || b.count === undefined
            ? <span className="italic text-slate-600">{NOT_REACHED}</span>
            : b.id === 'included'
              ? <>{formatCount(b.studies ?? b.count)} studies<br /><span className="text-slate-600">{formatCount(b.count)} reports</span></>
              : formatCount(b.count)}
        </td>
        <td className="py-2 text-[11.5px] text-slate-600">{STEP_LABEL[b.sourceStage] ?? b.sourceStage}</td>
      </tr>
      {b.count !== null && b.breakdown.map(l => (
        <tr key={`${b.id}-${l.key}`} className="align-top">
          <td className="py-1 pl-4 pr-3 text-[12px] text-slate-700">
            <button type="button" onClick={() => onOpenBox(b, l.key)} className="text-left underline-offset-2 hover:text-violet-800 hover:underline">
              {l.label}
            </button>
          </td>
          <td className="py-1 pr-3 text-right text-[12px] tabular-nums text-slate-700">{formatCount(l.count)}</td>
          <td />
        </tr>
      ))}
    </Fragment>
  )

  return (
    <div className="space-y-5">
      {branches.map(br => (
        <table key={br.key} className="w-full border-collapse">
          <caption className="pb-1.5 text-left text-[12px] font-bold uppercase tracking-wide text-slate-600">{br.title}</caption>
          <thead>
            <tr>
              <th scope="col" className="pb-1 text-left text-[11px] font-semibold text-slate-500">Box</th>
              <th scope="col" className="pb-1 pr-3 text-right text-[11px] font-semibold text-slate-500">Count</th>
              <th scope="col" className="pb-1 text-left text-[11px] font-semibold text-slate-500">From step</th>
            </tr>
          </thead>
          <tbody>{flow.boxes.filter(b => b.branch === br.key && b.id !== 'included').map(row)}</tbody>
        </table>
      ))}
      <table className="w-full border-collapse">
        <caption className="pb-1.5 text-left text-[12px] font-bold uppercase tracking-wide text-slate-600">Included</caption>
        <tbody>{flow.boxes.filter(b => b.id === 'included').map(row)}</tbody>
      </table>
    </div>
  )
}

export function PrismaSearchLogTable({ flow }: { flow: PrismaFlowData }) {
  const log = flow.searchLog ?? []
  return (
    <div>
      {flow.searchLogIncomplete && (
        <p className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[12px] text-slate-700">
          These searches ran before per-search logging existed: the counts are the records each database added to the review, and
          failures were not recorded. Re-run Fetch Papers to record a full search log.
        </p>
      )}
      {log.length === 0 ? (
        <p className="text-[12px] text-slate-600">No searches have been logged yet.</p>
      ) : (
        <table className="w-full border-collapse text-[12px]">
          <caption className="sr-only">Search log by source</caption>
          <thead>
            <tr className="text-left text-[11px] text-slate-500">
              <th scope="col" className="pb-1 pr-3">Source</th>
              <th scope="col" className="pb-1 pr-3 text-right">Searches</th>
              <th scope="col" className="pb-1 pr-3 text-right">Hits returned</th>
              <th scope="col" className="pb-1 pr-3 text-right">Records added</th>
              <th scope="col" className="pb-1 pr-3">Status</th>
              <th scope="col" className="pb-1">Last run</th>
            </tr>
          </thead>
          <tbody>
            {log.map(l => (
              <tr key={`${l.method}-${l.source}`} className="border-t border-slate-100 align-top">
                <th scope="row" className="py-1.5 pr-3 text-left font-semibold text-slate-900">{l.source}</th>
                <td className="py-1.5 pr-3 text-right tabular-nums">{formatCount(l.runs)}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{formatCount(l.hitsReturned)}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{formatCount(l.recordsAdded)}</td>
                <td className="py-1.5 pr-3 text-slate-700">
                  {l.failedRuns > 0 && <span className="font-semibold text-red-700">Failed {l.failedRuns} of {l.runs}{l.lastError ? ` (${l.lastError})` : ''}. </span>}
                  {l.capped && <span className="font-semibold text-amber-800">Capped at {formatCount(l.cap ?? 0)} per search. </span>}
                  {l.failedRuns === 0 && !l.capped && 'Complete'}
                </td>
                <td className="py-1.5 text-slate-600">{l.lastRanAt ? new Date(l.lastRanAt).toLocaleDateString() : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
