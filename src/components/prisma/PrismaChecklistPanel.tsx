import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { CheckCircle2, CircleDashed, CircleSlash, Download, Loader2, MinusCircle } from 'lucide-react'
import { prismaApi } from '../../api/prisma'
import { downloadBlob } from '../../lib/utils'
import type { PrismaChecklist, PrismaChecklistInputs, PrismaChecklistItem, PrismaChecklistStatus } from '../../types/prisma'

const STATUS: Record<PrismaChecklistStatus, { text: string; Icon: typeof CheckCircle2; cls: string }> = {
  Reported:      { text: 'Reported',           Icon: CheckCircle2, cls: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  Partial:       { text: 'Partially reported', Icon: MinusCircle,  cls: 'border-amber-200 bg-amber-50 text-amber-900' },
  NotReported:   { text: 'Not reported',       Icon: CircleDashed, cls: 'border-slate-200 bg-white text-slate-700' },
  NotApplicable: { text: 'Not applicable',     Icon: CircleSlash,  cls: 'border-slate-200 bg-slate-50 text-slate-600' },
}

/** Which input fields each student-answered item uses. */
const INPUT_FIELDS: Record<string, { key: keyof PrismaChecklistInputs; label: string; placeholder: string }[]> = {
  registration: [
    { key: 'registry', label: 'Registry', placeholder: 'e.g. PROSPERO, OSF, or "Not registered"' },
    { key: 'registrationNumber', label: 'Registration number', placeholder: 'e.g. CRD42026123456' },
  ],
  protocol:           [{ key: 'protocolLocation', label: 'Where the protocol can be accessed', placeholder: 'A link or citation, or "No protocol was prepared"' }],
  amendments:         [{ key: 'protocolAmendments', label: 'Amendments to the protocol', placeholder: 'What changed and why, or "None"' }],
  funding:            [{ key: 'funding', label: 'Funding and support', placeholder: 'e.g. "This review received no specific funding."' }],
  competingInterests: [{ key: 'competingInterests', label: 'Competing interests', placeholder: 'e.g. "The authors declare no competing interests."' }],
  dataAvailability:   [{ key: 'dataAvailability', label: 'Data, code and materials', placeholder: 'What is available and where (forms, extracted data, code)' }],
}

/**
 * The PRISMA 2020 checklist, resolved by the server against the current draft. "Reported" always names the section it was found
 * in and quotes it; items only the student can answer are never claimed from the draft and get an inline field instead.
 */
export default function PrismaChecklistPanel({ reviewId }: { reviewId: string }) {
  const [checklist, setChecklist] = useState<PrismaChecklist | null>(null)
  const [draft, setDraft] = useState<PrismaChecklistInputs>({})
  const [error, setError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [naEditing, setNaEditing] = useState<string | null>(null)
  const [naReason, setNaReason] = useState('')

  useEffect(() => {
    let cancelled = false
    prismaApi.checklist(reviewId)
      .then(c => { if (!cancelled) { setChecklist(c); setDraft(c.inputs ?? {}) } })
      .catch(() => { if (!cancelled) setError(true) })
    return () => { cancelled = true }
  }, [reviewId])

  const sections = useMemo(() => {
    const map = new Map<string, PrismaChecklistItem[]>()
    for (const i of checklist?.items ?? []) map.set(i.section, [...(map.get(i.section) ?? []), i])
    return [...map.entries()]
  }, [checklist])

  const dirty = checklist !== null && JSON.stringify(draft) !== JSON.stringify(checklist.inputs ?? {})

  const save = async (inputs: PrismaChecklistInputs) => {
    setSaving(true)
    try {
      const c = await prismaApi.saveChecklistInputs(reviewId, inputs)
      setChecklist(c)
      setDraft(c.inputs ?? {})
      toast.success('Checklist answers saved')
    } catch {
      toast.error("Couldn't save the checklist answers. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  const markNotApplicable = (id: string, reason: string | null) => {
    const na = { ...(draft.notApplicable ?? {}) }
    if (reason) na[id] = reason
    else delete na[id]
    const next = { ...draft, notApplicable: na }
    setNaEditing(null)
    setNaReason('')
    void save(next)
  }

  const exportDocx = async () => {
    setExporting(true)
    try {
      downloadBlob(await prismaApi.checklistDocx(reviewId), 'prisma-2020-checklist.docx')
    } catch {
      toast.error("Couldn't export the checklist. Please try again.")
    } finally {
      setExporting(false)
    }
  }

  if (error) return <p className="text-[12px] text-red-700">Couldn't load the checklist. Please try again.</p>
  if (!checklist) return <div className="flex justify-center py-10"><Loader2 size={20} className="animate-spin text-slate-400" aria-label="Loading checklist" /></div>

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-slate-700">
          <span className="font-semibold text-slate-900">{checklist.reported}</span> reported ·{' '}
          <span className="font-semibold text-slate-900">{checklist.partial}</span> partially ·{' '}
          <span className="font-semibold text-slate-900">{checklist.notReported}</span> not reported ·{' '}
          <span className="font-semibold text-slate-900">{checklist.notApplicable}</span> not applicable
          {!checklist.hasManuscript && <span className="ml-1 text-slate-500">(generate the manuscript in Write SLR to check the draft)</span>}
        </p>
        <div className="flex gap-2">
          {dirty && (
            <button type="button" onClick={() => save(draft)} disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60">
              {saving && <Loader2 size={13} className="animate-spin" />} Save answers
            </button>
          )}
          <button type="button" onClick={exportDocx} disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} Checklist (.docx)
          </button>
        </div>
      </div>

      {sections.map(([section, items]) => (
        <section key={section} aria-labelledby={`prisma-cl-${section}`}>
          <h5 id={`prisma-cl-${section}`} className="mb-1.5 text-[11px] font-bold uppercase tracking-widest text-slate-500">{section}</h5>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {items.map(item => {
              const s = STATUS[item.status]
              const fields = item.inputKey ? INPUT_FIELDS[item.inputKey] ?? [] : []
              return (
                <li key={item.id} className="px-3 py-2.5">
                  <div className="flex flex-wrap items-start gap-2">
                    <span className="w-8 shrink-0 text-[12px] font-bold text-slate-900">{item.id}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-semibold text-slate-900">{item.topic}</p>
                      <p className="text-[12px] text-slate-600">{item.text}</p>
                      {item.location && item.status !== 'NotApplicable' && (
                        <p className="mt-1 text-[11.5px] text-slate-700">
                          <span className="font-semibold">In {item.location}:</span> “{item.evidence}”
                        </p>
                      )}
                      {item.note && <p className="mt-1 text-[11.5px] text-slate-600">{item.status === 'NotApplicable' ? `Not applicable: ${item.note}` : item.note}</p>}
                    </div>
                    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${s.cls}`}>
                      <s.Icon size={12} aria-hidden /> {s.text}
                    </span>
                  </div>

                  {item.needsStudentInput && item.status !== 'NotApplicable' && fields.length > 0 && (
                    <div className="ml-10 mt-2 grid gap-2 sm:grid-cols-2">
                      {fields.map(f => (
                        <label key={f.key} className="block text-[11.5px] font-semibold text-slate-700">
                          {f.label}
                          <textarea
                            rows={2}
                            value={(draft[f.key] as string | null | undefined) ?? ''}
                            onChange={e => setDraft(d => ({ ...d, [f.key]: e.target.value }))}
                            placeholder={f.placeholder}
                            className="mt-1 w-full rounded-md border border-slate-200 px-2 py-1.5 text-[12px] font-normal text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
                          />
                        </label>
                      ))}
                    </div>
                  )}

                  <div className="ml-10 mt-1.5">
                    {item.status === 'NotApplicable' ? (
                      <button type="button" onClick={() => markNotApplicable(item.id, null)} className="text-[11.5px] font-semibold text-violet-700 hover:underline">
                        Mark as applicable again
                      </button>
                    ) : naEditing === item.id ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="sr-only" htmlFor={`na-${item.id}`}>Why item {item.id} does not apply</label>
                        <input id={`na-${item.id}`} value={naReason} onChange={e => setNaReason(e.target.value)} placeholder="Why it does not apply"
                          className="min-w-[14rem] flex-1 rounded-md border border-slate-200 px-2 py-1 text-[12px]" />
                        <button type="button" disabled={!naReason.trim() || saving} onClick={() => markNotApplicable(item.id, naReason.trim())}
                          className="rounded-md border border-slate-300 px-2 py-1 text-[11.5px] font-semibold text-slate-800 disabled:opacity-50">Save</button>
                        <button type="button" onClick={() => setNaEditing(null)} className="text-[11.5px] text-slate-600 hover:underline">Cancel</button>
                      </div>
                    ) : item.status !== 'Reported' && (
                      <button type="button" onClick={() => { setNaEditing(item.id); setNaReason('') }} className="text-[11.5px] text-slate-600 hover:text-slate-900 hover:underline">
                        Not applicable…
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
