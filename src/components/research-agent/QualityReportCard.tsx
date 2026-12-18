import { useEffect, useState } from 'react'
import { Award, Gauge, Wrench } from 'lucide-react'
import {
  getQualityReport,
  getUniversityAssessment,
  runTargetedProposalRepair,
  type ProposalQualityReport,
  type TargetedProposalRepairResult,
  type UniversityProposalAssessment,
  type UnsupportedClaim,
} from '../../api/qualityReport'
import { researchApi } from '../../api/research'
import { useResearchStore } from '../../store/researchStore'
import { issueLabel } from './FixIssuesPanel'

/**
 * PR 11 (2026-11-25): the quality report shown before export. A rubric-style estimate from the automatic checks (no model
 * call) with the checks that failed; it says plainly that it is an estimate and how well it agreed with marked proposals.
 */
/** `compact`: one column and no outer margin, for the Document view's narrow Agent panel. */
export function QualityReportCard({ projectId, refreshKey, compact = false }: { projectId: string; refreshKey?: unknown; compact?: boolean }) {
  const [report, setReport] = useState<ProposalQualityReport | null>(null)
  const [uniAssessment, setUniAssessment] = useState<UniversityProposalAssessment | null>(null)
  const [repairResult, setRepairResult] = useState<TargetedProposalRepairResult | null>(null)
  const [repairing, setRepairing] = useState(false)
  const [uniOpen, setUniOpen] = useState(false)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const [tick, setTick] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [claimError, setClaimError] = useState<string | null>(null)

  const runTargetedRepair = async () => {
    setRepairing(true)
    setClaimError(null)
    try {
      const res = await runTargetedProposalRepair(projectId, undefined, true)
      setRepairResult(res)
      setUniAssessment(res.afterAssessment)
      void useResearchStore.getState().loadSections(projectId).catch(() => {})
      setTick(t => t + 1)
    } catch {
      setClaimError('Targeted repair could not be completed right now.')
    } finally {
      setRepairing(false)
    }
  }

  // Remove the claim (always possible, no model call) or dismiss it (only after a full-text check), then re-score.
  const clear = async (c: UnsupportedClaim, how: 'remove' | 'dismiss') => {
    setBusy(c.flagId)
    setClaimError(null)
    try {
      if (how === 'remove') await researchApi.removeCitationClaim(projectId, c.flagId)
      else await researchApi.dismissCitationFlag(projectId, c.flagId, 'Checked against the full text: the source supports this claim.')
      if (how === 'remove') void useResearchStore.getState().loadSections(projectId).catch(() => {})
      setTick(t => t + 1)
    } catch (err) {
      const message = typeof err === 'object' && err !== null && 'message' in err ? String((err as { message?: unknown }).message) : ''
      setClaimError(message || 'That claim could not be cleared; the section may have changed.')
    } finally {
      setBusy(null)
    }
  }

  useEffect(() => {
    let live = true
    setFailed(false)
    getQualityReport(projectId).then(r => { if (live) setReport(r) }).catch(() => { if (live) setFailed(true) })
    getUniversityAssessment(projectId).then(u => { if (live) setUniAssessment(u) }).catch(() => {})
    return () => { live = false }
  }, [projectId, refreshKey, tick])

  if (failed || !report) return null
  const blocking = report.failedChecks.filter(i => i.severity === 'Blocking').length
  const warnings = report.failedChecks.length - blocking

  return (
    <section aria-label="Quality report" className={`${compact ? '' : 'mb-6 '}rounded-xl border border-slate-200 bg-white p-4`}>
      <div className="flex items-start gap-3">
        <Gauge size={18} className="text-slate-500 mt-0.5 shrink-0" aria-hidden="true" />
        <div className="flex-1">
          <div className="flex items-baseline gap-2">
            <span className="text-[13px] font-semibold text-slate-800">Quality estimate</span>
            <span className="text-[20px] font-bold text-slate-900" data-testid="quality-total">{report.total}</span>
            <span className="text-[12px] text-slate-500">/ 100</span>
            {report.uncappedTotal != null && report.uncappedTotal !== report.total && (
              <span className="text-[12px] text-slate-500" data-testid="quality-uncapped">(before the cap: {report.uncappedTotal})</span>
            )}
          </div>
          <p className="m-0 text-[11.5px] text-slate-500 leading-relaxed">{report.calibration.note}</p>
        </div>
      </div>
      {report.criticalFailures && report.criticalFailures.length > 0 && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-[12px] text-red-900" data-testid="quality-critical">
          {report.capReason && <p className="m-0 mb-1.5 leading-relaxed">{report.capReason}</p>}
          <ul className="m-0 pl-4 list-disc">
            {report.criticalFailures.map(f => (
              <li key={f.id}>{f.condition}{f.sections.length > 0 ? ` (${f.sections.join(', ')})` : ''}</li>
            ))}
          </ul>
          {report.unsupportedClaims && report.unsupportedClaims.length > 0 && (
            <div className="mt-2" data-testid="quality-unsupported-claims">
              <p className="m-0 mb-1 font-semibold">Claims the cited source may not support</p>
              <ul className="m-0 p-0 list-none flex flex-col gap-1.5">
                {report.unsupportedClaims.map(c => (
                  <li key={c.flagId} className="rounded-md bg-white/70 p-2 text-red-950">
                    <span className="font-medium">{c.sectionCode}</span> · “{c.claim}” <span className="text-red-800">{c.citation}</span>
                    {c.reason && <span className="block text-[11.5px] text-red-800/90 mt-0.5">{c.reason}</span>}
                    <span className="flex gap-3 mt-1">
                      <button type="button" disabled={busy !== null} onClick={() => void clear(c, 'remove')}
                        className="font-medium underline underline-offset-2 disabled:opacity-50">Remove claim</button>
                      {c.canDismiss
                        ? <button type="button" disabled={busy !== null} onClick={() => void clear(c, 'dismiss')}
                            className="font-medium underline underline-offset-2 disabled:opacity-50">The source supports it</button>
                        : <span className="text-[11.5px] text-red-800/80">Checked against the abstract only: remove it, or rewrite the sentence.</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {claimError && <p role="alert" className="m-0 mt-1.5 text-red-700">{claimError}</p>}
            </div>
          )}
        </div>
      )}
      <ul className={`mt-3 grid grid-cols-1 ${compact ? '' : 'sm:grid-cols-2 '}gap-x-6 gap-y-1.5 list-none p-0 m-0`}>
        {report.criteria.map(c => (
          <li key={c.id} className="text-[12px] text-slate-700">
            <div className="flex justify-between"><span>{c.label}</span><span className="tabular-nums">{c.score} / {c.max}</span></div>
            <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${Math.round((c.score / c.max) * 100)}%`, background: c.score / c.max >= 0.7 ? '#059669' : c.score / c.max >= 0.5 ? '#d97706' : '#dc2626' }} />
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-3 text-[12px] text-slate-600">
        {report.failedChecks.length === 0
          ? 'No automatic check failed.'
          : <>{blocking} blocking and {warnings} to review{report.dismissedCount > 0 ? `, ${report.dismissedCount} dismissed` : ''}.{' '}
              <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
                className="font-medium text-slate-700 underline underline-offset-2">{open ? 'Hide failed checks' : 'Show failed checks'}</button></>}
      </div>
      {open && (
        <ul className="mt-2 max-h-64 overflow-y-auto list-none p-0 m-0 flex flex-col gap-1" aria-label="Failed checks">
          {report.failedChecks.map((i, n) => (
            <li key={`${i.type}-${i.sectionKey}-${n}`} className="text-[12px] text-slate-600">
              <span className={i.severity === 'Blocking' ? 'font-semibold text-red-700' : 'font-semibold text-amber-700'}>{i.severity === 'Blocking' ? 'Blocking' : 'Review'}</span>
              {' · '}<span className="font-medium text-slate-700">{issueLabel(i.type)}</span> · {i.sectionKey} · {i.message}
            </li>
          ))}
        </ul>
      )}
      {uniAssessment && (
        <div className="mt-4 pt-3 border-t border-slate-200" data-testid="university-assessment">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award size={16} className="text-indigo-600 shrink-0" aria-hidden="true" />
              <span className="text-[13px] font-semibold text-slate-800">University Rubric</span>
              <span className="text-[16px] font-bold text-slate-900 tabular-nums">{uniAssessment.finalScore} / {uniAssessment.maxScore}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${uniAssessment.meetsTarget80 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
                {uniAssessment.band}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={repairing}
                onClick={() => void runTargetedRepair()}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11.5px] font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                <Wrench size={12} aria-hidden="true" />
                {repairing ? 'Repairing…' : 'Targeted repair & re-score'}
              </button>
              <button
                type="button"
                onClick={() => setUniOpen(v => !v)}
                aria-expanded={uniOpen}
                className="text-[11.5px] font-medium text-slate-700 underline underline-offset-2"
              >
                {uniOpen ? 'Hide 10 criteria' : 'Show 10 criteria'}
              </button>
            </div>
          </div>
          {repairResult && (
            <p className="m-0 mt-1.5 text-[11.5px] text-emerald-700">
              Targeted repair applied ({repairResult.repairedCount} fix{repairResult.repairedCount === 1 ? '' : 'es'}, approved design preserved):{' '}
              <strong>{repairResult.beforeScore}</strong> → <strong>{repairResult.afterScore}</strong> ({repairResult.scoreDelta >= 0 ? `+${repairResult.scoreDelta}` : repairResult.scoreDelta}).
            </p>
          )}
          {uniOpen && (
            <ul className={`mt-2.5 grid grid-cols-1 ${compact ? '' : 'sm:grid-cols-2 '}gap-x-6 gap-y-2 list-none p-0 m-0`}>
              {uniAssessment.criteria.map(c => (
                <li key={c.id} className="text-[11.5px] text-slate-700">
                  <div className="flex justify-between font-medium">
                    <span>{c.name}</span>
                    <span className="tabular-nums">{c.score} / {c.maxScore}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden my-1" aria-hidden="true">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.round((c.score / c.maxScore) * 100)}%`,
                        background: c.score / c.maxScore >= 0.8 ? '#059669' : c.score / c.maxScore >= 0.6 ? '#d97706' : '#dc2626',
                      }}
                    />
                  </div>
                  <p className="m-0 text-[11px] text-slate-500">{c.evidence}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
