import { useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { STUDIES_PER_RUN, defaultSeedSelection, progressLabel } from '../../../lib/chainingAids'
import type { SnowballSeed } from '../../../types/systematicReview'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'
import { SeedStudies } from './SeedStudies'
import type { useSnowballRun } from './useSnowballRun'

export type Direction = 'both' | 'backward' | 'forward'

const DIRECTIONS: { id: Direction; label: string; hint: string }[] = [
  { id: 'both', label: 'Both', hint: 'Their reference lists and the papers that cite them.' },
  { id: 'backward', label: 'Backward only', hint: 'Papers in their reference lists.' },
  { id: 'forward', label: 'Forward only', hint: 'Papers that cite them.' },
]

/**
 * Choose the studies and the direction, start the search, watch it, stop it. One primary button: "Search N studies". While it runs
 * the button is replaced by the progress and a Stop; a failure stays on screen with the way to try again.
 */
export function RunPanel({ seeds, selected, onSelect, run, onSkip, primary = true }: {
  seeds: SnowballSeed[]
  selected: Set<string>
  onSelect: (next: Set<string>) => void
  run: ReturnType<typeof useSnowballRun>
  onSkip: () => void
  /** False while records from the last search wait to be screened: that button then holds the one purple button. */
  primary?: boolean
}) {
  const [direction, setDirection] = useState<Direction>('both')
  const [stopping, setStopping] = useState(false)
  const status = run.status
  const running = !!status?.isRunning
  const searchable = seeds.filter(s => s.searchable)
  const defaults = defaultSeedSelection(seeds)
  const isDefault = selected.size === defaults.length && defaults.every(id => selected.has(id))
  const count = Math.min(selected.size, STUDIES_PER_RUN)

  const start = () => {
    setStopping(false)
    void run.start({ seedIds: isDefault ? undefined : [...selected], backward: direction !== 'forward', forward: direction !== 'backward' })
  }

  return (
    <section aria-labelledby="sr-chain-run" className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 id="sr-chain-run" className="text-[15px] font-semibold text-slate-900">Search</h3>

      {searchable.length === 0 ? (
        <p className="mt-1 text-[14px] text-slate-900">None of your included studies has a DOI on record, so none of them can be searched. Citation chaining looks each study up by its DOI.</p>
      ) : (
        <div className="mt-2 space-y-4">
          <SeedStudies seeds={seeds} selected={selected} onChange={onSelect} disabled={running} />

          <fieldset disabled={running}>
            <legend className="text-[14px] font-semibold text-slate-900">Direction</legend>
            <div className="mt-1 space-y-1">
              {DIRECTIONS.map(d => (
                <label key={d.id} className="flex items-start gap-2 text-[14px] text-slate-900">
                  <input type="radio" name="chain-direction" className="mt-1" checked={direction === d.id} onChange={() => setDirection(d.id)} />
                  <span><span className="font-medium">{d.label}</span> <span className="text-slate-700">· {d.hint}</span></span>
                </label>
              ))}
            </div>
          </fieldset>

          {running ? (
            <div>
              <div role="status" aria-live="polite" className="flex items-center gap-2 text-[14px] text-slate-900">
                <Loader2 size={15} className="animate-spin text-purple-accent" aria-hidden />
                {progressLabel(status?.seedsDone ?? 0, status?.seedsTotal ?? 0)}
              </div>
              <div className="mt-2 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Studies searched"
                aria-valuemin={0} aria-valuemax={status?.seedsTotal ?? 0} aria-valuenow={status?.seedsDone ?? 0}>
                <div className="h-full bg-purple-accent transition-all"
                  style={{ width: `${status && status.seedsTotal ? Math.min(100, Math.round(((status.seedsDone ?? 0) / status.seedsTotal) * 100)) : 0}%` }} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <button type="button" className={btn.secondary} disabled={run.busy || stopping}
                  onClick={() => { setStopping(true); void run.stop() }}>
                  Stop after the current studies
                </button>
                <span className="text-[13px] text-slate-700">
                  {stopping ? 'Stopping. What was found so far is kept.' : 'You can leave this page; the search keeps going.'}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className={primary ? btn.primary : btn.secondary} disabled={run.busy || selected.size === 0} onClick={start}>
                {run.busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Search size={15} aria-hidden />}
                Search {count} {count === 1 ? 'study' : 'studies'}
              </button>
              {selected.size === 0 && <span className="text-[13px] text-slate-700">Select at least one study.</span>}
              {selected.size > STUDIES_PER_RUN && (
                <span className="text-[13px] text-slate-700">{STUDIES_PER_RUN} studies are searched at a time. Run it again for the rest.</span>
              )}
            </div>
          )}
        </div>
      )}

      {(status?.error || run.startError) && (
        <div className="mt-3"><Notice tone="error" role="alert">{run.startError ?? status?.error}</Notice></div>
      )}
      {run.loadFailed && !status && (
        <div className="mt-3"><Notice tone="error" role="alert">Couldn't read the state of the search. Reload the page to try again.</Notice></div>
      )}

      {!running && (
        <p className="mt-3 text-[13px] text-slate-700">
          Citation chaining is optional. <button type="button" className={btn.link} onClick={onSkip}>Skip it</button> if you do not need it for this review.
        </p>
      )}
    </section>
  )
}
