import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { cn } from '../../lib/utils'

interface CardProps {
  selected: boolean
  onSelect: () => void
  title: string
  description?: string
  /** Small pill next to the title, e.g. "Suggested". */
  badge?: string
  disabled?: boolean
}

/**
 * One option in a SelectableCardGroup. Selected = 2px purple border + light purple fill + a check icon,
 * so selection never rests on colour or border weight alone.
 */
export function SelectableCard({ selected, onSelect, title, description, badge, disabled }: CardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'relative h-full w-full text-left rounded-xl border-2 p-4 pr-10 transition-colors self-stretch',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent focus-visible:ring-offset-2',
        selected ? 'border-purple-accent bg-purple-tint' : 'border-slate-200 bg-white hover:border-slate-300',
        disabled && 'opacity-60 cursor-not-allowed',
      )}
    >
      {selected && (
        <span
          className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-purple-accent"
          data-testid="selectable-card-check"
        >
          <Check size={12} color="white" strokeWidth={3} aria-hidden="true" />
        </span>
      )}
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</span>
        {badge && (
          <span className="rounded-full bg-purple-tint px-2 py-0.5 text-[11px] font-semibold text-purple-text ring-1 ring-purple-accent/30">
            {badge}
          </span>
        )}
      </span>
      {description && (
        <span className="mt-1 block text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{description}</span>
      )}
    </button>
  )
}

interface GroupProps {
  children: ReactNode
  ariaLabel?: string
  ariaLabelledBy?: string
  className?: string
  id?: string
}

/**
 * Radiogroup wrapper. One tab stop (the selected card, else the first); arrow keys / Home / End move
 * focus between cards, Space or Enter selects the focused one. Moving focus does not select, because
 * selecting can have consequences (e.g. confirming a methodology).
 */
export function SelectableCardGroup({ children, ariaLabel, ariaLabelledBy, className, id }: GroupProps) {
  const ref = useRef<HTMLDivElement>(null)

  const radios = () => Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]:not([disabled])') ?? [])

  // Roving tabindex, applied after every render so it follows the selected card.
  useLayoutEffect(() => {
    const items = radios()
    const checked = items.findIndex(r => r.getAttribute('aria-checked') === 'true')
    const stop = checked >= 0 ? checked : 0
    items.forEach((r, i) => { r.tabIndex = i === stop ? 0 : -1 })
  })

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = radios()
    const i = items.findIndex(r => r === document.activeElement)
    if (i < 0) return
    let next = -1
    switch (e.key) {
      case 'ArrowRight': case 'ArrowDown': next = (i + 1) % items.length; break
      case 'ArrowLeft': case 'ArrowUp': next = (i - 1 + items.length) % items.length; break
      case 'Home': next = 0; break
      case 'End': next = items.length - 1; break
      default: return
    }
    e.preventDefault()
    items.forEach((r, n) => { r.tabIndex = n === next ? 0 : -1 })
    items[next].focus()
  }

  return (
    <div
      ref={ref}
      id={id}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      onKeyDown={onKeyDown}
      className={cn('grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch', className)}
    >
      {children}
    </div>
  )
}
