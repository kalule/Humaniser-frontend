import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import { useWebLibraryStore } from '../../store/webLibraryStore'
import type { ResearchDocument } from '../../types/webLibrary'
import type { CitationDto } from '../../types/citation'
import { researchDocToDraft, type ImportedReference } from '../../lib/citationImport'
import { authorYearLabel, draftKeys, findDuplicate } from '../../lib/citationChecks'
import { cls } from './ui'

interface Props { library: readonly CitationDto[]; onClose: () => void; onAdd: (drafts: ImportedReference[]) => Promise<number> }

/** Copies reference details from Research Library into this library. The two stay separate, and repeats are skipped. */
export function ResearchLibraryPicker({ library, onClose, onAdd }: Props) {
  const { documents, hasLoaded, loadDocuments } = useWebLibraryStore()
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const dialog = useRef<HTMLDivElement>(null)

  useEffect(() => { if (!hasLoaded) void loadDocuments() }, [hasLoaded, loadDocuments])
  useEffect(() => { dialog.current?.querySelector<HTMLElement>('input')?.focus() }, [])

  const docs = useMemo(() => documents.filter(d => d.folderId !== '__trash__' && (!q.trim() || (d.title + ' ' + d.authors.join(' ')).toLowerCase().includes(q.trim().toLowerCase()))), [documents, q])
  const status = (d: ResearchDocument) => (findDuplicate(researchDocToDraft(d), library) ? 'In library' : '')
  const toggle = (id: string) => setPicked(cur => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const add = async () => {
    const seen = new Set<string>()
    const fresh = documents.filter(d => picked.has(d.id)).map(researchDocToDraft).filter(d => {
      if (findDuplicate(d, library)) return false
      const keys = draftKeys(d); if (keys.some(k => seen.has(k))) return false
      keys.forEach(k => seen.add(k)); return true
    })
    setBusy(true)
    const saved = await onAdd(fresh)
    setBusy(false)
    setDone(`Added ${saved}${picked.size - fresh.length ? `, skipped ${picked.size - fresh.length} already in your library` : ''}.`)
    setPicked(new Set())
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onKeyDown={e => { if (e.key === 'Escape') onClose() }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="rlp-h" className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-border-h px-5 py-4">
          <div>
            <h2 id="rlp-h" className="text-[15px] font-semibold text-slate-900">Add from Research Library</h2>
            <p className="mt-1 text-[12px] leading-snug text-slate-600">
              Research Library keeps the papers you save while searching. This copies their reference details here so you can format them. The two libraries stay separate, and papers already here are skipped.
            </p>
          </div>
          <button type="button" className={`${cls.ghost} text-slate-700`} onClick={onClose} aria-label="Close"><X size={15} aria-hidden /></button>
        </div>
        <div className="border-b border-border-h px-5 py-3">
          <input className={cls.input} type="search" placeholder="Search your saved papers" aria-label="Search Research Library" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <ul className="min-h-[8rem] flex-1 divide-y divide-border-h overflow-y-auto">
          {!hasLoaded ? <li className="px-5 py-6 text-center text-[13px] text-slate-600">Loading your saved papers…</li>
            : docs.length === 0 ? <li className="px-5 py-6 text-center text-[13px] text-slate-600">{documents.length ? 'No saved papers match.' : <>No saved papers yet. <Link className={cls.focus + ' underline'} to="/app/web-library">Open Research Library</Link></>}</li>
            : docs.map(d => (
              <li key={d.id}>
                <label className="flex cursor-pointer items-start gap-3 px-5 py-2.5 hover:bg-slate-50">
                  <input type="checkbox" className={`mt-1 h-4 w-4 accent-purple-accent ${cls.focus}`} checked={picked.has(d.id)} onChange={() => toggle(d.id)} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium text-slate-900">{d.title}</span>
                    <span className="block text-[12px] text-slate-600">{authorYearLabel(researchDocToDraft(d))}</span></span>
                  {status(d) && <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">{status(d)}</span>}
                </label>
              </li>))}
        </ul>
        <div className="flex items-center justify-between gap-3 border-t border-border-h px-5 py-3">
          <p role="status" className="text-[12px] text-green-text">{done}</p>
          <button type="button" className={cls.primary} disabled={picked.size === 0 || busy} onClick={() => void add()}>
            {picked.size === 0 ? 'Select papers to add' : `Add ${picked.size} to library`}
          </button>
        </div>
      </div>
    </div>
  )
}
