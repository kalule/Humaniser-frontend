import { useEffect, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { cn } from '../../lib/utils'
import type { Gap, PoolSource, ReviewRun, Theme } from '../../lib/literatureReview'
import { chipLabel, coverage, elapsedText, plural, RUN_STAGES, runStage } from '../../lib/literatureReviewThemes'
import { btn } from './styles'

/**
 * While themes are found: the named stage the run is in, a count only where the number means something, how long it has been going,
 * the promise that the student can leave (the run lives on the server and is picked up again when they return), and Cancel.
 */
export function RunProgress({ run, onCancel, cancelling }: { run: ReviewRun; onCancel: () => void; cancelling: boolean }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t) }, [])
  const stage = runStage(run)
  return (
    <div className="rounded-lg border border-purple-accent/30 bg-purple-tint/40 p-3 text-[13px] text-slate-900" data-testid="themes-run-progress">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-medium"><Loader2 size={14} className="animate-spin text-purple-accent" aria-hidden />{stage.label}{stage.detail ? `: ${stage.detail}` : ''}</p>
        <button type="button" onClick={onCancel} disabled={cancelling} className={btn.small}>{cancelling ? 'Cancelling…' : 'Cancel'}</button>
      </div>
      <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1" aria-label="Stages">
        {RUN_STAGES.map((s, i) => {
          const done = i < stage.index
          const current = i === stage.index
          return (
            <li key={s.key} aria-current={current ? 'step' : undefined} className={cn('inline-flex items-center gap-1.5', current ? 'font-semibold text-slate-900' : done ? 'text-slate-800' : 'text-slate-600')}>
              <span className={cn('grid h-4 w-4 place-items-center rounded-full border text-[10px]', done ? 'border-green-700 bg-green-700 text-white' : current ? 'border-purple-accent text-purple-deep' : 'border-slate-300')}>
                {done ? <Check size={10} aria-hidden /> : i + 1}
              </span>
              {s.short}<span className="sr-only">{done ? ' (done)' : current ? ' (now)' : ''}</span>
            </li>
          )
        })}
      </ol>
      <p className="mt-2 text-slate-800">Running for {elapsedText(run.startedAt, now)}. You can leave this page: themes keep being found, and they will be here when you come back. Cancel stops it, saves nothing and charges nothing.</p>
    </div>
  )
}

/** Placeholder cards while the first themes are found, so the page keeps its shape. */
export function ThemeSkeletons({ n = 3 }: { n?: number }) {
  return (
    <ul aria-hidden className="space-y-3">
      {Array.from({ length: n }, (_, i) => (
        <li key={i} className="animate-pulse rounded-xl border border-slate-200 bg-white p-4">
          <div className="h-4 w-2/3 rounded bg-slate-200" />
          <div className="mt-3 flex gap-2"><div className="h-5 w-24 rounded-full bg-slate-200" /><div className="h-5 w-16 rounded-full bg-slate-200" /></div>
          <div className="mt-3 h-3 w-5/6 rounded bg-slate-100" />
        </li>
      ))}
    </ul>
  )
}

/** "How these themes were checked": the three rules, collapsed until asked for. */
export function HowChecked() {
  return (
    <details className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[13px] text-slate-900">
      <summary className="cursor-pointer font-medium outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">How these themes were checked</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-800">
        <li><span className="font-medium">Two-source rule.</span> A theme must rest on at least two different sources, and an agreement or contradiction point on at least two.</li>
        <li><span className="font-medium">Word for word.</span> Every point quotes the extracted text. A quote that is not found, word for word, in that source’s passages fails the point; so does a number, author or year in the point that the quotes and the cited record do not back.</li>
        <li><span className="font-medium">Unverified points are excluded.</span> They stay visible here so you can look at them, but they are never used in the draft or to propose a gap.</li>
      </ul>
    </details>
  )
}

/**
 * How much of the review the themes use: sources that appear in at least one theme, against the sources of the review. Opens to list
 * the ones that do not, each with a way to add it to a theme or start a new one.
 */
export function CoverageLine({ themes, pool, gaps = [], extracted, busy, onAdd, onNewTheme }: {
  themes: Theme[]; pool: PoolSource[]; gaps?: Gap[]; extracted: number | null; busy: boolean
  onAdd: (literatureId: string, themeId: string) => void; onNewTheme: (literatureId: string) => void
}) {
  const c = coverage(themes, pool, gaps)
  if (c.total === 0) return null
  return (
    <details className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-900" data-testid="themes-coverage">
      <summary className="cursor-pointer font-medium outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
        {c.used} of {plural(c.total, 'source')} in your review {c.used === 1 ? 'has' : 'have'} checked evidence in a theme
        {extracted !== null ? <span className="font-normal text-slate-700"> · {extracted} extracted</span> : null}
        {c.unused.length > 0 ? <span className="font-normal text-slate-700"> · {c.unused.length} not used</span> : null}
      </summary>
      {c.unused.length === 0 ? <p className="mt-2 text-slate-800">Every source has checked evidence in at least one theme.</p> : (
        <>
          <p className="mt-2 text-slate-800">The draft can only use sources with checked evidence. These have none yet, and the reason is given for each.</p>
          <ul className="mt-2 max-h-72 space-y-1.5 overflow-auto">
            {c.unused.map(s => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><span className="font-medium">{chipLabel({ authors: s.authors, year: s.year })}</span> · {s.title}
                  {c.reasons[s.id] ? <span className="mt-0.5 block text-[12px] text-slate-700" data-testid="coverage-reason">{c.reasons[s.id]}</span> : null}</span>
                <label className="sr-only" htmlFor={`lr-add-${s.id}`}>Add {s.title} to a theme</label>
                <select id={`lr-add-${s.id}`} disabled={busy || themes.length === 0} value="" onChange={e => e.target.value && onAdd(s.id, e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[13px] text-slate-900">
                  <option value="">Add to theme…</option>
                  {themes.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
                <button type="button" disabled={busy} onClick={() => onNewTheme(s.id)} className={btn.small}>New theme</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  )
}
