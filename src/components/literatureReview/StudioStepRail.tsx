import { Check, Lock } from 'lucide-react'
import { cn } from '../../lib/utils'

export type StudioStepState = 'not-started' | 'in-progress' | 'complete' | 'locked'

export interface StudioStep {
  id: string
  label: string
  hint?: string
  count?: string
  /**
   * Explicit state, when the studio derives it from data (Systematic Review). Without it a step is done when it is before the
   * current one, and open when it has been reached (Literature Review).
   */
  state?: StudioStepState
  /** Why a locked step cannot be opened yet ("Needs papers"). */
  reason?: string
  /** The student confirmed this step ("Mark this step reviewed"). A note only; it does not change the step's state. */
  reviewed?: boolean
}

const STATE_TEXT: Record<StudioStepState, string> = {
  'not-started': 'not started', 'in-progress': 'in progress', complete: 'complete', locked: 'locked',
}

/**
 * A studio's step list: done, current and not-yet-reached steps. Every reached step is a link back; later steps are
 * shown but not clickable. A sticky vertical rail on desktop, a compact "Step n of 6" indicator below that.
 * Shared by Literature Review and Systematic Review; the latter passes an explicit state per step.
 */
export function StudioStepRail({ steps, current, reached, onSelect, label = 'Steps' }: {
  steps: readonly StudioStep[]
  current: number
  reached: number
  onSelect: (index: number) => void
  label?: string
}) {
  const reachable = Math.max(reached, current)
  return (
    <nav aria-label={label} className="min-w-0 lg:sticky lg:top-4 lg:self-start">
      {/* Below desktop width: a compact indicator ("Step 2 of 6") with a jump list, instead of the full rail. */}
      <div className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 lg:hidden">
        <p className="shrink-0 text-[13px] font-medium text-slate-900">Step {current + 1} of {steps.length}</p>
        <label className="sr-only" htmlFor="studio-step-jump">Go to step</label>
        <select id="studio-step-jump" value={current} onChange={e => onSelect(Number(e.target.value))}
          className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[13px] text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
          {steps.map((s, i) => (
            <option key={s.id} value={i} disabled={s.state ? s.state === 'locked' && i !== current : i > reachable}>
              {i + 1}. {s.label}{s.state === 'locked' ? ` (locked: ${s.reason ?? 'not available yet'})` : ''}
            </option>
          ))}
        </select>
      </div>
      <ol className="hidden gap-1 lg:flex lg:flex-col">
        {steps.map((step, i) => {
          const active = i === current
          const done = step.state ? step.state === 'complete' && !active : i < current && i <= reached
          const locked = step.state === 'locked' && !active
          const open = step.state ? !locked : i <= Math.max(reached, current)
          const inProgress = step.state === 'in-progress' && !active
          return (
            <li key={step.id} className="shrink-0 lg:shrink">
              <button
                type="button"
                disabled={!open}
                onClick={() => onSelect(i)}
                title={locked && step.reason ? `Locked: ${step.reason}` : undefined}
                aria-current={active ? 'step' : undefined}
                className={cn(
                  'relative flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-purple-accent/40',
                  active ? 'bg-purple-tint text-purple-text' : open ? 'text-slate-800 hover:bg-slate-100' : 'cursor-not-allowed text-slate-400',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold',
                    active ? 'border-purple-accent bg-purple-accent text-white' : done ? 'border-green-600 bg-green-600 text-white'
                    : inProgress ? 'border-purple-accent bg-white text-purple-text' : 'border-slate-300 bg-white',
                  )}
                >
                  {done ? <Check size={12} /> : locked ? <Lock size={11} /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className={cn('block text-[14px] font-medium', step.state ? 'leading-snug' : 'whitespace-nowrap')}>{step.label}</span>
                  {step.count || step.hint ? (
                    <span className={cn('hidden text-[12px] lg:block', locked ? 'text-slate-500' : 'text-slate-600')}>
                      {locked ? `Locked · ${step.reason ?? step.count}` : step.count ?? step.hint}
                    </span>
                  ) : null}
                  {step.reviewed && !locked && (
                    <span className="hidden items-center gap-1 text-[12px] font-medium text-green-700 lg:flex">
                      <Check size={11} aria-hidden /> Reviewed
                    </span>
                  )}
                </span>
                <span className="sr-only">
                  {step.reviewed && !locked ? ' (reviewed)' : ''}
                  {step.state
                    ? active ? ' (current step)' : locked ? ` (locked: ${step.reason ?? 'not available yet'})` : ` (${STATE_TEXT[step.state]})`
                    : done ? ' (done)' : active ? ' (current step)' : !open ? ' (not reached yet)' : ''}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
