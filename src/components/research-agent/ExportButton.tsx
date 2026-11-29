import { useId, useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import type { ExportSummary } from '../../lib/exportSummary'

interface Props {
  summary: ExportSummary
  exporting: boolean
  onExport: () => void
}

/**
 * Secondary button: the footer's Next stays the main action. The label says whether this is the whole document or
 * a draft; for a draft, a popover (and the button's accessible description) says what will be exported.
 */
export function ExportButton({ summary, exporting, onExport }: Props) {
  const noteId = useId()
  const [open, setOpen] = useState(false)
  return (
    <span
      className="relative inline-flex shrink-0"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}
    >
      <button
        type="button"
        onClick={onExport}
        disabled={exporting}
        aria-describedby={summary.note ? noteId : undefined}
        className="flex items-center gap-1.5 text-[12px] font-semibold rounded-md bg-white hover:bg-slate-50 transition-colors disabled:opacity-60"
        style={{ height: 28, padding: '0 12px', border: '0.5px solid var(--border-strong)', color: 'var(--color-purple-text)' }}
      >
        {exporting ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Download size={12} aria-hidden="true" />}
        {summary.label}
      </button>
      {summary.note && (
        <span
          id={noteId}
          role="tooltip"
          hidden={!open}
          className="absolute right-0 top-full mt-1.5 z-30 w-64 rounded-lg bg-slate-800 px-3 py-2 text-[11.5px] leading-snug text-white shadow-lg"
        >
          {summary.note}
        </span>
      )}
    </span>
  )
}
