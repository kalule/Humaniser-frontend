import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Loader2, MoreHorizontal } from 'lucide-react'
import { cn } from '../../lib/utils'
import type { TocItem } from '../../lib/deepResearchResultsView'
import { ClampedTitle } from './deepResearchParts'

const outlineBtn = 'inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-[13px] font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent focus-visible:ring-offset-1 disabled:opacity-60'
const filledBtn = 'inline-flex min-h-10 items-center gap-2 rounded-xl bg-purple-accent px-4 text-[13px] font-semibold text-white shadow-sm hover:bg-purple-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent focus-visible:ring-offset-2 disabled:opacity-60'

export interface MenuItem { id: string; label: string; onSelect: () => void; disabled?: boolean; title?: string; busy?: boolean }

/** A small menu button: opens a list, closes on Esc, on a click outside, or after a choice. Arrow keys move through the items. */
export function Menu({ label, items, icon, className }: { label: string; items: MenuItem[]; icon?: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus()
    const onDoc = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); trigger.current?.focus() }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      const els = Array.from(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])
      if (els.length === 0) return
      e.preventDefault()
      const i = els.indexOf(document.activeElement as HTMLElement)
      els[(i + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length].focus()
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey) }
  }, [open])

  if (items.length === 0) return null
  return (
    <div ref={root} className={cn('relative', className)}>
      <button ref={trigger} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen(v => !v)} className={outlineBtn}>
        {icon}{label}<ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <ul id={menuId} role="menu" aria-label={label} className="absolute right-0 z-30 mt-1 min-w-[15rem] rounded-xl border border-slate-200 bg-white py-1 shadow-lg xl:left-auto">
          {items.map(it => (
            <li key={it.id} role="none">
              <button type="button" role="menuitem" disabled={it.disabled || it.busy} title={it.title}
                onClick={() => { setOpen(false); it.onSelect() }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-slate-800 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none disabled:text-slate-500">
                {it.busy && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}{it.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export interface PrimaryAction { label: string; onClick: () => void; disabled?: boolean; busy?: boolean; title?: string; icon?: ReactNode }

/** The header: the question, one quiet meta line, ONE status label, ONE filled button, then Sources and More. */
export function ResultsHeader({ question, meta, status, strengthLine, primary, priceNote, sourcesCount, onOpenSources, menuItems, toc, onJump }: {
  question: string; meta: string; status: { label: string; tone: 'neutral' | 'warning' | 'danger' }; strengthLine: string | null
  primary: PrimaryAction | null; priceNote?: string | null; sourcesCount: number; onOpenSources: (opener: HTMLElement | null) => void
  menuItems: MenuItem[]; toc: TocItem[]; onJump: (id: string) => void
}) {
  return (
    <header>
      <ClampedTitle text={question} />
      <p className="mt-1.5 text-[13px] text-slate-600" data-testid="meta-line">{meta}</p>
      <p className="mt-1 text-[14px]" data-testid="status-label">
        <span className={cn('font-semibold', status.tone === 'danger' ? 'text-red-800' : status.tone === 'warning' ? 'text-amber-800' : 'text-slate-900')}>{status.label}</span>
        {strengthLine && <span className="text-slate-600"> &middot; {strengthLine}</span>}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {primary && (
          <button type="button" data-primary="true" className={filledBtn} onClick={primary.onClick} disabled={primary.disabled || primary.busy} title={primary.title}>
            {primary.busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : primary.icon}{primary.label}
          </button>
        )}
        <button type="button" className={outlineBtn} onClick={e => onOpenSources(e.currentTarget)}>Sources ({sourcesCount})</button>
        <Menu label="More" icon={<MoreHorizontal size={14} aria-hidden="true" />} items={menuItems} />
        <Menu label="Jump to" className="xl:hidden" items={toc.map(t => ({ id: t.id, label: t.label, onSelect: () => onJump(t.id) }))} />
      </div>
      {priceNote && <p className="mt-2 text-[12px] text-slate-600" data-testid="follow-up-price">{priceNote}</p>}
    </header>
  )
}

/** The slim table of contents beside the column on wide screens. */
export function TocNav({ items, currentId, onJump }: { items: TocItem[]; currentId: string | null; onJump: (id: string) => void }) {
  if (items.length < 2) return null
  return (
    <nav aria-label="On this page" className="sticky top-6 hidden self-start xl:block">
      <ol className="space-y-0.5 border-l border-slate-200">
        {items.map(o => (
          <li key={o.id}>
            <button type="button" onClick={() => onJump(o.id)} aria-current={currentId === o.id ? 'location' : undefined}
              className={cn('-ml-px block w-full border-l-2 py-1 pl-3 pr-2 text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
                currentId === o.id ? 'border-purple-accent font-semibold text-slate-900' : 'border-transparent text-slate-600 hover:text-slate-900')}>
              {o.label}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}
