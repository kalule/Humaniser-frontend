import { useState } from 'react'
import { ChevronDown, ChevronRight, ClipboardCheck } from 'lucide-react'
import type { SlrExaminerAssessment } from '../../../types/systematicReview'

export function ExaminerAssessmentCard({ assessment }: { assessment: SlrExaminerAssessment | null }) {
  const [expanded, setExpanded] = useState(false)
  if (!assessment) return null

  const badgeCls =
    assessment.percentage >= 80
      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
      : assessment.percentage >= 70
        ? 'bg-sky-100 text-sky-900 border-sky-300'
        : assessment.percentage >= 50
          ? 'bg-amber-100 text-amber-900 border-amber-300'
          : 'bg-rose-100 text-rose-900 border-rose-300'

  return (
    <section aria-labelledby="sr-examiner-title" className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-4 w-4 text-indigo-600" />
          <h3 id="sr-examiner-title" className="text-[15px] font-semibold text-slate-900">
            Academic Examiner Rubric (45 marks)
          </h3>
          <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${badgeCls}`}>
            {assessment.totalAwarded} / {assessment.maxTotal} ({assessment.percentage}%) · {assessment.band}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(e => !e)}
          className="inline-flex items-center gap-1 text-[13px] font-medium text-indigo-700 hover:text-indigo-900"
        >
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          {expanded ? 'Hide criterion breakdown' : 'View 10-criterion breakdown'}
        </button>
      </div>

      <p className="mt-2 text-[13px] text-slate-700">{assessment.summary}</p>

      {expanded && (
        <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {assessment.criteria.map(c => (
            <div key={c.key} className="p-3 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{c.name}</span>
                <span className="font-mono text-[12px] font-semibold text-slate-800">
                  {c.awarded} / {c.maxMarks}
                </span>
              </div>
              <p className="mt-1 text-slate-600">{c.evidence}</p>
              {c.deductions.length > 0 && (
                <ul className="mt-1.5 list-disc pl-5 text-rose-800 space-y-0.5">
                  {c.deductions.map((d, idx) => <li key={idx}>{d}</li>)}
                </ul>
              )}
              {c.corrections.length > 0 && (
                <ul className="mt-1 list-disc pl-5 text-indigo-800 space-y-0.5">
                  {c.corrections.map((fix, idx) => <li key={idx}>{fix}</li>)}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
