import { useState } from 'react'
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
          <IssueGroups issues={issues} />
          <p className="mt-1">Fix the text, regenerate the section, or export anyway once you have checked them.</p>
        </Notice>
      )}
    </div>
  )
}

/** Plain names for the checker's issue types; anything new falls back to its type name split into words. */
const ISSUE_TYPE_LABELS: Record<string, string> = {
  UnverifiedEntity: 'Interventions not in the extracted data',
  EntityCountMismatch: 'Number of interventions stated',
  OutcomeCountExceedsIncluded: 'Study counts larger than the included set',
  FabricatedStatisticalSynthesis: 'Pooled results the review did not compute',
  CitationListCountMismatch: 'Counts that do not match their citations',
  UndisclosedIncompleteScreening: 'Incomplete screening not disclosed',
  LeakedProcessLanguage: 'Process or tool language in the text',
  PrismaArithmetic: 'PRISMA counts that do not add up',
  PrismaRestatementMismatch: 'PRISMA numbers restated differently',
  OutcomeCitationSetMismatch: 'Outcome citations that do not match the data',
  IncompleteStudyEnumeration: 'Study lists that leave studies out',
  OverstatedCompleteness: 'Claims of a complete search',
  StudyNotInIncludedSet: 'Citations to studies that are not included',
  CitationOnProcessStatement: 'Citations on statements about the review itself',
  StudyFactMismatch: 'Study counts or designs the data does not support',
  ClaimNotInCitedStudy: 'Figures or settings not in the cited study',
}

export function issueTypeLabel(type: string): string {
  return ISSUE_TYPE_LABELS[type] ?? type.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase())
}

/** How many issues of one type are listed before "Show all". */
export const ISSUES_SHOWN_PER_TYPE = 5

/**
 * J1: the issues grouped by type, the first few of each listed and the rest behind "Show all". One faulty check once produced
 * 80 near-identical warnings, and a flat list of them buried the few that mattered.
 */
function IssueGroups({ issues }: { issues: ManuscriptChecks['issues'] }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const groups = new Map<string, ManuscriptChecks['issues']>()
  for (const issue of issues) groups.set(issue.type, [...(groups.get(issue.type) ?? []), issue])

  return (
    <div className="mt-1 space-y-2">
      {[...groups].map(([type, items]) => {
        const open = expanded[type] ?? false
        const shown = open ? items : items.slice(0, ISSUES_SHOWN_PER_TYPE)
        return (
          <div key={type}>
            <p className="font-medium">{issueTypeLabel(type)} ({items.length})</p>
            <ul className="list-disc pl-5">
              {shown.map((i, k) => <li key={k}><strong>{sectionLabel(i.section)}</strong>: {i.detail}</li>)}
            </ul>
            {items.length > ISSUES_SHOWN_PER_TYPE && (
              <button type="button" className="mt-1 text-sm underline" onClick={() => setExpanded(e => ({ ...e, [type]: !open }))}>
                {open ? 'Show fewer' : `Show all ${items.length}`}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
