import { Download } from 'lucide-react'
import type { ReasonCount, ScreeningFlow } from '../../lib/literatureReviewFlow'
import { btn } from './styles'

const num = (n: number) => n.toLocaleString('en-US')

/**
 * The PRISMA-style counts, live: identified → duplicates removed → screened → excluded → included, with what is still undecided. Identified and
 * duplicates come from the search; the rest move with every decision. Each figure is a labelled number, so nothing depends on colour or on the arrows.
 */
export function ScreeningFlowSummary({ flow, reasons, onExport }: { flow: ScreeningFlow; reasons: readonly ReasonCount[]; onExport: () => void }) {
  const steps: { label: string; value: number; note?: string }[] = [
    { label: 'Identified', value: flow.identified },
    { label: 'Duplicates removed', value: flow.duplicates },
    { label: 'Screened', value: flow.screened },
    { label: 'Excluded', value: flow.excluded },
    { label: 'Included', value: flow.included },
  ]
  return (
    <section aria-label="Screening summary" className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <ol className="flex flex-wrap items-stretch gap-x-1 gap-y-2">
          {steps.map((s, i) => (
            <li key={s.label} className="flex items-center gap-1">
              {i > 0 ? <span aria-hidden className="px-0.5 text-slate-500">→</span> : null}
              <span className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[12px] text-slate-700">
                <span className="block">{s.label}</span>
                <span className="block text-[16px] font-semibold tabular-nums text-slate-900">{num(s.value)}</span>
              </span>
            </li>
          ))}
        </ol>
        <button type="button" className={btn.small} onClick={onExport}><Download size={13} aria-hidden />Export counts (CSV)</button>
      </div>
      <p className="mt-2 text-[12px] text-slate-700">
        {flow.awaiting > 0
          ? <><span className="font-medium tabular-nums text-slate-900">{num(flow.awaiting)}</span> of the {num(flow.screened)} screened {flow.awaiting === 1 ? 'is' : 'are'} still undecided.</>
          : <>Every screened paper is included or excluded.</>}
      </p>
      {reasons.length > 0 ? (
        <details className="mt-1 text-[12px] text-slate-800">
          <summary className="cursor-pointer font-medium">Excluded by reason</summary>
          <ul className="mt-1 space-y-0.5">
            {reasons.map(r => <li key={r.label} className="flex justify-between gap-4"><span>{r.label}</span><span className="tabular-nums">{num(r.count)}</span></li>)}
          </ul>
        </details>
      ) : null}
      {flow.mismatch ? <p role="note" className="mt-2 text-[12px] text-amber-900">These figures do not add up: {flow.mismatch}</p> : null}
    </section>
  )
}
