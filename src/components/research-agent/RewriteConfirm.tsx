import { useEffect, useRef, useState } from 'react'
import { Loader2, RotateCcw } from 'lucide-react'

interface Props {
  /** "1.0: Introduction" */
  sectionLabel: string
  /** The text that will be replaced, as markdown. */
  text: string
  wordCount: number
  /** The section is Approved (or edited since approval): rewriting ends that approval. */
  approved: boolean
  credits: number
  onCancel: () => void
  onConfirm: () => Promise<void> | void
}

const PREVIEW_CHARS = 1500

/**
 * Asks before a rewrite replaces text the student has edited or approved. The new text does not exist yet (the server
 * writes it after this), so the preview is of what will be replaced. Apply is "Rewrite"; Cancel and Escape leave the
 * text untouched. After the rewrite lands the page offers Undo (RewriteUndoToast).
 */
export function RewriteConfirm({ sectionLabel, text, wordCount, approved, credits, onCancel, onConfirm }: Props) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { cancelRef.current?.focus() }, [])
  const plain = text.trim()
  const shown = plain.length > PREVIEW_CHARS ? `${plain.slice(0, PREVIEW_CHARS).trimEnd()}…` : plain

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rewrite-confirm-title"
      onKeyDown={e => { if (e.key === 'Escape') onCancel() }}
    >
      <button type="button" tabIndex={-1} aria-hidden="true" className="absolute inset-0 bg-black/50 cursor-default" onClick={onCancel} />
      <div className="relative w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-slate-200">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-purple-tint mb-3">
          <RotateCcw size={18} className="text-purple-accent" aria-hidden="true" />
        </div>
        <h3 id="rewrite-confirm-title" className="text-[17px] font-bold text-slate-900 mb-1.5">Rewrite {sectionLabel}?</h3>
        <p className="text-[13px] mb-3" style={{ color: 'var(--text-secondary)' }}>
          The text below is replaced with a new draft. A copy is saved to History, and you can undo right after.
          {approved && ' This section is approved; rewriting ends that approval and you will need to approve it again.'}
        </p>
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 mb-4">
          <p className="text-[11px] font-semibold mb-1" style={{ color: 'var(--text-secondary)' }}>
            Text that will be replaced &middot; {wordCount.toLocaleString()} words
          </p>
          <p
            data-testid="rewrite-before"
            tabIndex={0}
            aria-label="Text that will be replaced"
            className="text-[12.5px] leading-relaxed max-h-44 overflow-y-auto whitespace-pre-wrap"
            style={{ color: 'var(--text-primary)', fontFamily: 'Georgia, serif' }}
          >
            {shown || 'No text yet.'}
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 text-[13px] hover:bg-slate-50 transition-colors"
            style={{ color: 'var(--text-secondary)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => { setBusy(true); try { await onConfirm() } finally { setBusy(false) } }}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-purple-accent hover:bg-purple-deep text-white text-[13px] font-semibold transition-colors disabled:opacity-60"
          >
            {busy && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
            Rewrite &middot; {credits} credits
          </button>
        </div>
      </div>
    </div>
  )
}
