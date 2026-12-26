import { useState } from 'react'
import { AlertTriangle, FlaskConical } from 'lucide-react'
import type { DesignCheck, FinalCheck, FinalCheckFault } from '../../api/studyDecisions'

const link = 'font-semibold text-slate-700 underline underline-offset-2 disabled:opacity-50'

/**
 * What the design check changed because the data could not answer the question as it stood, and what it could not confirm.
 * The student's own questions and objectives are kept and go back with one click. Hidden when there is nothing to say.
 */
export function DesignCheckCard({ check, busy, onRestore, compact }: { check: DesignCheck; busy: boolean; onRestore: () => void; compact: boolean }) {
  const [showOriginal, setShowOriginal] = useState(false)
  const failed = check.status === 'failed'
  const unconfirmed = check.variables.filter(v => !v.confirmed)
  if (!failed && !check.restored && check.changes.length === 0 && check.open.length === 0 && unconfirmed.length === 0) return null
  return (
    <section aria-label="Study design check" className={`${compact ? 'mb-3' : 'mb-6'} rounded-xl border border-slate-200 bg-white p-4 text-[12px] text-slate-700`}>
      <div className="flex items-start gap-3">
        <FlaskConical size={18} className="mt-0.5 shrink-0 text-slate-500" aria-hidden="true" />
        <div>
          <span className="text-[13px] font-semibold text-slate-800">Study design check</span>
          <p className="m-0 text-[11.5px] leading-relaxed text-slate-600">
            {failed ? 'The check could not be completed, so nothing here confirms that the data can answer your questions.'
              : check.restored ? 'Your own questions and objectives are in use. They will not be rewritten.'
              : check.accepted ? 'You accepted this research design, so nothing was changed. Look at the points below; you can change the design in Research Design.'
              : check.changes.length > 0 ? 'These parts were changed so that the available data can answer the questions.'
              : 'Nothing was changed. The points below are not confirmed by any source.'}
          </p>
        </div>
      </div>
      {!check.restored && check.changes.length > 0 && (
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
          {check.changes.map((c, i) => (
            <li key={`${c.what}-${i}`} className="rounded-lg border border-slate-200 p-3">
              <div className="font-semibold text-slate-800">{c.what}</div>
              {c.from && <div className="mt-0.5 text-slate-500">Before: {c.from}</div>}
              <div className="mt-0.5">Now: {c.to}</div>
              {c.reason && <div className="mt-1 text-slate-500">Why: {c.reason}</div>}
            </li>
          ))}
        </ul>
      )}
      {(check.open.length > 0 || unconfirmed.length > 0) && (
        <div className="mt-3">
          <div className="font-semibold text-slate-800">Not confirmed</div>
          <ul className="m-0 mt-1 list-disc pl-4">
            {check.open.map(o => <li key={o}>{o}</li>)}
            {unconfirmed.map(v => <li key={v.name}>{v.name}{v.basis ? `: ${v.basis}` : ''}</li>)}
          </ul>
        </div>
      )}
      {check.canRestore && (
        <div className="mt-3 flex flex-wrap gap-4">
          <button type="button" className={link} aria-expanded={showOriginal} onClick={() => setShowOriginal(s => !s)}>
            {showOriginal ? 'Hide my original questions' : 'Show my original questions'}
          </button>
          <button type="button" className={link} disabled={busy} onClick={onRestore}>{busy ? 'Restoring…' : 'Restore my originals'}</button>
        </div>
      )}
      {check.canRestore && showOriginal && (
        <div className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3">
          {[check.originalQuestions, check.originalObjectives].filter(Boolean).join('\n\n')}
        </div>
      )}
    </section>
  )
}

function Fault({ fault }: { fault: FinalCheckFault }) {
  return (
    <li className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="font-semibold text-slate-800">{fault.where}</div>
      <div className="mt-0.5">{fault.message}</div>
      {fault.quote && <div className="mt-1 text-slate-500">“{fault.quote}”</div>}
    </li>
  )
}

/** The faults of the Word file as it was last written. They describe that file: a section changed since is checked at the next download. */
export function FinalCheckCard({ check, compact }: { check: FinalCheck; compact: boolean }) {
  const [showAdvice, setShowAdvice] = useState(false)
  const [showRules, setShowRules] = useState(false)
  const rules = check.rules ?? []
  const faults = check.faults.filter(f => f.attention)
  const advice = check.faults.filter(f => !f.attention)
  if (check.status === 'passed' && advice.length === 0) return null
  const failed = check.status === 'failed'
  const passed = check.status === 'passed'
  const checked = new Date(check.checkedAt)
  return (
    <section aria-label="Final check of the Word file"
      className={`${compact ? 'mb-3' : 'mb-6'} rounded-xl border p-4 text-[12px] text-slate-700 ${passed ? 'border-slate-200 bg-white' : 'border-amber-200 bg-amber-50/60'}`}>
      <div className="flex items-start gap-3">
        <AlertTriangle size={18} className={`mt-0.5 shrink-0 ${passed ? 'text-slate-400' : 'text-amber-700'}`} aria-hidden="true" />
        <div>
          <span className="text-[13px] font-semibold text-slate-800">
            {failed ? 'Needs attention: the Word file was not checked' : passed ? 'Word file checked' : `Needs attention (${faults.length})`}
          </span>
          <p className="m-0 text-[11.5px] leading-relaxed text-slate-600">
            {failed ? 'The final check could not be run. Download the document again to repeat it.'
              : passed ? 'No faults were found. There is some advice below.'
              : 'These points are still wrong in the Word file. Correct them in their sections, then download the document again. Until then the file has “draft” in its name.'}
            {!Number.isNaN(checked.getTime()) && ` Last checked ${checked.toLocaleString()}.`}
          </p>
        </div>
      </div>
      {!failed && faults.length > 0 && (
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
          {faults.map((f, i) => <Fault key={`${f.code}-${i}`} fault={f} />)}
        </ul>
      )}
      {advice.length > 0 && (
        <div className="mt-3">
          <button type="button" className={link} aria-expanded={showAdvice} onClick={() => setShowAdvice(s => !s)}>
            {showAdvice ? 'Hide advice' : `Show advice (${advice.length})`}
          </button>
          {showAdvice && <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">{advice.map((f, i) => <Fault key={`${f.code}-${i}`} fault={f} />)}</ul>}
        </div>
      )}
      {!failed && rules.length > 0 && (
        <div className="mt-3">
          <button type="button" className={link} aria-expanded={showRules} onClick={() => setShowRules(s => !s)}>
            {showRules ? 'Hide what was checked' : 'Show what was checked'}
          </button>
          {showRules && (
            <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0">
              {rules.map(r => (
                <li key={r.rule}>
                  <span className="font-semibold text-slate-800">{r.name}:</span>{' '}
                  {r.result === 'found' ? `${r.found} to correct` : r.result === 'none' ? 'nothing found' : r.result === 'could not run' ? 'could not be checked' : `not applicable. ${r.reason ?? ''}`}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
