import { Search } from 'lucide-react'
import { basisLabel, ratingNote, ratingState, recordBasis } from '../../../lib/appraisalAids'
import { APPRAISAL_TOOLS, levelOf } from '../../../lib/appraisalTools'
import type { AppraisalRecord, RiskOfBiasTool } from '../../../types/systematicReview'
import { btn, inputClass } from '../../literatureReview/styles'

/** A level shown with its word and a symbol, so no colour has to be told apart. */
export function LevelChip({ tool, value }: { tool: RiskOfBiasTool; value: string }) {
  const l = levelOf(tool, value)
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[13px] font-medium ${l.cls}`}>
      {l.symbol && <span aria-hidden className="font-bold">{l.symbol}</span>}{l.label}
    </span>
  )
}

/**
 * One row per study, one column per domain, then the overall judgement with the sentence that explains it. A rating that deserves a look is
 * marked in words (set by you, quote not found); the study's text and the rating controls are one click away.
 */
export function AppraisalTable({ tool, records, domains, total, page, pageSize, loading, loadError, search, onSearch, onPage, onOpen }: {
  tool: RiskOfBiasTool
  records: AppraisalRecord[]
  domains: { key: string; label: string }[]
  total: number
  page: number
  pageSize: number
  loading: boolean
  loadError: boolean
  search: string
  onSearch: (s: string) => void
  onPage: (p: number) => void
  onOpen: (paperId: string) => void
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  return (
    <section aria-labelledby="sr-app-table" className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 id="sr-app-table" className="text-[15px] font-semibold text-slate-900">Ratings</h3>
          <p className="text-[13px] text-slate-700">Open a study to see the text it was read from, check each rating and change it.</p>
        </div>
        <label className="relative block w-full max-w-xs text-[13px] font-medium text-slate-900">
          <span className="sr-only">Find a study</span>
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" aria-hidden />
          <input className={inputClass + ' pl-9'} placeholder="Find a study by title, author or journal" value={search} onChange={e => onSearch(e.target.value)} />
        </label>
      </div>

      {loadError ? (
        <p role="alert" className="mt-3 rounded-lg border border-red-300 bg-red-50 p-3 text-[14px] text-red-900">Couldn't load the studies. Reload the page to try again.</p>
      ) : loading && records.length === 0 ? (
        <p role="status" className="mt-3 text-[14px] text-slate-800">Loading the studies…</p>
      ) : records.length === 0 ? (
        <p className="mt-3 text-[14px] text-slate-800">{search ? 'No study matches that search.' : 'No included studies to show.'}</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <caption className="sr-only">Risk of bias ratings for each included study</caption>
            <thead>
              <tr className="bg-slate-50 text-[13px] font-semibold text-slate-900">
                <th scope="col" className="sticky left-0 z-10 min-w-[220px] bg-slate-50 px-3 py-2">Study</th>
                {domains.map(d => <th key={d.key} scope="col" className="min-w-[120px] border-l border-slate-200 px-3 py-2">{d.label}</th>)}
                <th scope="col" className="min-w-[220px] border-l border-slate-200 px-3 py-2">Overall</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map(r => (
                <tr key={r.paperId}>
                  <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-2 align-top font-normal">
                    <button type="button" className={btn.link + ' text-left text-[14px] no-underline hover:underline'} onClick={() => onOpen(r.paperId)}>{r.title}</button>
                    <p className="text-[13px] text-slate-700">{r.authors.split(',')[0]} · {r.publicationDate}</p>
                    <span className="mt-0.5 inline-block rounded bg-slate-100 px-1.5 text-[12px] font-medium text-slate-900">{basisLabel(recordBasis(r))}</span>
                    {r.suggestedTool && (
                      <span className="ml-1 mt-0.5 inline-block rounded border border-amber-300 bg-amber-50 px-1.5 text-[12px] font-medium text-amber-950">
                        Design fits {APPRAISAL_TOOLS[r.suggestedTool].name}
                      </span>
                    )}
                  </th>
                  {domains.map((d, i) => {
                    const rating = r.ratings.find(x => x.domainIndex === i)
                    const state = ratingState(rating)
                    const note = ratingNote(state, rating)
                    return (
                      <td key={d.key} className="border-l border-slate-100 px-3 py-2 align-top">
                        <button type="button" onClick={() => onOpen(r.paperId)} aria-label={`${d.label} for ${r.title}: ${levelOf(tool, rating?.rating ?? 'Pending').label}`}
                          className="rounded outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
                          <LevelChip tool={tool} value={rating?.rating ?? 'Pending'} />
                        </button>
                        {note && state !== 'pending' && <p className="mt-0.5 text-[12px] font-medium text-slate-900">{state === 'check' ? 'Check' : note}</p>}
                      </td>
                    )
                  })}
                  <td className="border-l border-slate-100 px-3 py-2 align-top">
                    <LevelChip tool={tool} value={r.overall} />
                    <p className="mt-1 text-[13px] text-slate-800">{r.overallReason}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > pageSize && (
        <nav aria-label="Pages of studies" className="mt-3 flex items-center justify-between text-[13px] text-slate-900">
          <span>Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, total)} of {total} studies</span>
          <span className="flex items-center gap-2">
            <button type="button" className={btn.small} disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
            <span>Page {page} of {pages}</span>
            <button type="button" className={btn.small} disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
          </span>
        </nav>
      )}
    </section>
  )
}
