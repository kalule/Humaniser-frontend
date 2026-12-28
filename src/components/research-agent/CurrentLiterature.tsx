import { useId, useState } from 'react'
import { BookOpen, X } from 'lucide-react'
import type { LiteratureCounts } from '../../lib/literatureSummary'

interface Props {
  counts: LiteratureCounts
  documentTitles: string[]
  webEntries: string[]
  savedTitles: string[]
  onRemoveWeb?: (entry: string) => void
  /** The app searches for papers itself, so the student can continue without adding any. */
  searchesWeb?: boolean
}

const plural = (n: number) => `${n} source${n === 1 ? '' : 's'}`

function Group({ title, items, onRemove }: { title: string; items: string[]; onRemove?: (item: string) => void }) {
  if (items.length === 0) return null
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>{title} ({items.length})</p>
      <ul className="space-y-1">
        {items.map(item => (
          <li key={item} className="flex items-start justify-between gap-2 text-[12px] text-slate-800">
            <span className="break-words min-w-0">{item}</span>
            {onRemove && (
              <button
                type="button" onClick={() => onRemove(item)} aria-label={`Remove ${item}`}
                className="shrink-0 rounded p-0.5 text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** What this project already holds, so a "Pre-filled · review" step can actually be reviewed. */
export function CurrentLiterature({ counts, documentTitles, webEntries, savedTitles, onRemoveWeb, searchesWeb = false }: Props) {
  const [open, setOpen] = useState(false)
  const listId = useId()

  if (counts.total === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 p-4 flex items-center gap-3">
        <BookOpen size={16} className="shrink-0 text-slate-600" aria-hidden="true" />
        <div>
          <p className="text-[13px] font-semibold text-slate-800">{searchesWeb ? 'Papers will be found for you' : 'No sources yet'}</p>
          <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
            {searchesWeb
              ? 'You can continue now. The app searches for papers on your topic. Adding your own is optional.'
              : 'Add documents, paste references, or choose saved sources below.'}
          </p>
        </div>
      </div>
    )
  }

  const split = [
    counts.documents > 0 && `${counts.documents} document${counts.documents === 1 ? '' : 's'}`,
    counts.web > 0 && `${counts.web} web`,
    counts.saved > 0 && `${counts.saved} chosen paper${counts.saved === 1 ? '' : 's'}`,
  ].filter(Boolean).join(' · ')

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold text-slate-800">{plural(counts.total)} in this proposal</p>
          <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>{split}</p>
        </div>
        <button
          type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} aria-controls={listId}
          className="shrink-0 text-[12px] font-medium rounded px-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent"
          style={{ color: 'var(--color-purple-text)' }}
        >
          {open ? 'Hide list' : 'View list'}
        </button>
      </div>
      {open && (
        <div id={listId} className="mt-3 space-y-3 max-h-64 overflow-y-auto pr-1">
          <Group title="Documents" items={documentTitles} />
          <Group title="Web" items={webEntries} onRemove={onRemoveWeb} />
          <Group title="Chosen papers" items={savedTitles} />
        </div>
      )}
    </div>
  )
}
