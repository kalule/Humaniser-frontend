import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { cn } from '../../lib/utils'

export interface MenuItem {
  key: string
  label: string
  icon?: ReactNode
  onSelect: () => void
  disabled?: boolean
  danger?: boolean
  /** A rule is drawn above this item. */
  separated?: boolean
  /** A short second line, e.g. why the item is disabled. */
  description?: string
}

/**
 * A "…" menu button with a real menu: Arrow keys move between items, Home/End jump, Enter or Space picks, Escape closes and puts focus back
 * on the button, and a click outside closes it. Items that cannot be used are shown disabled so the student sees the option exists.
 */
export function ActionMenu({ label, items, disabled }: { label: string; items: MenuItem[]; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const enabled = () => Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? [])
    enabled()[0]?.focus()
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const close = (refocus = true) => { setOpen(false); if (refocus) button.current?.focus() }
  const onKeyDown = (e: React.KeyboardEvent) => {
    const els = Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? [])
    const i = els.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length]?.focus() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus() }
    else if (e.key === 'Home') { e.preventDefault(); els[0]?.focus() }
    else if (e.key === 'End') { e.preventDefault(); els[els.length - 1]?.focus() }
    else if (e.key === 'Tab') setOpen(false)
  }

  return (
    <div ref={root} className="relative" onKeyDown={open ? onKeyDown : undefined}>
      <button
        ref={button} type="button" disabled={disabled} aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => { if (!open && e.key === 'ArrowDown') { e.preventDefault(); setOpen(true) } }}
        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-800 outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-purple-accent/40 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <MoreHorizontal size={16} aria-hidden />
      </button>
      {open ? (
        <div id={menuId} role="menu" aria-label={label} className="absolute right-0 z-30 mt-1 max-h-[calc(100vh-10rem)] min-w-[190px] max-w-[300px] overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {items.map(item => (
            <div key={item.key} role="none" className={cn(item.separated && 'mt-1 border-t border-slate-200 pt-1')}>
              <button
                type="button" role="menuitem" disabled={item.disabled} tabIndex={-1}
                onClick={() => { close(false); item.onSelect() }}
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] outline-none hover:bg-slate-100 focus-visible:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-500',
                  item.danger ? 'text-red-800' : 'text-slate-900',
                )}
              >
                {item.icon}
                {item.description
                  ? <span className="min-w-0"><span className="block">{item.label}</span><span className="block text-[12px] text-slate-600">{item.description}</span></span>
                  : item.label}
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
