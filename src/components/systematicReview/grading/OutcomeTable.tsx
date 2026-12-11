import { gradeStyle, NO_EVIDENCE_NOTE, staleNote } from '../../../lib/gradingAids'
import type { GradingRecord } from '../../../types/systematicReview'
import { btn } from '../../literatureReview/styles'

/** A rating or a certainty shown with its word and a symbol, so no colour has to be told apart. */
export function GradeChip({ value }: { value: string }) {
  const s = gradeStyle(value)
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[13px] font-medium ${s.cls}`}>
      {s.symbol && <span aria-hidden className="font-bold">{s.symbol}</span>}{s.label}
    </span>
  )
}

/**
 * One row per outcome: how many studies reported it, each domain as a word and a symbol (and each upgrade factor for non-randomised
 * evidence), the certainty and the sentence that explains it. An outcome that cannot be graded or whose inputs changed says so in its row.
 */
export function OutcomeTable({ records, observational, onOpen, onGoToExtraction }: {
  records: GradingRecord[]
  observational: boolean
  onOpen: (outcomeId: string) => void
  onGoToExtraction: () => void
}) {
  const first = records.find(r => r.ratings.length > 0)
  const domains = first?.ratings ?? []
  const upgrades = observational ? (records.find(r => r.upgradeRatings.length > 0)?.upgradeRatings ?? []) : []
  return (
    <section aria-labelledby="sr-gr-table" className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 id="sr-gr-table" className="text-[15px] font-semibold text-slate-900">Certainty by outcome</h3>
      <p className="text-[13px] text-slate-700">Open an outcome to see why each rating was made, change it, or grade the outcome again.</p>

      {records.length === 0 ? (
        <p className="mt-3 text-[14px] text-slate-800">No outcome chosen yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <caption className="sr-only">GRADE ratings and certainty for each outcome</caption>
            <thead>
              <tr className="bg-slate-50 text-[13px] font-semibold text-slate-900">
                <th scope="col" className="sticky left-0 z-10 min-w-[200px] bg-slate-50 px-3 py-2">Outcome</th>
                <th scope="col" className="border-l border-slate-200 px-3 py-2">Studies</th>
                {domains.map(d => <th key={d.key} scope="col" className="min-w-[110px] border-l border-slate-200 px-3 py-2">{d.label}</th>)}
                {upgrades.map(u => <th key={u.key} scope="col" className="min-w-[110px] border-l border-slate-200 px-3 py-2">{u.label}</th>)}
                <th scope="col" className="min-w-[240px] border-l border-slate-200 px-3 py-2">Certainty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map(r => (
                <tr key={r.outcomeVariableId}>
                  <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-2 align-top font-normal">
                    <button type="button" className={btn.link + ' text-left text-[14px] no-underline hover:underline'} onClick={() => onOpen(r.outcomeVariableId)}>{r.outcomeName}</button>
                    {r.inProtocol === false && <p className="mt-1 text-[13px] font-medium text-amber-950">Not in the protocol</p>}
                  </th>
                  <td className="border-l border-slate-100 px-3 py-2 align-top text-[14px] text-slate-900">{r.studyCount}</td>
                  {r.noEvidence ? (
                    <td colSpan={domains.length + upgrades.length + 1} className="border-l border-slate-100 px-3 py-2 align-top text-[14px] text-slate-900">
                      {NO_EVIDENCE_NOTE}{' '}
                      <button type="button" className={btn.link} onClick={onGoToExtraction}>Go to data extraction</button>
                    </td>
                  ) : (
                    <>
                      {domains.map((_, i) => {
                        const rating = r.ratings.find(x => x.index === i)
                        return (
                          <td key={i} className="border-l border-slate-100 px-3 py-2 align-top">
                            <button type="button" onClick={() => onOpen(r.outcomeVariableId)} aria-label={`${rating?.label} for ${r.outcomeName}: ${gradeStyle(rating?.rating ?? 'Pending').label}`}
                              className="rounded outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"><GradeChip value={rating?.rating ?? 'Pending'} /></button>
                            {rating?.isManualOverride && <p className="mt-0.5 text-[12px] font-medium text-slate-900">Set by you</p>}
                          </td>
                        )
                      })}
                      {upgrades.map((_, i) => {
                        const rating = r.upgradeRatings.find(x => x.index === i)
                        return (
                          <td key={`u${i}`} className="border-l border-slate-100 px-3 py-2 align-top">
                            <button type="button" onClick={() => onOpen(r.outcomeVariableId)} aria-label={`${rating?.label} for ${r.outcomeName}: ${gradeStyle(rating?.rating ?? 'Pending').label}`}
                              className="rounded outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"><GradeChip value={rating?.rating ?? 'Pending'} /></button>
                          </td>
                        )
                      })}
                      <td className="border-l border-slate-100 px-3 py-2 align-top">
                        <GradeChip value={r.overall} />
                        <p className="mt-1 text-[13px] text-slate-800">{r.certaintyReason}</p>
                        {r.stale && <p className="mt-1 text-[13px] font-medium text-amber-950">{staleNote(r)}</p>}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
