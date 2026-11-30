import { X } from 'lucide-react'
import type { LibraryFilters } from '../../lib/libraryView'

/** The filters in force, each removable, with Clear all. Neutral chips: a filter is not a warning. */
export function activeFilterChips(
  f: LibraryFilters,
  names: { origin: (key: string) => string; folder: (id: string) => string; collection: (id: string) => string },
): { key: string; label: string; clear: Partial<LibraryFilters> }[] {
  const out: { key: string; label: string; clear: Partial<LibraryFilters> }[] = []
  if (f.origin) out.push({ key: 'origin', label: `Origin: ${names.origin(f.origin)}`, clear: { origin: null } })
  if (f.read) out.push({ key: 'read', label: f.read === 'unread' ? 'Unread' : 'Read', clear: { read: null } })
  if (f.folder) out.push({ key: 'folder', label: `Folder: ${names.folder(f.folder)}`, clear: { folder: null } })
  if (f.collection) out.push({ key: 'collection', label: `Collection: ${names.collection(f.collection)}`, clear: { collection: null } })
  if (f.withAbstractOnly) out.push({ key: 'abstract', label: 'Has an abstract', clear: { withAbstractOnly: false } })
  if (f.withDoiOnly) out.push({ key: 'doi', label: 'Has a DOI', clear: { withDoiOnly: false } })
  if (f.yearFrom != null || f.yearTo != null) {
    out.push({ key: 'year', label: `Year: ${f.yearFrom ?? '…'}–${f.yearTo ?? '…'}`, clear: { yearFrom: null, yearTo: null } })
  }
  if (f.docType) out.push({ key: 'type', label: `Type: ${f.docType}`, clear: { docType: null } })
  return out
}

export function ActiveFilterChips({ chips, onRemove, onClearAll }: {
  chips: { key: string; label: string; clear: Partial<LibraryFilters> }[]
  onRemove: (clear: Partial<LibraryFilters>) => void
  onClearAll: () => void
}) {
  if (chips.length === 0) return null
  return (
    <div role="group" aria-label="Active filters" className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 px-4 py-2 shrink-0">
      {chips.map(c => (
        <span key={c.key} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-2.5 pr-1 text-[12px] text-slate-700">
          {c.label}
          <button type="button" onClick={() => onRemove(c.clear)} aria-label={`Remove filter ${c.label}`}
            className="flex h-4 w-4 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
            <X size={11} aria-hidden />
          </button>
        </span>
      ))}
      <button type="button" onClick={onClearAll} className="rounded px-1.5 text-[12px] font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">Clear all</button>
    </div>
  )
}
