import type { ReactNode } from 'react'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { cn } from '../../lib/utils'
import { btn } from './styles'

/**
 * The one footer every Literature Review step ends with: "Back" on the left, a live summary of where the step stands in the middle, and a
 * single purple primary button on the right. Sticky, so the primary action is always in view; it sits inside the step's own column, so it
 * follows the sidebar's width, and it pads for the device's bottom safe area. When the button is disabled the reason is printed beside it
 * and tied to the button with aria-describedby, so the reason is read out with the button.
 */
export function StepFooter({ onBack, backDisabled, backLabel = 'Back', backHint, summary, reason, primaryLabel, onPrimary, primaryDisabled, busy, primaryType = 'button', primaryTone = 'primary', className }: {
  onBack?: () => void
  backDisabled?: boolean
  backLabel?: string
  /** Visually hidden continuation of the back label, "Back to sources". */
  backHint?: string
  /** Live status in the middle, announced politely when it changes. */
  summary?: ReactNode
  /** Why the primary button is disabled. Shown whenever it is set. */
  reason?: string | null
  primaryLabel: string
  onPrimary?: () => void
  primaryDisabled?: boolean
  busy?: boolean
  primaryType?: 'button' | 'submit'
  /** 'secondary' when the step itself shows the one primary action for now (e.g. a first-run generator). */
  primaryTone?: 'primary' | 'secondary'
  className?: string
}) {
  const disabled = !!primaryDisabled || !!reason || !!busy
  return (
    <footer
      aria-label="Step actions"
      data-testid="step-footer"
      className={cn(
        'sticky bottom-0 z-20 -mx-px mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-4',
        'pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        className,
      )}
    >
      {onBack ? (
        <button type="button" onClick={onBack} disabled={backDisabled} className="disabled:opacity-50 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[14px] font-medium text-slate-800 outline-none hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-purple-accent/40">
          <ArrowLeft size={16} aria-hidden /> {backLabel}{backHint ? <span className="sr-only"> {backHint}</span> : null}
        </button>
      ) : null}
      <div className="min-w-0 flex-1 text-[13px] text-slate-800">
        {summary ? <p role="status" aria-live="polite" className="font-medium">{summary}</p> : null}
        {reason ? <p id="lr-footer-reason" className="mt-0.5 text-slate-700">{reason}</p> : null}
      </div>
      <button
        type={primaryType} onClick={onPrimary} disabled={disabled}
        aria-describedby={reason ? 'lr-footer-reason' : undefined}
        className={primaryTone === 'secondary' ? btn.secondary : btn.primary}
      >
        {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null}{primaryLabel}
      </button>
    </footer>
  )
}
