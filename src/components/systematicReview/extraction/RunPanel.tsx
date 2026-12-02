import { useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { CREDIT_COSTS } from '../../../config/creditCosts'
import { useCreditGate } from '../../../hooks/useCreditGate'
import { costLine, progressLabel, resultSentence, truncationNote } from '../../../lib/extractionAids'
import type { ExtractionSummary } from '../../../types/systematicReview'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'
import type { useExtractionRun } from './useExtractionRun'

/**
 * Read the studies. One primary button: "Read N studies". While it runs the button is replaced by the progress and a Stop; what the
 * last run did (read, failed with a reason, stopped) stays on screen until the next run replaces it.
 */
export function RunPanel({ summary, run, primary }: {
  summary: ExtractionSummary | null
  run: ReturnType<typeof useExtractionRun>
  /** False while values need the student's attention: that is then the step's one purple action. */
  primary: boolean
}) {
  const hasEnoughCredits = useCreditGate()
  const [stopping, setStopping] = useState(false)
  const status = run.status
  const result = status?.result ?? null
  const ready = summary?.readyToRun ?? 0
  const running = run.running

  const start = () => {
    if (!hasEnoughCredits(CREDIT_COSTS.systematicReviewExtraction)) return
    setStopping(false)
    void run.start()
  }

  return (
    <section aria-labelledby="sr-ext-run" className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 id="sr-ext-run" className="text-[15px] font-semibold text-slate-900">Read the studies</h3>

      {running ? (
        <div className="mt-2">
          <div role="status" aria-live="polite" className="flex items-center gap-2 text-[14px] text-slate-900">
            <Loader2 size={15} className="animate-spin text-purple-accent" aria-hidden />
            {progressLabel(status?.done ?? 0, status?.total ?? 0)}
          </div>
          <div className="mt-2 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Studies read"
            aria-valuemin={0} aria-valuemax={status?.total ?? 0} aria-valuenow={status?.done ?? 0}>
            <div className="h-full bg-purple-accent transition-all"
              style={{ width: `${status && status.total ? Math.min(100, Math.round((status.done / status.total) * 100)) : 0}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button type="button" className={btn.secondary} disabled={run.busy || stopping}
              onClick={() => { setStopping(true); void run.stop() }}>Stop after the current studies</button>
            <span className="text-[13px] text-slate-700">
              {stopping ? 'Stopping. What was read so far is kept.' : 'You can leave this page; the reading keeps going.'}
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button type="button" className={primary ? btn.primary : btn.secondary} disabled={run.busy || ready === 0} onClick={start}>
            {run.busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Sparkles size={15} aria-hidden />}
            {ready > 0 ? `Read ${ready} ${ready === 1 ? 'study' : 'studies'}` : 'Nothing to read'}
          </button>
          <span className="text-[13px] text-slate-700">{costLine(ready)}</span>
        </div>
      )}

      {(status?.error || run.startError) && <div className="mt-3"><Notice tone="error" role="alert">{run.startError ?? status?.error}</Notice></div>}
      {run.loadFailed && !status && <div className="mt-3"><Notice tone="error" role="alert">Couldn't read the state of the extraction. Reload the page to try again.</Notice></div>}

      {result && !running && (
        <div className="mt-3 space-y-2">
          <p className="text-[14px] text-slate-900">{resultSentence(result)}</p>
          {result.failed.length > 0 && (
            <Notice tone="warning">
              <p className="font-medium">These studies could not be read. They are still empty; press Read again to try them once more.</p>
              <ul className="mt-1 list-disc pl-5">
                {result.failed.map(f => <li key={f.paperId}>{f.title}: {f.reason}</li>)}
              </ul>
            </Notice>
          )}
          {truncationNote(result.truncated) && <Notice tone="info">{truncationNote(result.truncated)}</Notice>}
        </div>
      )}
    </section>
  )
}
