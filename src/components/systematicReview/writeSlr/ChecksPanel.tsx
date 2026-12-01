import { Loader2, RefreshCw } from 'lucide-react'
import { sectionLabel } from '../../../lib/writeSlrAids'
import type { ManuscriptChecks } from '../../../types/systematicReview'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'

/**
 * Everything that stands between the student and a clean export, in one place and before they press Export: the PRISMA counts that must
 * reconcile (no way round it), screening that has not finished (write it up anyway, with the gap disclosed), what changed in the review after
 * the manuscript was written (the tables refresh for free), and the consistency issues the export would stop on.
 */
export function ChecksPanel({ checks, staleReasons, hasManuscript, readinessOverride, refreshing, onWriteAnyway, onRefreshTables, onOpenPrisma, generating }: {
  checks: ManuscriptChecks | null
  staleReasons: string[]
  hasManuscript: boolean
  /** Readiness blockers the server returned when writing was refused (shown even before the checks load). */
  readinessOverride: { type: string; detail: string }[] | null
  refreshing: boolean
  generating: boolean
  onWriteAnyway: () => void
  onRefreshTables: () => void
  onOpenPrisma: () => void
}) {
  const blockers = readinessOverride ?? checks?.readinessBlockers ?? []
  const prisma = checks?.prismaIssues ?? []
  const issues = checks?.issues ?? []
  if (blockers.length === 0 && prisma.length === 0 && issues.length === 0 && staleReasons.length === 0) return null

  return (
    <div className="space-y-3">
      {prisma.length > 0 && (
        <Notice tone="warning" role="alert">
          <p className="font-medium">The PRISMA counts do not reconcile, so the manuscript cannot be written or exported yet.</p>
          <ul className="mt-1 list-disc pl-5">{prisma.map((m, i) => <li key={i}>{m}</li>)}</ul>
          <p className="mt-1">The Methods and Results state these numbers, so they have to be right first. This cannot be overridden.</p>
          <button type="button" className={btn.secondary + ' mt-2'} onClick={onOpenPrisma}>Open the PRISMA view</button>
        </Notice>
      )}

      {blockers.length > 0 && !hasManuscript && (
        <Notice tone="warning">
          <p className="font-medium">This review is not ready to write up yet.</p>
          <ul className="mt-1 list-disc pl-5">{blockers.map((b, i) => <li key={i}>{b.detail}</li>)}</ul>
          <p className="mt-1">Finish screening first: a manuscript written now would draw its conclusions from a partly examined set of records. If you write it up anyway, it states that in its Abstract, Methods and Results.</p>
          <button type="button" className={btn.secondary + ' mt-2'} disabled={generating} onClick={onWriteAnyway}>Write it up anyway</button>
        </Notice>
      )}

      {staleReasons.length > 0 && (
        <Notice tone="info">
          <p className="font-medium">The review has changed since this manuscript was written.</p>
          <ul className="mt-1 list-disc pl-5">{staleReasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
          <p className="mt-1">The tables can be rebuilt now for free. The written sections need a fresh draft to reflect the change, which costs credits and is yours to decide.</p>
          <button type="button" className={btn.secondary + ' mt-2'} disabled={refreshing} onClick={onRefreshTables}>
            {refreshing ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />} Refresh the tables (free)
          </button>
        </Notice>
      )}

      {issues.length > 0 && (
        <Notice tone="warning">
          <p className="font-medium">This manuscript does not reconcile with the review's own data.</p>
          <ul className="mt-1 list-disc pl-5">{issues.map((i, k) => <li key={k}><strong>{sectionLabel(i.section)}</strong>: {i.detail}</li>)}</ul>
          <p className="mt-1">Fix the text, regenerate the section, or export anyway once you have checked them.</p>
        </Notice>
      )}
    </div>
  )
}
