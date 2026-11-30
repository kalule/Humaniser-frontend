import { FolderInput, FolderPlus, Download, Eye, EyeOff, Quote, Trash2, X } from 'lucide-react'

const button = 'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] text-slate-700 hover:bg-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40'

/** Sits above the list while papers are selected: how many, then what can be done to all of them. */
export function BulkActionBar({
  count, allSelectedLabel, onCite, onMove, onAddToCollection, onExport, onMarkRead, markReadLabel = 'Mark read', onTrash, onClear, trashLabel = 'Move to Trash',
}: {
  count: number
  /** Said when the selection is the whole filtered list, e.g. "All 34 papers in this filter selected". */
  allSelectedLabel?: string
  onCite?:           () => void
  onMove?:           () => void
  onAddToCollection?: () => void
  onMarkRead?:       () => void
  markReadLabel?:    string
  onExport:          () => void
  onTrash:           () => void
  onClear:           () => void
  /** Override for contexts where the destructive bulk action isn't a plain removal
   *  (e.g. Collection detail's "Remove" — removing membership, not the paper). */
  trashLabel?:       string
}) {
  return (
    <div role="region" aria-label="Selected papers" className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 border-b border-purple-tint bg-purple-tint/40 shrink-0">
      <span className="text-[13px] font-medium text-purple-text" aria-live="polite">
        {allSelectedLabel ?? `${count} selected`}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        {onCite && <button onClick={onCite} className={button}><Quote size={13} aria-hidden /> Cite</button>}
        {onMove && <button onClick={onMove} className={button}><FolderInput size={13} aria-hidden /> Move to folder</button>}
        {onAddToCollection && <button onClick={onAddToCollection} className={button}><FolderPlus size={13} aria-hidden /> Add to collection</button>}
        <button onClick={onExport} className={button}><Download size={13} aria-hidden /> Export</button>
        {onMarkRead && (
          <button onClick={onMarkRead} className={button}>
            {markReadLabel === 'Mark unread' ? <EyeOff size={13} aria-hidden /> : <Eye size={13} aria-hidden />} {markReadLabel}
          </button>
        )}
        <button onClick={onTrash} className={`${button} text-red-700`}><Trash2 size={13} aria-hidden /> {trashLabel}</button>
      </div>
      <div className="flex-1" />
      <button onClick={onClear} aria-label="Clear selection" className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-white hover:text-slate-700 transition-colors">
        <X size={14} />
      </button>
    </div>
  )
}
