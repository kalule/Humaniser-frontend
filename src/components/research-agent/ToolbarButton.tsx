import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'
import { Tooltip } from '../ui/Tooltip'

interface Props {
  /** What the button does: its tooltip and, unless `ariaLabel` is given, its accessible name. */
  label: string
  /** Keyboard shortcut, shown in the tooltip. */
  shortcut?: string
  ariaLabel?: string
  onClick: () => void
  /** Pass for a toggle (bold, italic, lists...): sets aria-pressed. Leave undefined for plain actions. */
  active?: boolean
  /** Not natively disabled: the button stays focusable and keeps its tooltip, but does nothing. */
  disabled?: boolean
  /** Visible text beside the icon. */
  text?: string
  /** Pass for a button that opens a menu: sets aria-haspopup and aria-expanded. */
  expanded?: boolean
  children: ReactNode
}

/**
 * Editor toolbar button. Every one has an accessible name and a tooltip, including undo and redo while unavailable.
 * It acts on click (so Enter and Space work from the keyboard); mouse-down is cancelled only to keep the editor's
 * selection.
 */
export function ToolbarButton({ label, shortcut, ariaLabel, onClick, active, disabled, text, expanded, children }: Props) {
  return (
    <Tooltip label={shortcut ? `${label} (${shortcut})` : label} side="bottom">
      <button
        type="button"
        aria-label={ariaLabel ?? label}
        aria-pressed={active === undefined || expanded !== undefined ? undefined : !!active}
        aria-haspopup={expanded === undefined ? undefined : 'menu'}
        aria-expanded={expanded}
        aria-disabled={disabled || undefined}
        onMouseDown={e => e.preventDefault()}
        onClick={() => { if (!disabled) onClick() }}
        className={cn(
          'flex items-center justify-center gap-1.5 h-9 rounded-lg transition-colors',
          text ? 'px-2 text-[12px] font-medium' : 'w-9',
          disabled
            ? 'cursor-not-allowed'
            : active
            ? 'bg-purple-tint text-purple-accent'
            : 'hover:bg-slate-100 hover:text-slate-800',
        )}
        style={{ color: disabled ? 'var(--text-disabled)' : active ? undefined : 'var(--text-secondary)' }}
      >
        {children}
        {text && <span>{text}</span>}
      </button>
    </Tooltip>
  )
}
