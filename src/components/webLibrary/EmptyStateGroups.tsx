import { History, Link2, MessageCircleQuestion, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Pill } from '../ui/Pill'
import { HowResultsAreFound } from './SearchModeControl'
import { EXAMPLES, displayRecent } from '../../lib/findPapersInput'

const GROUP_LABEL = 'text-[11px] font-semibold uppercase tracking-widest text-slate-600'
const ICON = { question: MessageCircleQuestion, doi: Link2 }

type Example = (typeof EXAMPLES)[number]

type Props = {
  recent: string[]
  undoable: boolean
  onExample: (example: Example) => void
  onRecent: (query: string) => void
  onRemoveRecent: (query: string) => void
  onClearRecent: () => void
  onUndoClear: () => void
}

/** Everything under the search bar on a fresh visit. All groups share one centre axis. */
export function EmptyStateGroups({ recent, undoable, onExample, onRecent, onRemoveRecent, onClearRecent, onUndoClear }: Props) {
  return (
    <div className="flex w-full flex-col items-center gap-7 text-center">
      <div className="flex flex-col items-center gap-2">
        <p className="max-w-[40rem] text-[14px] leading-relaxed text-slate-600 [text-wrap:balance]">
          Search millions of scholarly articles and preprints using natural language, keywords, titles or DOIs. Results include abstracts, citation counts and PDF links.
        </p>
        <HowResultsAreFound />
      </div>

      <section aria-labelledby="examples-heading" className="flex flex-col items-center gap-2.5">
        <h3 id="examples-heading" className={GROUP_LABEL}>Try an example</h3>
        <div className="flex flex-wrap justify-center gap-2">
          {EXAMPLES.map(ex => {
            const Icon = ICON[ex.icon]
            return <Pill key={ex.query} label={ex.label} icon={<Icon size={14} className="shrink-0 text-slate-500" aria-hidden />} onClick={() => onExample(ex)} />
          })}
        </div>
      </section>

      {recent.length > 0 && (
        <section aria-labelledby="recent-searches-heading" className="flex w-full max-w-[40rem] flex-col gap-1.5 text-left">
          <div className="flex items-center justify-between px-1">
            <h3 id="recent-searches-heading" className={GROUP_LABEL}>Recent searches</h3>
            <button type="button" onClick={onClearRecent} aria-label="Clear recent searches"
              className="min-h-[24px] rounded px-1 text-[12px] text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
              Clear
            </button>
          </div>
          {/* One line per search, cut with an ellipsis: long research questions used to stretch the page sideways. */}
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {recent.map(q => {
              const label = displayRecent(q)
              return (
                <li key={q} className="group flex min-w-0 items-center">
                  <button type="button" onClick={() => onRecent(q)} title={label}
                    className="flex min-h-[40px] min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 text-left text-[13.5px] text-slate-700 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
                    <History size={14} className="shrink-0 text-slate-400" aria-hidden />
                    <span className="truncate">{label}</span>
                  </button>
                  <button type="button" onClick={() => onRemoveRecent(q)} aria-label={`Remove recent search ${label}`}
                    className="mr-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 opacity-60 hover:bg-slate-100 hover:text-slate-700 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
                    <X size={14} aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {undoable && (
        <p role="status" className="flex items-center gap-3 text-[13px] text-slate-700">
          Recent searches cleared.
          <button type="button" onClick={onUndoClear} className="min-h-[24px] rounded font-medium text-purple-accent underline-offset-2 hover:text-purple-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">Undo</button>
        </p>
      )}

      <p className="text-[12.5px] text-slate-600">Saved papers go to your <Link to="/app/web-library" className="rounded text-purple-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">Research Library</Link>.</p>
    </div>
  )
}
