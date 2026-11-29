import { useRef, type ElementType, type KeyboardEvent } from 'react'
import { cn } from '../../lib/utils'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: ElementType
  /** Shown as "Label (n)"; hidden when 0 or undefined. */
  count?: number
}

interface Props<T extends string> {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  /** Accessible name for the group (use ariaLabelledBy when a visible label exists). */
  ariaLabel?: string
  ariaLabelledBy?: string
  className?: string
}

/**
 * Single-choice control with radiogroup semantics: one tab stop (the selected option), arrow keys move
 * and select, Home/End jump. Selected state is a solid purple fill with white text.
 */
export function SegmentedControl<T extends string>({
  options, value, onChange, ariaLabel, ariaLabelledBy, className,
}: Props<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  const select = (i: number) => {
    const n = options.length
    const next = options[(i + n) % n]
    onChange(next.value)
    refs.current[(i + n) % n]?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    switch (e.key) {
      case 'ArrowRight': case 'ArrowDown': e.preventDefault(); select(i + 1); break
      case 'ArrowLeft':  case 'ArrowUp':   e.preventDefault(); select(i - 1); break
      case 'Home': e.preventDefault(); select(0); break
      case 'End':  e.preventDefault(); select(options.length - 1); break
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      className={cn('grid gap-1 bg-slate-100 p-1 rounded-lg', className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o, i) => {
        const selected = o.value === value
        const Icon = o.icon
        return (
          <button
            key={o.value}
            ref={el => { refs.current[i] = el }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={e => onKeyDown(e, i)}
            className={cn(
              'flex items-center justify-center gap-1.5 py-2 rounded-md text-[13px] font-medium transition-all',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent focus-visible:ring-offset-2',
              selected ? 'bg-purple-accent text-white shadow-sm' : 'text-slate-600 hover:text-slate-800',
            )}
          >
            {Icon && <Icon size={13} aria-hidden="true" />}
            {o.label}
            {o.count !== undefined && o.count > 0 && <span> ({o.count})</span>}
          </button>
        )
      })}
    </div>
  )
}
