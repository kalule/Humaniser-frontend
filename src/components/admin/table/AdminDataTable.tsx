import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { cn } from '../../../lib/utils'
import { apiErrorMessage } from '../../../lib/deepResearch'

export interface AdminColumn<T> {
  id: string
  header: string
  cell: (row: T) => ReactNode
  align?: 'left' | 'right' | 'center'
  /** Right-aligned with tabular numerals, so digits line up down the column. */
  numeric?: boolean
  /** Value written to the CSV export. Omit to leave the column out of the export. */
  csv?: (row: T) => string | number | boolean | null | undefined
  /** Header is read by screen readers but not shown (an actions column, say). */
  hideHeader?: boolean
  /** Only in the CSV export, not shown in the table (e.g. currency as its own column). */
  csvOnly?: boolean
  className?: string
}

interface AdminDataTableProps<T> {
  /** Names the table for screen readers. */
  caption: string
  columns: AdminColumn<T>[]
  rows: T[] | undefined
  rowKey: (row: T) => string
  /** First load: nothing to show yet. */
  isLoading: boolean
  /** A refetch is under way while the previous page stays on screen. */
  isFetching?: boolean
  error?: unknown
  onRetry?: () => void
  /** What the list holds, for the error text: "payments". */
  noun: string
  emptyMessage: ReactNode
  skeletonRows?: number
  /** Opens the row's details. Rows become focusable, and Enter or Space opens them. */
  onRowOpen?: (row: NoInfer<T>) => void
  /** Extra classes for a row, e.g. to tint a row that needs attention. */
  rowClassName?: (row: T) => string | undefined
}

const INTERACTIVE = 'a, button, input, select, textarea, label, [role="button"]'

function alignClass(col: { align?: 'left' | 'right' | 'center'; numeric?: boolean }): string {
  const a = col.align ?? (col.numeric ? 'right' : 'left')
  return a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left'
}

/**
 * The one table behind every admin list: real table semantics (caption, column headers), a sticky header inside its
 * own scroll box, horizontal scroll on narrow screens, and the loading, empty and error states. It does not sort or
 * search: the rows are one server page, so doing either here would give wrong answers.
 */
export function AdminDataTable<T>({
  caption, columns: allColumns, rows, rowKey, isLoading, isFetching = false, error, onRetry, noun, emptyMessage, skeletonRows = 8, onRowOpen, rowClassName,
}: AdminDataTableProps<T>) {
  const columns = allColumns.filter((c) => !c.csvOnly)
  const hasError = error !== undefined && error !== null && !isLoading
  const items = rows ?? []

  const open = (row: T) => onRowOpen?.(row)
  const onRowClick = (e: MouseEvent<HTMLTableRowElement>, row: T) => {
    // A click on a link, copy button or other control inside the row does that control's job, not the row's.
    if ((e.target as HTMLElement).closest(INTERACTIVE)) return
    open(row)
  }
  const onRowKey = (e: KeyboardEvent<HTMLTableRowElement>, row: T) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      open(row)
    }
  }

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="overflow-auto max-h-[70vh]" aria-busy={isLoading || isFetching}>
        <table className={cn('w-full border-separate border-spacing-0', isFetching && !isLoading && 'opacity-60 transition-opacity')}>
          <caption className="sr-only">
            {caption}
            {onRowOpen ? '. Select a row to see its details.' : ''}
          </caption>
          <thead>
            <tr>
              {columns.map((col) => (
                <th
                  key={col.id}
                  scope="col"
                  className={cn(
                    'sticky top-0 z-10 bg-card px-4 py-3 text-xs font-medium text-muted uppercase tracking-wider whitespace-nowrap border-b border-border',
                    alignClass(col),
                  )}
                >
                  {col.hideHeader ? <span className="sr-only">{col.header}</span> : col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array.from({ length: skeletonRows }).map((_, i) => (
                <tr key={i} data-testid="admin-table-skeleton">
                  {columns.map((col, j) => (
                    <td key={col.id} className="px-4 py-3 border-b border-border/50">
                      <div className="h-3 bg-white/10 rounded-full animate-pulse" style={{ width: `${50 + ((j * 8) % 40)}%` }} />
                    </td>
                  ))}
                </tr>
              ))
            ) : hasError ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center">
                  <div role="alert" className="space-y-3">
                    <p className="text-sm text-text-main">Could not load {noun}.</p>
                    <p className="text-xs text-muted">{apiErrorMessage(error, 'The server did not answer. Check that the API is running.')}</p>
                    {onRetry && (
                      <button
                        type="button"
                        onClick={onRetry}
                        className="px-3 py-1.5 rounded-md text-xs font-medium bg-card border border-border text-text-main hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        Try again
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-sm text-muted">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              items.map((row) => (
                <tr
                  key={rowKey(row)}
                  tabIndex={onRowOpen ? 0 : undefined}
                  onClick={onRowOpen ? (e) => onRowClick(e, row) : undefined}
                  onKeyDown={onRowOpen ? (e) => onRowKey(e, row) : undefined}
                  className={cn(
                    'group',
                    onRowOpen && 'cursor-pointer hover:bg-white/[0.03] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
                    rowClassName?.(row),
                  )}
                >
                  {columns.map((col) => (
                    <td
                      key={col.id}
                      className={cn(
                        'px-4 py-3 text-sm align-top border-b border-border/50 group-last:border-b-0',
                        alignClass(col),
                        col.numeric && 'tabular-nums whitespace-nowrap',
                        col.className,
                      )}
                    >
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
