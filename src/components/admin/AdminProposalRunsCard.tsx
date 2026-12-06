import { useQuery } from '@tanstack/react-query'
import { adminApi, type ProposalRunReport } from '../../api/admin'

const BUCKETS = ['evidence', 'draft', 'verify', 'repair', 'wait'] as const

/** "4.2 min" or "38 s". */
export function duration(ms: number): string {
  if (ms >= 60_000) return `${(ms / 60_000).toFixed(1)} min`
  return `${Math.round(ms / 1000)} s`
}

/**
 * Addendum R3, R27: where proposal runs spend their time (evidence, draft, verify, repair, waiting), largest bucket first,
 * with the latest runs below. Read-only; optimise the largest bucket first, then re-measure.
 */
export function AdminProposalRunsCard({ days = 14 }: { days?: number }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin', 'proposal-runs', days],
    queryFn: () => adminApi.getProposalRuns(days).then(r => r.data as ProposalRunReport),
    staleTime: 60_000,
  })
  const summary = data?.summary
  const total = summary ? BUCKETS.reduce((n, b) => n + (summary.bucketsMs[b] ?? 0), 0) : 0

  return (
    <section aria-labelledby="proposal-runs-heading" className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-border">
        <h2 id="proposal-runs-heading" className="text-sm font-semibold text-text-main">Proposal runs, last {days} days</h2>
        {summary && (
          <p className="mt-1 text-xs text-slate-400">
            {summary.runs} run{summary.runs === 1 ? '' : 's'} · {duration(summary.wallClockMs)} working ·{' '}
            {duration(summary.waitingForReviewMs)} waiting for review · {summary.sectionsHeld} held · {summary.spanRepairs} span repairs
            {summary.costUsd != null ? ` · $${summary.costUsd.toFixed(2)}` : ''}
            {summary.researchPoints != null ? ` · ${summary.researchPoints} points` : ''}
          </p>
        )}
      </div>
      {isLoading ? (
        <p className="px-5 py-6 text-sm text-muted">Loading…</p>
      ) : isError || !data ? (
        <p className="px-5 py-6 text-sm text-muted">
          Could not load run measurements.{' '}
          <button type="button" onClick={() => void refetch()} className="underline text-indigo-300">Retry</button>
        </p>
      ) : data.runs.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted">No proposal runs recorded in this period</p>
      ) : (
        <div className="p-5 flex flex-col gap-4">
          <table className="w-full text-sm" aria-label="Time by bucket">
            <thead>
              <tr className="text-left text-xs text-slate-400">
                <th className="py-1 font-medium">Bucket</th><th className="py-1 font-medium">Time</th><th className="py-1 font-medium">Share</th>
              </tr>
            </thead>
            <tbody>
              {[...BUCKETS].sort((a, b) => (summary!.bucketsMs[b] ?? 0) - (summary!.bucketsMs[a] ?? 0)).map(b => {
                const ms = summary!.bucketsMs[b] ?? 0
                return (
                  <tr key={b} className="text-slate-300">
                    <td className="py-1 capitalize">{b}{b === summary!.largestBucket ? ' (largest)' : ''}</td>
                    <td className="py-1 tabular-nums">{duration(ms)}</td>
                    <td className="py-1 tabular-nums">{total > 0 ? Math.round((ms / total) * 100) : 0}%</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <table className="w-full text-sm" aria-label="Latest runs">
            <thead>
              <tr className="text-left text-xs text-slate-400">
                {['Recorded', 'Project', 'Outcome', 'Wall-clock', 'Sections', 'Held', 'Cost'].map(h => <th key={h} className="py-1 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.runs.slice(0, 20).map(r => (
                <tr key={r.metrics.runId} className="text-slate-300 border-t border-border/50">
                  <td className="py-1">{new Date(r.recordedAt).toLocaleString()}</td>
                  <td className="py-1 font-mono text-xs">{r.projectId.slice(0, 8)}</td>
                  <td className="py-1">{r.metrics.finalStatus}</td>
                  <td className="py-1 tabular-nums">{duration(r.metrics.wallClockMs)}</td>
                  <td className="py-1 tabular-nums">{r.metrics.sections.length}</td>
                  <td className="py-1" title={r.metrics.held.map(h => `${h.code}: ${h.reason}`).join('\n')}>{r.metrics.held.map(h => h.code).join(', ') || '—'}</td>
                  <td className="py-1 tabular-nums">{r.metrics.costUsd != null ? `$${r.metrics.costUsd.toFixed(3)}` : '?'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
