import { Search } from 'lucide-react'
import { basisLabel, cellState, staleSource, textBasis, type CellState } from '../../../lib/extractionAids'
import type { ExtractionRecord, ExtractionVariable } from '../../../types/systematicReview'
import { btn, inputClass } from '../../literatureReview/styles'

const MARK: Partial<Record<CellState, { text: string; cls: string }>> = {
  edited: { text: 'Edited', cls: 'bg-purple-100 text-purple-deep' },
  check: { text: 'Check', cls: 'bg-amber-100 text-amber-950' },
}

/**
 * One row per study, one column per variable: the values come first and the study's text is one click away. A mark on a cell says why it
 * deserves a look (edited by you, quote not found in the text); a value that is plain has been read and its quote found.
 */
export function ExtractionTable({ records, variables, total, page, pageSize, loading, loadError, search, onSearch, onPage, onOpen }: {
  records: ExtractionRecord[]
  variables: ExtractionVariable[]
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
    <section aria-labelledby="sr-ext-table" className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 id="sr-ext-table" className="text-[15px] font-semibold text-slate-900">Extracted values</h3>
          <p className="text-[13px] text-slate-700">Open a study to see the text it was read from, check each value and correct it.</p>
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
          <table className="w-full min-w-[640px] border-collapse text-left">
            <caption className="sr-only">Values extracted from each included study</caption>
            <thead>
              <tr className="bg-slate-50 text-[13px] font-semibold text-slate-900">
                <th scope="col" className="sticky left-0 z-10 min-w-[220px] bg-slate-50 px-3 py-2">Study</th>
                {variables.map(v => <th key={v.id} scope="col" className="min-w-[150px] border-l border-slate-200 px-3 py-2">{v.name}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map(r => {
                const basis = textBasis(r)
                return (
                  <tr key={r.paperId}>
                    <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-2 align-top font-normal">
                      <button type="button" className={btn.link + ' text-left text-[14px] no-underline hover:underline'} onClick={() => onOpen(r.paperId)}>{r.title}</button>
                      <p className="text-[13px] text-slate-700">{r.authors.split(',')[0]} · {r.publicationDate}</p>
                      <span className="mt-0.5 inline-block rounded bg-slate-100 px-1.5 text-[12px] font-medium text-slate-900">{basisLabel(basis)}</span>
                    </th>
                    {variables.map(v => {
                      const val = r.values.find(x => x.variableId === v.id)
                      const state = cellState(val)
                      const mark = MARK[state]
                      return (
                        <td key={v.id} className="border-l border-slate-100 px-3 py-2 align-top">
                          <button type="button" onClick={() => onOpen(r.paperId)} aria-label={`${v.name} for ${r.title}: ${val?.value ?? (state === 'pending' ? 'not read yet' : 'not reported')}`}
                            className="w-full rounded text-left text-[14px] text-slate-900 outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-purple-accent/40">
                            {val?.value
                              ? <span className="line-clamp-3">{val.value}</span>
                              : <span className="italic text-slate-700">{state === 'pending' ? 'Not read yet' : 'Not reported'}</span>}
                          </button>
                          {mark && <span className={`mt-0.5 inline-block rounded px-1.5 text-[12px] font-medium ${mark.cls}`}>{mark.text}</span>}
                          {staleSource(r, val) && <span className="ml-1 mt-0.5 inline-block rounded bg-amber-100 px-1.5 text-[12px] font-medium text-amber-950">Abstract only</span>}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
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
