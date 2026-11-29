import { useState } from 'react'
import { AlertTriangle, CheckCircle2, ChevronDown, Clock, Info, XCircle } from 'lucide-react'
import type { PrismaFlowData, PrismaIssue } from '../../types/prisma'

type CountsState = 'reconciled' | 'provisional' | 'unreconciled'

function countsState(flow: PrismaFlowData): CountsState {
  if (!flow.reconciled) return 'unreconciled'
  return flow.complete ? 'reconciled' : 'provisional'
}

const BADGE: Record<CountsState, { text: string; cls: string; Icon: typeof CheckCircle2 }> = {
  reconciled:   { text: 'All counts reconcile', cls: 'border-emerald-200 bg-emerald-50 text-emerald-800', Icon: CheckCircle2 },
  provisional:  { text: 'Counts reconcile · provisional', cls: 'border-amber-200 bg-amber-50 text-amber-900', Icon: Clock },
  unreconciled: { text: 'Counts do not reconcile', cls: 'border-amber-300 bg-amber-50 text-amber-900', Icon: XCircle },
}

const SEVERITY: Record<PrismaIssue['severity'], { label: string; Icon: typeof Info; cls: string }> = {
  error:      { label: 'Must fix',   Icon: XCircle,       cls: 'text-red-700' },
  incomplete: { label: 'Unfinished', Icon: Clock,         cls: 'text-amber-800' },
  warning:    { label: 'Note',       Icon: AlertTriangle, cls: 'text-slate-700' },
}

/**
 * The "Counts check" badge: green when every PRISMA invariant holds and screening is finished, amber otherwise, with the list of
 * findings. Each finding names its box and links to it. State is carried by icon and text, not colour alone.
 */
export default function PrismaCountsCheck({ flow, onShowBox }: { flow: PrismaFlowData; onShowBox: (boxId: string) => void }) {
  const state = countsState(flow)
  const issues = flow.issues ?? []
  const [open, setOpen] = useState(state === 'unreconciled')
  const { text, cls, Icon } = BADGE[state]
  const counted = issues.filter(i => i.severity !== 'warning').length

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-controls="prisma-counts-check"
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-semibold ${cls}`}
      >
        <Icon size={14} aria-hidden />
        {text}
        {counted > 0 && <span className="font-normal">({counted} {counted === 1 ? 'item' : 'items'})</span>}
        {issues.length > 0 && <ChevronDown size={13} className={`transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />}
      </button>

      {open && issues.length > 0 && (
        <ul id="prisma-counts-check" className="mt-2 space-y-1.5 rounded-lg border border-slate-200 bg-white p-2.5">
          {issues.map((issue, i) => {
            const s = SEVERITY[issue.severity] ?? SEVERITY.warning
            return (
              <li key={`${issue.rule}-${i}`} className="flex items-start gap-2 text-[12px]">
                <s.Icon size={14} className={`mt-0.5 shrink-0 ${s.cls}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-slate-800">
                    <span className={`font-semibold ${s.cls}`}>{s.label}:</span> {issue.message}
                  </p>
                  <p className="text-slate-600">{issue.fix}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onShowBox(issue.boxId)}
                  className="shrink-0 text-[11.5px] font-semibold text-violet-700 underline-offset-2 hover:underline"
                >
                  Show box
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
