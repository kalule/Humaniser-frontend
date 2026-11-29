import { useState } from 'react'
import { motion } from 'framer-motion'
import { Loader2 } from 'lucide-react'
import type { SystematicReview } from '../../types/systematicReview'

// ── Rename modal ───────────────────────────────────────────────────────────────

export default function RenameReviewModal({ review, onClose, onSave }: {
  review: SystematicReview
  onClose: () => void
  onSave: (title: string | null) => Promise<void>
}) {
  const [value, setValue] = useState(review.title ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    setSaving(true); setError(null)
    try { await onSave(value.trim() || null) } catch { setError('Could not rename the review. Please try again.'); setSaving(false) }
  }
  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onKeyDown={e => { if (e.key === 'Escape' && !saving) onClose() }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
    >
      <div className="absolute inset-0 bg-black/50" onClick={() => !saving && onClose()} />
      <motion.div role="dialog" aria-modal="true" aria-labelledby="sr-rename-title"
        initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: 0.98 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="relative bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-6 will-change-transform">
        <h3 id="sr-rename-title" className="text-[17px] font-bold text-slate-900 mb-1">Rename review</h3>
        <p className="text-[12px] text-slate-500 mb-4">The name is only a label. Your research question stays as written; leave this blank to show the question again.</p>
        <label htmlFor="sr-rename-input" className="block text-[11px] font-semibold text-slate-600 mb-1.5">Name</label>
        <input id="sr-rename-input" autoFocus value={value} maxLength={300} disabled={saving} onChange={e => setValue(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void save() } }}
          placeholder={review.researchQuestion ?? 'Untitled systematic review'}
          className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] text-slate-800 outline-none focus:border-[var(--color-purple)] focus:ring-2 focus:ring-[var(--color-purple-tint)] placeholder-slate-400" />
        {error && <p className="text-[12px] text-red-600 mt-2">{error}</p>}
        <div className="flex gap-2 justify-end mt-5">
          <button onClick={onClose} disabled={saving} className="px-4 py-2 text-[13px] text-slate-600 hover:text-slate-900 border border-slate-200 rounded-xl disabled:opacity-40">Cancel</button>
          <button onClick={() => void save()} disabled={saving}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-purple-accent hover:bg-purple-deep text-white text-[13px] font-semibold disabled:opacity-60">
            {saving ? <Loader2 size={14} className="animate-spin" /> : null} Save
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}
