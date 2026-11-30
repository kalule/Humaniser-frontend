import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Link2, Loader2, Unlink } from 'lucide-react'
import { ledgerErrorMessage, screeningLedgerApi } from '../../../api/screeningLedger'
import type { ScreeningQueueItem } from '../../../types/screeningLedger'
import { groupReports, reportsAndStudies } from '../../../lib/fullTextAids'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'

const PAGE = 50
const MAX_PAGES = 20

/**
 * The reports you included, grouped into studies. A study can have several reports (a conference abstract and its article, say):
 * link them so the study is counted, extracted and appraised once. A report can instead be kept as a background source, which is kept
 * for context but is not a study. Only your own decisions are listed.
 */
export function IncludedStudies({ reviewId, refreshKey, onChanged }: { reviewId: string; refreshKey: number; onChanged: () => void }) {
  const [reports, setReports] = useState<ScreeningQueueItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [announcement, setAnnouncement] = useState('')

  const load = useCallback(async () => {
    try {
      const all: ScreeningQueueItem[] = []
      for (let page = 0; page < MAX_PAGES; page++) {
        const q = await screeningLedgerApi.getQueue(reviewId, 'FullText', 'included', PAGE, page * PAGE)
        all.push(...q.items)
        if (q.items.length < PAGE) break
      }
      setReports(all)
      setError(null)
    } catch (err) {
      setError(ledgerErrorMessage(err, "Couldn't load your included reports."))
    }
  }, [reviewId])
  useEffect(() => { void load() }, [load, refreshKey])

  if (error) return <Notice tone="error" role="alert">{error}</Notice>
  if (!reports) return null
  if (reports.length === 0) return null

  const grouped = groupReports(reports.map(r => ({ ...r, title: r.title })))
  const act = async (done: string, action: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await action()
      setSelected(new Set())
      setAnnouncement(done)
      await load()
      onChanged()
    } catch (err) {
      toast.error(ledgerErrorMessage(err, "That didn't work. Nothing was changed."))
    } finally { setBusy(false) }
  }
  const toggle = (id: string) => setSelected(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <section aria-labelledby="sr-ft-included" className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id="sr-ft-included" className="mr-auto text-[15px] font-semibold text-slate-900">
          You included <span className="font-normal text-slate-800">{reportsAndStudies(grouped)}</span>
        </h3>
        <button type="button" className={btn.secondary} disabled={busy || selected.size < 2}
          onClick={() => void act(`${selected.size} reports linked as one study.`, () => screeningLedgerApi.linkReports(reviewId, [...selected]))}>
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Link2 size={14} aria-hidden />} Link {selected.size >= 2 ? selected.size : 'selected'} as one study
        </button>
      </div>
      <p className="mt-1 text-[13px] text-slate-700">
        If two reports describe the same study (a conference abstract and its journal article, for example), select them and link them, so it is counted,
        extracted and appraised once.
      </p>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>

      <ul className="mt-3 space-y-2">
        {grouped.studies.map((s, i) => (
          <li key={s.groupId ?? s.reports[0].paperId} className="rounded-lg border border-slate-200 p-2.5">
            <p className="text-[13px] font-medium text-slate-800">
              {s.reports.length > 1 ? `Study ${i + 1}: ${s.reports.length} reports of one study` : `Study ${i + 1}`}
            </p>
            <ul className="mt-1 space-y-1">
              {s.reports.map(r => (
                <li key={r.paperId} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <label className="flex min-w-0 flex-1 items-start gap-2 text-[14px] text-slate-900">
                    <input type="checkbox" className="mt-1" checked={selected.has(r.paperId)} onChange={() => toggle(r.paperId)} />
                    <span className="min-w-0 break-words">{r.title}</span>
                  </label>
                  {s.groupId && (
                    <button type="button" className={btn.small} disabled={busy}
                      onClick={() => void act('Report unlinked.', () => screeningLedgerApi.unlinkReport(reviewId, r.paperId))}>
                      <Unlink size={13} aria-hidden /> Unlink<span className="sr-only">: {r.title}</span>
                    </button>
                  )}
                  <button type="button" className={btn.small} disabled={busy}
                    onClick={() => void act('Kept as a background source.', () => screeningLedgerApi.setEvidenceRole(reviewId, r.paperId, 'Contextual'))}>
                    Keep as background source<span className="sr-only">: {r.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      {grouped.background.length > 0 && (
        <div className="mt-3">
          <h4 className="text-[14px] font-semibold text-slate-900">Background sources ({grouped.background.length})</h4>
          <p className="text-[13px] text-slate-700">Kept for context. Not counted as studies and not extracted.</p>
          <ul className="mt-1 space-y-1">
            {grouped.background.map(r => (
              <li key={r.paperId} className="flex flex-wrap items-center gap-3 text-[14px] text-slate-900">
                <span className="min-w-0 flex-1 break-words">{r.title}</span>
                <button type="button" className={btn.small} disabled={busy}
                  onClick={() => void act('Counted as a study again.', () => screeningLedgerApi.setEvidenceRole(reviewId, r.paperId, 'Direct'))}>
                  Count as a study<span className="sr-only">: {r.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
