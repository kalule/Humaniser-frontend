import { useRef, useState } from 'react'
import { Loader2, Upload } from 'lucide-react'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import type { ScreeningQueueItem } from '../../../types/screeningLedger'
import { btn } from '../../literatureReview/styles'

/**
 * What to do about a record that has no full text yet, shown on the record itself: upload the PDF, assess it on the abstract only
 * (which is then reported as such), or record that the full text could not be obtained (the "Full text unavailable" decision below).
 */
export function RetrievalBlock({ reviewId, item, onChanged }: { reviewId: string; item: ScreeningQueueItem; onChanged: () => void }) {
  const uploadPdf = useSystematicReviewStore(s => s.uploadPdf)
  const applyAbstractFallback = useSystematicReviewStore(s => s.useAbstractFallback)
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<'upload' | 'abstract' | null>(null)
  const [error, setError] = useState<string | null>(null)

  if ((item.fullTextBasis ?? 'None') !== 'None') return null

  const run = async (kind: 'upload' | 'abstract', action: () => Promise<unknown>, failure: string) => {
    setBusy(kind)
    setError(null)
    try { await action(); onChanged() } catch { setError(failure) } finally { setBusy(null) }
  }

  return (
    <div className="mb-3 rounded-lg border border-amber-accent/40 bg-amber-tint/40 p-3">
      <p className="text-[14px] font-semibold text-slate-900">This record has no full text yet</p>
      <p className="mt-0.5 text-[13px] text-slate-800">
        Upload the PDF, or assess the record on its abstract only (it is then reported as assessed on the abstract). If you can't get it, choose
        "Full text unavailable" below: that is reported as a report not retrieved, not as an exclusion.
      </p>
      <input ref={fileRef} type="file" accept="application/pdf" className="sr-only" tabIndex={-1} aria-label={`PDF for ${item.title}`}
        onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void run('upload', () => uploadPdf(reviewId, item.paperId, file), "Couldn't upload that PDF. Check that it is a PDF and try again.")
        }} />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className={btn.secondary} disabled={busy !== null} onClick={() => fileRef.current?.click()}>
          {busy === 'upload' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Upload size={14} aria-hidden />} Upload PDF
        </button>
        <button type="button" className={btn.secondary} disabled={busy !== null}
          onClick={() => void run('abstract', () => applyAbstractFallback(reviewId, item.paperId), "Couldn't switch this record to its abstract. Try again.")}>
          {busy === 'abstract' && <Loader2 size={14} className="animate-spin" aria-hidden />} Assess on the abstract only
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-[13px] text-red-800">{error}</p>}
    </div>
  )
}
