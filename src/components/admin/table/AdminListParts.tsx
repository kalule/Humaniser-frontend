import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Check, Copy, X } from 'lucide-react'
import { cn, downloadBlob } from '../../../lib/utils'
import { resultRangeText, toCsv } from '../../../lib/adminTable'
import type { AdminColumn } from './AdminDataTable'

const CONTROL =
  'px-3 py-2 text-sm rounded-md bg-card border border-border text-text-main placeholder:text-muted focus:outline-none focus:border-primary focus-visible:ring-1 focus-visible:ring-primary'
const SMALL_BUTTON =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-card border border-border text-text-main hover:bg-white/5 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary'

// ─── Page header ──────────────────────────────────────────────────────────────

export function AdminListHeader({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <div>
      <h2 className="text-base font-semibold text-text-main">{title}</h2>
      {description && <p className="text-xs text-muted mt-0.5">{description}</p>}
    </div>
  )
}

// ─── Filter bar ───────────────────────────────────────────────────────────────

/** The row of filters above a list. "Clear filters" shows once any filter is set. */
export function AdminFilterBar({ children, activeCount, onClear }: { children: ReactNode; activeCount: number; onClear: () => void }) {
  return (
    <div role="group" aria-label="Filters" className="flex flex-wrap items-end gap-3">
      {children}
      {activeCount > 0 && (
        <button type="button" onClick={onClear} className={cn(SMALL_BUTTON, 'py-2')}>
          Clear filters
        </button>
      )}
    </div>
  )
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-[11px] font-medium text-muted uppercase tracking-wider">
        {label}
      </label>
      {children}
    </div>
  )
}

/**
 * A search box that searches on Enter (or the button), not per keystroke: every search is a server request.
 * Follows the URL, so back/forward and "Clear filters" update the box too.
 */
export function FilterSearch({ label, value, onSearch, placeholder }: { label: string; value: string; onSearch: (v: string) => void; placeholder?: string }) {
  const id = useId()
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSearch(draft.trim())
  }
  return (
    <form role="search" onSubmit={submit} className="flex items-end gap-2">
      <Field label={label} htmlFor={id}>
        <input id={id} type="search" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} className={cn(CONTROL, 'w-64')} />
      </Field>
      <button type="submit" className={cn(SMALL_BUTTON, 'py-2')}>
        Search
      </button>
    </form>
  )
}

export function FilterSelect({ label, value, onChange, options, allLabel }: {
  label: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  allLabel: string
}) {
  const id = useId()
  return (
    <Field label={label} htmlFor={id}>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={CONTROL}>
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  )
}

/** Two date inputs. Values are local days ("2026-12-02"); the page turns them into UTC bounds for the API. */
export function FilterDateRange({ label, from, to, onChange }: { label: string; from: string; to: string; onChange: (from: string, to: string) => void }) {
  const fromId = useId()
  const toId = useId()
  const invalid = from !== '' && to !== '' && from > to
  return (
    <fieldset className="flex items-end gap-2">
      <legend className="sr-only">{label}</legend>
      <Field label={`${label} from`} htmlFor={fromId}>
        <input id={fromId} type="date" value={from} max={to || undefined} onChange={(e) => onChange(e.target.value, to)} className={cn(CONTROL, '[color-scheme:dark]')} />
      </Field>
      <Field label="to" htmlFor={toId}>
        <input
          id={toId}
          type="date"
          value={to}
          min={from || undefined}
          onChange={(e) => onChange(from, e.target.value)}
          aria-invalid={invalid || undefined}
          className={cn(CONTROL, '[color-scheme:dark]', invalid && 'border-red-500')}
        />
      </Field>
      {invalid && <p className="text-xs text-red-400 pb-2.5">The end date is before the start date.</p>}
    </fieldset>
  )
}

/** A filter that is set from a row (one user, one admin) rather than picked from a list. */
export function FilterChip({ label, value, onRemove }: { label: string; value: ReactNode; onRemove: () => void }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-medium text-muted uppercase tracking-wider">{label}</span>
      <span className="inline-flex items-center gap-1 pl-3 pr-1 py-1 rounded-md text-sm bg-primary/15 border border-primary/40 text-text-main">
        {value}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${label.toLowerCase()} filter`}
          className="inline-flex h-7 w-7 items-center justify-center rounded text-muted hover:text-text-main hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </span>
    </div>
  )
}

// ─── Result count + export ────────────────────────────────────────────────────

/** "Showing 1–20 of 132 payments", announced politely when it changes. Uses the server's total. */
export function ResultCount({ page, pageSize, shown, total, noun, loading }: { page: number; pageSize: number; shown: number; total: number | undefined; noun: string; loading: boolean }) {
  return (
    <p role="status" aria-live="polite" className="text-xs text-muted tabular-nums">
      {loading || total === undefined ? `Loading ${noun}…` : resultRangeText(page, pageSize, shown, total, noun)}
    </p>
  )
}

/** Downloads the rows on screen. Labelled as "this page" because that is all it has: the API has no export yet. */
export function ExportPageCsv<T>({ columns, rows, filename }: { columns: AdminColumn<T>[]; rows: T[]; filename: string }) {
  const cols = columns.filter((c) => c.csv)
  const download = () => {
    const csv = toCsv(cols.map((c) => c.header), rows.map((r) => cols.map((c) => c.csv!(r))))
    downloadBlob(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }), filename)
  }
  return (
    <button type="button" onClick={download} disabled={rows.length === 0} className={SMALL_BUTTON} title="Only the rows on this page, with the current filters">
      Export this page (CSV)
    </button>
  )
}

/** The count line and the export button, on one row above the table. */
export function AdminListToolbar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-2">{children}</div>
}

// ─── Copy ─────────────────────────────────────────────────────────────────────

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? `${label} copied` : `Copy ${label.toLowerCase()}`}
      title={copied ? 'Copied' : `Copy ${label.toLowerCase()}`}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:text-text-main hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
    >
      {copied ? <Check size={13} aria-hidden="true" className="text-emerald-400" /> : <Copy size={13} aria-hidden="true" />}
    </button>
  )
}

// ─── Detail drawer ────────────────────────────────────────────────────────────

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * A read-only details panel on the right (full width on a phone). Focus moves into it, Tab stays inside it, Escape or
 * the close button closes it, and focus goes back to whatever opened it (usually the row).
 */
export function AdminDetailDrawer({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const titleId = useId()

  useEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    panel.current?.querySelector<HTMLElement>('[data-drawer-close]')?.focus()
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeRef.current()
        return
      }
      if (e.key !== 'Tab' || !panel.current) return
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || !panel.current.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || !panel.current.contains(active))) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      opener?.focus?.()
    }
  }, [open])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <aside
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex h-full w-full flex-col bg-card border-l border-border shadow-2xl sm:w-[440px]"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 id={titleId} className="text-sm font-semibold text-text-main truncate">
            {title}
          </h2>
          <button
            type="button"
            data-drawer-close
            onClick={onClose}
            aria-label="Close details"
            title="Close (Esc)"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:text-text-main hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </aside>
    </div>
  )
}

/** Label/value pairs for the drawer. An empty value shows a dash, so a missing field is visible rather than skipped. */
export function DetailList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="divide-y divide-border/60">
      {items.map((it) => (
        <div key={it.label} className="grid grid-cols-[8.5rem_1fr] gap-3 py-2.5">
          <dt className="text-xs text-muted">{it.label}</dt>
          <dd className="text-sm text-text-main break-words min-w-0">{it.value === null || it.value === undefined || it.value === '' ? '—' : it.value}</dd>
        </div>
      ))}
    </dl>
  )
}
