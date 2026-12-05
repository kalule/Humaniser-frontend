import type { AlignmentStatus, ProposalAlignmentCheck } from '../types/research'

/** Short label for a check's status, as the student reads it. */
export const ALIGNMENT_STATUS_LABEL: Record<AlignmentStatus, string> = {
  Pass: 'Aligned',
  Review: 'Check',
  Fail: 'Misaligned',
  Pending: 'Not written yet',
  NotApplicable: 'Not part of this design',
}

/** The one-line explanation shown under a check: its first finding, or what it is waiting for. */
export function alignmentDetail(check: ProposalAlignmentCheck): string | null {
  const open = check.findings.filter(f => !f.dismissed)
  if (open.length > 0) {
    const more = open.length > 1 ? ` (+${open.length - 1} more)` : ''
    return `${open[0].message}${more}`
  }
  if (check.status === 'Pending' && check.missingSections.length > 0)
    return `Waiting for ${check.missingSections.join(', ')}.`
  return null
}

/** Header line: "2 misaligned · 3 to check · 2 aligned". */
export function alignmentSummary(checks: ProposalAlignmentCheck[]): string {
  const count = (s: AlignmentStatus) => checks.filter(c => c.status === s).length
  const parts = [
    count('Fail') && `${count('Fail')} misaligned`,
    count('Review') && `${count('Review')} to check`,
    count('Pass') && `${count('Pass')} aligned`,
    count('Pending') && `${count('Pending')} not written yet`,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : 'No alignment checks apply yet'
}
