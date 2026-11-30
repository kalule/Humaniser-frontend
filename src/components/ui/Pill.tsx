import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../lib/utils'

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40'
// One height, radius, text size and padding for every pill, so filter chips, examples and recent searches read as one family.
const BASE = 'inline-flex min-h-[32px] items-center rounded-full border text-[13px] leading-none transition-colors'

type Props = {
  label: string
  /** A line icon (lucide), shown before the label. */
  icon?: ReactNode
  /** Runs when the pill is pressed. Omit for a pill that is only a label with a remove button. */
  onClick?: () => void
  /** Adds the × button. `removeLabel` is its accessible name. */
  onRemove?: () => void
  removeLabel?: string
  tone?: 'neutral' | 'accent'
  className?: string
}

/** The shared pill: a button, or a label with a remove ×. */
export function Pill({ label, icon, onClick, onRemove, removeLabel, tone = 'neutral', className }: Props) {
  const colours = tone === 'accent'
    ? 'border-purple-accent/30 bg-purple-tint/60 text-purple-text'
    : 'border-slate-200 bg-white text-slate-700'
  const hover = tone === 'accent' ? 'hover:bg-purple-tint' : 'hover:border-purple-accent/40 hover:bg-purple-tint/50'
  const content = <>{icon}<span className="min-w-0 truncate">{label}</span></>

  if (!onRemove) {
    return (
      <button type="button" onClick={onClick} className={cn(BASE, colours, hover, FOCUS, 'max-w-full gap-1.5 px-3', className)}>
        {content}
      </button>
    )
  }
  return (
    <span className={cn(BASE, colours, 'max-w-full', className)}>
      {onClick ? (
        <button type="button" onClick={onClick} className={cn('flex min-h-[30px] min-w-0 items-center gap-1.5 rounded-l-full py-1 pl-3 pr-1.5', hover, FOCUS)}>{content}</button>
      ) : (
        <span className="flex min-w-0 items-center gap-1.5 py-1 pl-3 pr-1.5">{content}</span>
      )}
      <button type="button" onClick={onRemove} aria-label={removeLabel ?? `Remove ${label}`} title="Remove"
        className={cn('mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-200/70 hover:text-slate-900', FOCUS)}>
        <X size={13} aria-hidden />
      </button>
    </span>
  )
}
