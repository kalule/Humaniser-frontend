import { useEffect, useState } from 'react'
import { researchApi } from '../../api/research'
import type { AlignmentStatus, ProposalAlignment } from '../../types/research'
import { ALIGNMENT_STATUS_LABEL, alignmentDetail, alignmentSummary } from '../../lib/proposalAlignment'

const STATUS_STYLE: Record<AlignmentStatus, { background: string; color: string }> = {
  Pass: { background: 'var(--color-green-tint, #ecfdf5)', color: 'var(--color-green-text, #047857)' },
  Review: { background: 'var(--color-amber-tint)', color: 'var(--color-amber-text)' },
  Fail: { background: 'var(--color-red-tint, #fef2f2)', color: 'var(--color-red-text, #b91c1c)' },
  Pending: { background: 'transparent', color: 'var(--text-secondary)' },
  NotApplicable: { background: 'transparent', color: 'var(--text-secondary)' },
}

/**
 * Stage C (2026-12-04): the proposal's alignment validators — problem ↔ questions, questions ↔ objectives, objectives ↔
 * methods, sample size ↔ sampling, data collection ↔ analysis plan, budget ↔ methods and timeline, overall coherence.
 * Read-only: each check is read from the same issue list as the panel around it. Renders nothing when unavailable.
 */
export function AlignmentChecks({ projectId, refreshKey }: { projectId: string; refreshKey?: unknown }) {
  const [alignment, setAlignment] = useState<ProposalAlignment | null>(null)

  useEffect(() => {
    let cancelled = false
    researchApi.getProposalAlignment(projectId)
      .then(a => { if (!cancelled) setAlignment(a) })
      .catch(() => { if (!cancelled) setAlignment(null) })
    return () => { cancelled = true }
  }, [projectId, refreshKey])

  if (!alignment || alignment.checks.length === 0) return null
  return (
    <div className="p-4 rounded-xl bg-white border border-slate-200 flex flex-col gap-2" data-testid="alignment-checks">
      <div>
        <h3 className="text-[14px] font-bold text-slate-800">Alignment checks</h3>
        <p className="text-[12px] text-slate-500">{alignmentSummary(alignment.checks)}</p>
      </div>
      <ul className="flex flex-col gap-1.5">
        {alignment.checks.map(check => {
          const detail = alignmentDetail(check)
          return (
            <li key={check.id} className="flex items-start gap-2 text-[13px]">
              <span className="text-[11px] font-semibold rounded-full px-2 py-px whitespace-nowrap shrink-0" style={STATUS_STYLE[check.status]}>
                {ALIGNMENT_STATUS_LABEL[check.status]}
              </span>
              <span className="min-w-0">
                <span className="text-slate-800">{check.name}</span>
                {detail && <span className="block text-[12px] text-slate-500">{detail}</span>}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
