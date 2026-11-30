import { useMemo, useRef, useState } from 'react'
import { useEffect } from 'react'
import { Copy, Loader2, Trash2 } from 'lucide-react'
import type { CitationDto, CitationSource, FormatStyle } from '../../types/citation'
import { formatRecord } from '../../lib/paper/formatPaper'
import { authorYearLabel } from '../../lib/citationChecks'
import { ExportMenu } from './ExportMenu'
import type { HarvardVariant } from '../../lib/csl/variants'
import { referenceStatus, type RefStatus } from '../../lib/citationMissing'
import { cls } from './ui'

const STATUS: Record<RefStatus, { label: string; cls: string }> = {
  verified: { label: 'Verified', cls: 'bg-green-tint text-green-text' },
  incomplete: { label: 'Incomplete', cls: 'bg-amber-tint text-amber-text' },
  review: { label: 'Needs review', cls: 'bg-amber-tint text-amber-text' },
}

type Sort = 'recent' | 'author' | 'year' | 'title'
const SORTS: [Sort, string][] = [['recent', 'Recently added'], ['author', 'Author'], ['year', 'Year (newest)'], ['title', 'Title']]

interface Props {
  citations: CitationDto[]
  isLoading: boolean
  style: FormatStyle
  variant?: HarvardVariant
  selectedId: string | null
  sources: Record<string, CitationSource>
  /** A row to scroll to and briefly highlight (just saved). */
  flashId?: string | null
  onSelect: (id: string) => void
  onDelete: (ids: string[]) => void
  onCopy: (text: string, what: string, html?: string | null) => void
  onError: (msg: string) => void
  announce: (msg: string) => void
}

const lastName = (c: CitationDto) => c.authors[0]?.lastName.toLowerCase() ?? '￿'

export function LibraryPanel(p: Props) {
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [confirming, setConfirming] = useState(false)
  const list = useRef<HTMLUListElement>(null)

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = q ? p.citations.filter(c => c.title.toLowerCase().includes(q) || c.authors.some(a => a.lastName.toLowerCase().includes(q) || a.firstName.toLowerCase().includes(q))
      || String(c.publicationYear ?? '').includes(q) || (c.journalName ?? '').toLowerCase().includes(q)) : p.citations
    const by: Record<Sort, (a: CitationDto, b: CitationDto) => number> = {
      recent: (a, b) => b.createdAt.localeCompare(a.createdAt),
      author: (a, b) => lastName(a).localeCompare(lastName(b)) || a.title.localeCompare(b.title),
      year: (a, b) => (b.publicationYear ?? -1) - (a.publicationYear ?? -1),
      title: (a, b) => a.title.localeCompare(b.title),
    }
    return [...filtered].sort(by[sort])
  }, [p.citations, search, sort])

  useEffect(() => {
    if (!p.flashId) return
    list.current?.querySelector('[data-id="' + p.flashId + '"]')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [p.flashId])

  const hasAny = p.citations.length > 0
  const selected = useMemo(() => p.citations.filter(c => checked.has(c.id)), [p.citations, checked])
  const allShown = rows.length > 0 && rows.every(r => checked.has(r.id))
  const toggle = (id: string) => setChecked(cur => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const buttons = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('button[data-row]') ?? [])
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (at < 0) return
    e.preventDefault()
    buttons[Math.min(buttons.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus()
  }

  const copyOne = (c: CitationDto) => {
    const f = formatRecord(c, p.style, p.variant)
    if (f) p.onCopy(f.text, 'reference', f.html); else p.onError('That reference needs a title before it can be formatted.')
  }
  const copySelected = () => {
    const t = selected.map(c => formatRecord(c, p.style, p.variant)?.text).filter(Boolean).join('\n\n')
    p.onCopy(t, `${selected.length} reference${selected.length === 1 ? '' : 's'}`)
  }
  const doDelete = () => { p.onDelete(selected.map(c => c.id)); setChecked(new Set()); setConfirming(false) }

  return (
    <aside aria-label="Reference library" className="flex min-h-0 flex-col bg-white">
      <div className="space-y-2.5 border-b border-border-h px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className={cls.section}>Your references</h2>
          <ExportMenu records={selected.length ? selected : p.citations} style={p.style} variant={p.variant} scope={selected.length ? 'selected' : 'all'}
            onCopyText={p.onCopy} onError={p.onError} announce={p.announce} />
        </div>
        {hasAny && (
          <>
            <p className="text-[13px] text-slate-700" aria-live="polite">
              <strong className="font-semibold text-slate-900">{p.citations.length} reference{p.citations.length === 1 ? '' : 's'}</strong>
              {search && rows.length !== p.citations.length ? `, ${rows.length} shown` : ''}
            </p>
            <div className="flex gap-2">
              <input className={cls.input} type="search" aria-label="Search your references" placeholder="Search" value={search} onChange={e => setSearch(e.target.value)} />
              <select className={`${cls.input} w-auto`} aria-label="Sort references" value={sort} onChange={e => setSort(e.target.value as Sort)}>
                {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </>
        )}
      </div>

      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border-h bg-purple-tint px-4 py-2" role="toolbar" aria-label="Actions for selected references">
          <span className="text-[12px] font-medium text-purple-deep">{selected.length} selected</span>
          <button type="button" className={cls.secondary} onClick={copySelected}><Copy size={12} aria-hidden /> Copy</button>
          {confirming ? (
            <span className="flex items-center gap-1.5 text-[12px] text-slate-800">Delete {selected.length}?
              <button type="button" className={`${cls.secondary} border-red-accent text-red-text`} onClick={doDelete}>Delete</button>
              <button type="button" className={cls.secondary} onClick={() => setConfirming(false)}>Cancel</button>
            </span>
          ) : <button type="button" className={`${cls.secondary} text-red-text`} onClick={() => setConfirming(true)}><Trash2 size={12} aria-hidden /> Delete</button>}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {p.isLoading ? (
          <div className="flex justify-center py-8"><Loader2 size={18} className="animate-spin text-purple-accent" aria-label="Loading references" /></div>
        ) : p.citations.length === 0 ? (
          <p className="px-4 py-6 text-center text-[13px] text-slate-600">No references yet. Saved references appear here.</p>
        ) : rows.length === 0 ? (
          <p className="px-4 py-6 text-center text-[13px] text-slate-600">No references match your search.</p>
        ) : (
          <>
            <label className="flex items-center gap-2 border-b border-border-h px-4 py-2 text-[12px] text-slate-700">
              <input type="checkbox" checked={allShown} onChange={() => setChecked(allShown ? new Set() : new Set(rows.map(r => r.id)))} className={`h-4 w-4 accent-purple-accent ${cls.focus}`} />
              Select all shown
            </label>
            <ul ref={list} onKeyDown={onKey} className="divide-y divide-border-h">
              {rows.map(c => {
                const src = p.sources[c.id]
                const active = p.selectedId === c.id
                const status = referenceStatus(c, src)
                return (
                  <li key={c.id} data-id={c.id} className={`flex items-start gap-1 px-3 py-2.5 transition-colors duration-700 ${p.flashId === c.id ? 'bg-green-tint ring-1 ring-inset ring-green-accent/40' : active ? 'bg-purple-tint' : 'hover:bg-slate-50'}`}>
                    <label className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center">
                      <input type="checkbox" className={`h-4 w-4 accent-purple-accent ${cls.focus}`} checked={checked.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Select ${authorYearLabel(c)}`} />
                    </label>
                    <button type="button" data-row className={`min-w-0 flex-1 rounded text-left ${cls.focus}`} aria-current={active ? 'true' : undefined} onClick={() => p.onSelect(c.id)}>
                      <span className="block truncate text-[13px] font-medium text-purple-deep">{authorYearLabel(c)}</span>
                      <span className="line-clamp-2 block text-[13px] leading-snug text-slate-900">{c.title}</span>
                      {status && <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS[status].cls}`}>{STATUS[status].label}</span>}
                    </button>
                    <button type="button" className={`${cls.secondary} h-7 shrink-0 px-2`} onClick={() => copyOne(c)} aria-label={`Copy reference: ${authorYearLabel(c)}`} title="Copy this reference"><Copy size={12} aria-hidden /></button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>
    </aside>
  )
}
