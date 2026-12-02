import type { ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Badge } from '../../ui/Badge'
import { emailStatusLabel, emailStatusTone } from '../../../api/adminEmail'
import type { StatSection } from '../../../api/admin'
import { cn } from '../../../lib/utils'

export const fieldCls =
  'w-full px-3 py-2 text-sm rounded-md bg-dark border border-border text-text-main placeholder:text-slate-500 focus:outline-none focus:border-primary disabled:opacity-50'
export const selectCls =
  'px-3 py-2 text-sm rounded-md bg-card border border-border text-text-main focus:outline-none focus:border-primary disabled:opacity-50'
export const labelCls = 'block text-xs font-medium text-slate-300 mb-1.5'
export const thCls = 'text-left px-4 py-3 text-xs font-medium text-muted uppercase tracking-wider whitespace-nowrap'
export const primaryBtnCls =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-md bg-primary text-white hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed'
export const secondaryBtnCls =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm rounded-md border border-border text-slate-200 hover:bg-white/5 disabled:opacity-50 disabled:cursor-not-allowed'
export const smallBtnCls =
  'inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-text-main hover:bg-white/5 disabled:opacity-50 disabled:cursor-not-allowed'

/** Backend timestamps are UTC; one without an offset is read as UTC rather than local time. */
export function parseUtc(iso: string): Date {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`)
}

export function localDateTime(iso: string): string {
  return parseUtc(iso).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** "3 min ago", "2 days ago". Admin-only, so English and coarse is fine. */
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - parseUtc(iso).getTime()) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return `${d} day${d === 1 ? '' : 's'} ago`
}

/** Local time, with the UTC time in the tooltip. */
export function When({ iso, empty = '—', className }: { iso: string | null | undefined; empty?: string; className?: string }) {
  if (!iso) return <span className={className}>{empty}</span>
  const d = parseUtc(iso)
  return (
    <time dateTime={d.toISOString()} title={`${d.toUTCString().replace('GMT', 'UTC')}`} className={className}>
      {localDateTime(iso)}
    </time>
  )
}

export function EmailStatusBadge({ status }: { status: string }) {
  return <Badge variant={emailStatusTone(status)}>{emailStatusLabel(status)}</Badge>
}

/** A section's data when it loaded; null while loading, when the request failed, or when that section errored. */
export function sectionData<T>(section: StatSection<T> | undefined): T | null {
  return section?.status === 'ok' ? section.data : null
}

export function sectionError(section: StatSection<unknown> | undefined): string | null {
  return section?.status === 'error' ? section.error ?? 'Could not load.' : null
}

export function ErrorLine({ message, onRetry, className }: { message: string; onRetry?: () => void; className?: string }) {
  return (
    <p role="alert" className={cn('flex flex-wrap items-center gap-1.5 text-sm text-red-300', className)}>
      <AlertTriangle size={14} className="shrink-0" /> {message}
      {onRetry && (
        <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2">
          Retry
        </button>
      )}
    </p>
  )
}

export function Panel({ title, description, actions, children, className }: {
  title: string
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('rounded-lg border border-border bg-card p-5', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-text-main">{title}</h2>
          {description && <p className="text-xs text-slate-400 mt-0.5">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  )
}

export function SkeletonRows({ rows, cols }: { rows: number; cols: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <tr key={i} className="border-b border-border/50">
          {Array.from({ length: cols }).map((_, j) => (
            <td key={j} className="px-4 py-3">
              <div className="h-3 bg-white/10 rounded-full animate-pulse" style={{ width: `${50 + ((j * 8) % 40)}%` }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  )
}

export function EmptyRow({ cols, children }: { cols: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} className="text-center py-10 text-sm text-muted">
        {children}
      </td>
    </tr>
  )
}

export function CharCount({ value, max }: { value: string; max: number }) {
  const over = value.length > max
  return (
    <span className={cn('text-xs tabular-nums', over ? 'text-red-300' : 'text-slate-500')}>
      {value.length.toLocaleString()} / {max.toLocaleString()}
    </span>
  )
}
