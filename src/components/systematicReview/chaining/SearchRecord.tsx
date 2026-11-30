import { useEffect, useState } from 'react'
import { Copy } from 'lucide-react'
import toast from 'react-hot-toast'
import { systematicReviewApi } from '../../../api/systematicReview'
import { formatDate } from '../../../lib/utils'
import { methodsSentence } from '../../../lib/chainingAids'
import type { SnowballRun } from '../../../types/systematicReview'
import { btn } from '../../literatureReview/styles'

/**
 * The search log for citation searching, and a sentence to paste into the methods section (PRISMA 2020 asks for the date, the tool and
 * how the studies were chosen). Collapsed: most students only need it once, at the write-up.
 */
export function SearchRecord({ reviewId, studiesSearched, refreshKey }: { reviewId: string; studiesSearched: number; refreshKey: number }) {
  const [runs, setRuns] = useState<SnowballRun[] | null>(null)
  useEffect(() => {
    let live = true
    systematicReviewApi.getSnowballRuns(reviewId).then(r => { if (live) setRuns(r) }).catch(() => { if (live) setRuns([]) })
    return () => { live = false }
  }, [reviewId, refreshKey])

  if (!runs || runs.length === 0) return null
  const sentence = methodsSentence(runs, studiesSearched)

  const copy = async () => {
    if (!sentence) return
    try { await navigator.clipboard.writeText(sentence); toast.success('Copied.') }
    catch { toast.error("Couldn't copy. Select the text and copy it.") }
  }

  return (
    <details className="rounded-xl border border-slate-200 bg-white p-4">
      <summary className="cursor-pointer rounded text-[15px] font-semibold text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
        Search record for your methods section
      </summary>
      {sentence && (
        <div className="mt-3">
          <p className="text-[14px] leading-relaxed text-slate-900">{sentence}</p>
          <button type="button" className={btn.small + ' mt-2'} onClick={() => void copy()}><Copy size={13} aria-hidden /> Copy this sentence</button>
        </div>
      )}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-left text-[13px]">
          <caption className="sr-only">Each citation searching run, newest first</caption>
          <thead>
            <tr className="border-b border-slate-200 text-slate-700">
              <th scope="col" className="py-1 pr-3 font-semibold">Date</th>
              <th scope="col" className="py-1 pr-3 font-semibold">Search</th>
              <th scope="col" className="py-1 pr-3 text-right font-semibold">Found</th>
              <th scope="col" className="py-1 pr-3 text-right font-semibold">Added</th>
              <th scope="col" className="py-1 font-semibold">Notes</th>
            </tr>
          </thead>
          <tbody>
            {runs.map(r => (
              <tr key={r.ranAt} className="border-b border-slate-100 align-top text-slate-900">
                <td className="py-1 pr-3 whitespace-nowrap">{formatDate(r.ranAt)}</td>
                <td className="py-1 pr-3">{r.query}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{r.hitsReturned}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{r.recordsAdded}</td>
                <td className="py-1">{[r.failed && 'Failed', r.error, r.wasCapped && r.cap ? `Lists capped at ${r.cap}` : null].filter(Boolean).join('. ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
