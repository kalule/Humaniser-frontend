import { useState } from 'react'
import { Loader2, Undo2 } from 'lucide-react'

interface Props {
  sectionLabel: string
  /** Puts back the text from before the rewrite. */
  onUndo: () => Promise<void> | void
  onOpenHistory?: () => void
  onDismiss: () => void
}

/** Shown after a rewrite lands over text the student had edited or approved. Undo restores that text. */
export function RewriteUndoToast({ sectionLabel, onUndo, onOpenHistory, onDismiss }: Props) {
  const [busy, setBusy] = useState(false)
  return (
    <div role="status" className="flex max-w-[420px] flex-col gap-2 text-[13px]">
      <span>Rewrote {sectionLabel}. Your previous text is saved in History.</span>
      <div className="flex gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={async () => { setBusy(true); try { await onUndo() } finally { setBusy(false); onDismiss() } }}
          className="inline-flex items-center gap-1 font-semibold text-purple-accent hover:text-purple-deep disabled:opacity-60"
        >
          {busy ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Undo2 size={12} aria-hidden="true" />}
          Undo
        </button>
        {onOpenHistory && (
          <button type="button" onClick={() => { onDismiss(); onOpenHistory() }} className="font-semibold text-slate-700 hover:text-slate-900">
            Open History
          </button>
        )}
        <button type="button" onClick={onDismiss} className="text-slate-600 hover:text-slate-800">Dismiss</button>
      </div>
    </div>
  )
}
