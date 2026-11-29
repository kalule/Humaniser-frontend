import { AlertTriangle, Check, Loader2 } from 'lucide-react'
import { SAVE_STATUS_TEXT, type SaveStatusKind } from '../../lib/saveStatus'

/**
 * Save status for the chapter editor. One polite live region that stays in the page, so a screen reader hears
 * "Saving…", "Saved" and "Not saved" as they change. A failed save offers Retry right there.
 */
export function SaveStatus({ status, onRetry }: { status: SaveStatusKind; onRetry?: () => void }) {
  const color = status === 'failed' ? 'var(--color-amber-text)' : status === 'saved' ? 'var(--color-green-text)' : 'var(--text-secondary)'
  return (
    <span
      role="status"
      aria-live="polite"
      data-save-status={status}
      className="inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap"
      style={{ color }}
    >
      {status === 'saving' && <Loader2 size={11} className="animate-spin" aria-hidden="true" />}
      {status === 'saved' && <Check size={11} aria-hidden="true" />}
      {status === 'failed' && <AlertTriangle size={11} aria-hidden="true" />}
      {SAVE_STATUS_TEXT[status]}
      {status === 'failed' && onRetry && (
        <>
          <span aria-hidden="true">-</span>
          <button
            type="button"
            onClick={onRetry}
            className="font-semibold underline underline-offset-2 rounded-sm hover:opacity-80"
          >
            Retry
          </button>
        </>
      )}
    </span>
  )
}
