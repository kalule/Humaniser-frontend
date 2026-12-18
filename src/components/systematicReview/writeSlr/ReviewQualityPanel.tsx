import { useCallback, useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CheckCircle2, CircleDashed, Loader2, XCircle } from 'lucide-react'
import { reviewQualityApi } from '../../../api/reviewQuality'
import type { AcceptanceStatus, ReviewQuality, VerificationItem, VerificationStatus } from '../../../types/reviewQuality'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'

const tableClass =
  'prose prose-sm max-w-none overflow-x-auto text-[13px] text-slate-900 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-200 ' +
  '[&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-50 [&_th]:px-2 [&_th]:py-1 [&_th]:text-left'

const statusIcon: Record<AcceptanceStatus, JSX.Element> = {
  Pass: <CheckCircle2 size={15} className="text-emerald-600" aria-hidden />,
  Fail: <XCircle size={15} className="text-red-600" aria-hidden />,
  Pending: <CircleDashed size={15} className="text-amber-600" aria-hidden />,
}

const stageName = (s: string) => (s === 'TitleAbstract' ? 'Title and abstract' : s === 'FullText' ? 'Full text' : s)
const pct = (v: number | null) => (v === null ? 'pending' : `${Math.round(v * 100)}%`)

/** The verification status in words: recall and precision stay "pending" until every sampled record has a person's label. */
export function verificationLine(v: VerificationStatus): string {
  if (v.sampleSize === 0) return 'No verification sample has been drawn yet (it is drawn when the second screener runs).'
  if (v.pending) return `${v.labelled} of ${v.sampleSize} sampled records labelled. Recall and precision are pending until all are labelled.`
  return `Recall ${pct(v.recall)}, precision ${pct(v.precision)} on ${v.sampleSize} records labelled by a person.`
}

/**
 * Reviewer fixes, in one panel under the manuscript: the nine acceptance checks (failures listed, not hidden), agreement between the two
 * independent screeners with Cohen's kappa, the human verification sample (labelled here, without the models' decisions), each study's
 * text used, appraisal tool and flags, and the direction-of-effect and Summary of Findings tables.
 */
export function ReviewQualityPanel({ reviewId, refreshKey }: { reviewId: string; refreshKey?: unknown }) {
  const [data, setData] = useState<ReviewQuality | null>(null)
  const [error, setError] = useState(false)
  const [sample, setSample] = useState<VerificationItem[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    try { setData(await reviewQualityApi.get(reviewId)); setError(false) } catch { setError(true) }
  }, [reviewId])

  useEffect(() => { void load() }, [load, refreshKey])

  const openSample = async () => {
    try { setSample(await reviewQualityApi.sample(reviewId)) } catch { setSample([]) }
  }

  const label = async (item: VerificationItem, include: boolean) => {
    setBusy(item.paperId + item.stage)
    try {
      const v = await reviewQualityApi.label(reviewId, item.paperId, item.stage, include)
      setSample(s => s?.map(x => (x.paperId === item.paperId && x.stage === item.stage ? { ...x, humanInclude: include } : x)) ?? null)
      setData(d => (d ? { ...d, verification: v } : d))
    } finally { setBusy(null) }
  }

  if (error) return null
  if (!data) return null

  const failed = data.acceptance.filter(c => c.status === 'Fail').length
  const passed = data.acceptance.filter(c => c.status === 'Pass').length
  const pending = data.acceptance.filter(c => c.status === 'Pending').length

  return (
    <section aria-labelledby="sr-quality" className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <div>
        <h3 id="sr-quality" className="text-[15px] font-semibold text-slate-900">Review quality checks</h3>
        <p className="mt-0.5 text-[13px] text-slate-700">
          {passed} passed, {failed} failed, {pending} pending.
          {data.protocolVersion !== null && ` Protocol version ${data.protocolVersion}, frozen ${new Date(data.protocolFrozenAt ?? '').toLocaleDateString()} (SHA-256 ${data.protocolSha256?.slice(0, 12)}).`}
        </p>
      </div>

      <ul className="space-y-1.5" aria-label="Acceptance checks">
        {data.acceptance.map(c => (
          <li key={c.id} className="flex gap-2 text-[13px]">
            <span className="mt-0.5 shrink-0">{statusIcon[c.status]}</span>
            <span><span className="font-medium text-slate-900">{c.name}</span> <span className="sr-only">{c.status}</span>
              <span className="text-slate-700"> — {c.detail}</span></span>
          </li>
        ))}
      </ul>

      <div>
        <h4 className="text-[14px] font-semibold text-slate-900">Two independent screeners</h4>
        {data.agreement.length === 0 ? (
          <p className="text-[13px] text-slate-700">The second screener has not run yet.</p>
        ) : (
          <table className="mt-1 w-full border-collapse text-[13px]">
            <thead><tr className="text-left text-slate-700"><th className="py-1 pr-2">Stage</th><th className="pr-2">Records</th><th className="pr-2">Agreement</th><th className="pr-2">Cohen's κ</th><th>Adjudicated</th></tr></thead>
            <tbody>
              {data.agreement.map(a => (
                <tr key={a.stage} className="border-t border-slate-100">
                  <td className="py-1 pr-2">{stageName(a.stage)}</td>
                  <td className="pr-2">{a.records}</td>
                  <td className="pr-2">{a.percentAgreement.toFixed(1)}%</td>
                  <td className="pr-2">{a.kappa === null ? 'undefined' : a.kappa.toFixed(2)} ({a.kappaLabel})</td>
                  <td>{a.adjudicated} ({a.changedByAdjudication} changed)</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div>
        <h4 className="text-[14px] font-semibold text-slate-900">Human verification sample</h4>
        <p className="text-[13px] text-slate-700">{verificationLine(data.verification)}</p>
        {data.verification.sampleSize > 0 && sample === null && (
          <button type="button" className={btn.secondary + ' mt-2'} onClick={() => void openSample()}>Label the sample</button>
        )}
        {sample !== null && (
          <ul className="mt-2 space-y-2" aria-label="Verification sample">
            {sample.map(item => (
              <li key={item.paperId + item.stage} className="rounded-lg border border-slate-200 p-2 text-[13px]">
                <p className="font-medium text-slate-900">{item.title} <span className="font-normal text-slate-600">· {stageName(item.stage)}</span></p>
                {item.abstract && <p className="mt-1 line-clamp-4 text-slate-700">{item.abstract}</p>}
                <div className="mt-1.5 flex items-center gap-2">
                  {busy === item.paperId + item.stage && <Loader2 size={14} className="animate-spin" aria-hidden />}
                  <button type="button" aria-pressed={item.humanInclude === true} className={item.humanInclude === true ? btn.primary : btn.secondary}
                    disabled={busy !== null} onClick={() => void label(item, true)}>Include</button>
                  <button type="button" aria-pressed={item.humanInclude === false} className={item.humanInclude === false ? btn.primary : btn.secondary}
                    disabled={busy !== null} onClick={() => void label(item, false)}>Exclude</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {data.studies.length > 0 && (
        <div>
          <h4 className="text-[14px] font-semibold text-slate-900">Included studies: text used, tool and flags</h4>
          <div className="overflow-x-auto">
            <table className="mt-1 w-full border-collapse text-[13px]">
              <thead><tr className="text-left text-slate-700"><th className="py-1 pr-2">Study</th><th className="pr-2">Text used</th><th className="pr-2">Tool</th><th className="pr-2">Risk of bias</th><th>Flags</th></tr></thead>
              <tbody>
                {data.studies.map(s => (
                  <tr key={s.paperId} className="border-t border-slate-100 align-top">
                    <td className="py-1 pr-2">{s.title}{s.sourceType && <span className="text-slate-600"> · {s.sourceType}</span>}</td>
                    <td className="pr-2">{s.textUsed}</td>
                    <td className="pr-2">{s.appraisalTool ?? '—'}</td>
                    <td className="pr-2">{s.overallRiskOfBias ?? '—'}</td>
                    <td>{[s.journalListFlag, s.possibleOverlapWith && `may share a sample with "${s.possibleOverlapWith}"`, s.eligibilityPassed === false && 'fails the eligibility check']
                      .filter(Boolean).join('; ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data.synthesisMarkdown ? (
        <div className="space-y-3">
          <h4 className="text-[14px] font-semibold text-slate-900">Direction of effect and Summary of Findings</h4>
          <div className={tableClass}><ReactMarkdown remarkPlugins={[remarkGfm]}>{data.synthesisMarkdown}</ReactMarkdown></div>
          <div className={tableClass}><ReactMarkdown remarkPlugins={[remarkGfm]}>{data.summaryOfFindingsMarkdown}</ReactMarkdown></div>
        </div>
      ) : (
        <Notice tone="info">No outcome has verified direction-of-effect data yet, so the direction and Summary of Findings tables are not built.</Notice>
      )}
    </section>
  )
}
