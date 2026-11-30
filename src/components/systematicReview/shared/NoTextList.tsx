import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, RefreshCw, Upload } from 'lucide-react'
import toast from 'react-hot-toast'
import { systematicReviewApi } from '../../../api/systematicReview'
import type { ExtractionRecord } from '../../../types/systematicReview'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * Studies the model cannot read yet. Either no source has been chosen (upload the PDF, or read the abstract only), or the choice
 * resolves to nothing: no abstract and no PDF. The same controls Full text screening offers, in one list, so none of them blocks the step.
 */
export function NoTextList({ reviewId, summary, refreshKey, onChanged }: {
  reviewId: string
  /** Counts from the step's own summary; extraction and risk of bias read the same included studies. */
  summary: { needsPdf: number; noUsableText: number }
  refreshKey: number
  onChanged: () => void
}) {
  const [rows, setRows] = useState<ExtractionRecord[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const pendingPaper = useRef<string | null>(null)

  const load = useCallback(() => {
    if (summary.needsPdf === 0) { setRows([]); return }
    systematicReviewApi.getExtractionRecords(reviewId, { filter: 'needsPdf', pageSize: 100 }).then(p => setRows(p.items)).catch(() => setRows([]))
  }, [reviewId, summary.needsPdf])
  useEffect(() => { load() }, [load, refreshKey])

  const run = async (key: string, action: () => Promise<unknown>, failure: string) => {
    setBusy(key)
    setError(null)
    try { await action(); onChanged() } catch { setError(failure) } finally { setBusy(null) }
  }

  const recover = () => run('recover', async () => {
    const r = await systematicReviewApi.recoverAbstracts(reviewId)
    if (r.recovered > 0) toast.success(`Recovered ${plural(r.recovered, 'abstract')}.`)
    else if (r.noDoi > 0 && r.attempted === 0) toast(`${plural(r.noDoi, 'study', 'studies')} ${r.noDoi === 1 ? 'has' : 'have'} no DOI to look up. Upload the PDF instead.`)
    else toast('No abstracts were found in PubMed or Crossref. Upload the PDF instead.')
  }, "Couldn't reach PubMed or Crossref just now. Try again in a moment.")

  if (summary.needsPdf === 0 && summary.noUsableText === 0) return null

  return (
    <section aria-labelledby="sr-ext-notext" className="rounded-xl border border-amber-300 bg-amber-50/60 p-4">
      <h3 id="sr-ext-notext" className="text-[15px] font-semibold text-slate-900">Studies the model cannot read yet</h3>
      <input ref={fileRef} type="file" accept="application/pdf" className="sr-only" tabIndex={-1} aria-label="PDF for the chosen study"
        onChange={e => {
          const file = e.target.files?.[0]
          const paperId = pendingPaper.current
          e.target.value = ''
          if (file && paperId) void run(`up-${paperId}`, () => systematicReviewApi.uploadPdf(reviewId, paperId, file), "Couldn't upload that PDF. Check that it is a PDF and try again.")
        }} />

      {summary.needsPdf > 0 && (
        <>
          <p className="mt-0.5 max-w-3xl text-[13px] text-slate-800">
            {plural(summary.needsPdf, 'study', 'studies')} {summary.needsPdf === 1 ? 'has' : 'have'} no full text and no decision to read the abstract only.
            Upload the PDF, or read the abstract only (the review then says the values came from the abstract).
          </p>
          <div className="mt-2">
            <button type="button" className={btn.secondary} disabled={busy !== null}
              onClick={() => void run('all', async () => { const r = await systematicReviewApi.useAbstractFallbackForAll(reviewId); toast.success(`${plural(r.affectedCount, 'study', 'studies')} will be read from the abstract.`) }, "Couldn't switch those studies to their abstracts.")}>
              {busy === 'all' && <Loader2 size={14} className="animate-spin" aria-hidden />} Read the abstract only, for all {summary.needsPdf}
            </button>
          </div>
          <ul className="mt-3 divide-y divide-amber-200 rounded-lg border border-amber-200 bg-white">
            {rows.map(r => (
              <li key={r.paperId} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 text-[14px] text-slate-900">{r.title}</span>
                <button type="button" className={btn.small} disabled={busy !== null} aria-label={`Upload the PDF for ${r.title}`}
                  onClick={() => { pendingPaper.current = r.paperId; fileRef.current?.click() }}>
                  {busy === `up-${r.paperId}` ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Upload size={13} aria-hidden />} Upload PDF
                </button>
                <button type="button" className={btn.small} disabled={busy !== null} aria-label={`Read the abstract only for ${r.title}`}
                  onClick={() => void run(`ab-${r.paperId}`, () => systematicReviewApi.useAbstractFallback(reviewId, r.paperId), "Couldn't switch this study to its abstract.")}>
                  Read abstract only
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {summary.noUsableText > 0 && (
        <div className="mt-3">
          <p className="text-[13px] text-slate-800">
            {plural(summary.noUsableText, 'study', 'studies')} {summary.noUsableText === 1 ? 'has' : 'have'} no abstract and no PDF, so there is nothing to read.
            Upload the PDF, or continue: the review reports {summary.noUsableText === 1 ? 'it' : 'them'} as not extracted.
          </p>
          <button type="button" className={btn.secondary + ' mt-2'} disabled={busy !== null} onClick={() => void recover()}>
            {busy === 'recover' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />} Look for the abstracts in PubMed and Crossref
          </button>
        </div>
      )}
      {error && <div className="mt-3"><Notice tone="error" role="alert">{error}</Notice></div>}
    </section>
  )
}
