import { useEffect, useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { chooseStudyDecisions, getStudyDecisions, restoreStudyQuestions, type StudyDecisionItem, type StudyDecisions } from '../../api/studyDecisions'
import { useResearchStore } from '../../store/researchStore'
import { DesignCheckCard, FinalCheckCard } from './DesignCheckNotes'

/**
 * Standard §1.2 (P0-2, 2026-12-13): the study decisions the planner made that the student has not confirmed yet, with the
 * rule and any assumption behind each. Confirming keeps the value; changing it saves the student's value, and sections
 * written from the old value are marked for revision by the server. Unconfirmed decisions never stop drafting.
 * Hidden when the project has no planned decisions or everything is confirmed. Above it: what the design check changed, and
 * the faults that the final check left in the Word file (both only while the server has the design check switched on).
 */
export function StudyDecisionsPanel({ projectId, refreshKey, onChanged, compact = false }: {
  projectId: string; refreshKey?: unknown; onChanged?: () => void; compact?: boolean
}) {
  const [view, setView] = useState<StudyDecisions | null>(null)
  const [editing, setEditing] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<string | null>(null)
  // A download checks the Word file again, so its result is read again.
  const exportTick = useResearchStore(s => s.exportTick)

  useEffect(() => {
    let live = true
    getStudyDecisions(projectId).then(v => { if (live) setView(v) }, () => { if (live) setView(null) })
    return () => { live = false }
  }, [projectId, refreshKey, exportTick])

  const open = view?.items.filter(i => i.needsConfirmation) ?? []

  const restore = async () => {
    setSaving('restore')
    try {
      setView(await restoreStudyQuestions(projectId))
      toast.success('Your original questions and objectives are back. Sections written from the changed ones are marked for revision.')
      onChanged?.()
    } catch (err) {
      toast.error((err as { message?: string })?.message ?? 'Your questions were not restored.')
    } finally {
      setSaving(null)
    }
  }

  const save = async (item: StudyDecisionItem, value: string) => {
    const trimmed = value.trim()
    if (!trimmed) { toast.error('Type a value first.'); return }
    setSaving(item.key)
    try {
      setView(await chooseStudyDecisions(projectId, [{ key: item.key, value: trimmed }]))
      setEditing(e => { const { [item.key]: _, ...rest } = e; return rest })
      toast.success(trimmed === item.value ? `${item.label} confirmed.` : `${item.label} changed. Sections written from it are marked for revision.`)
      onChanged?.()
    } catch (err) {
      toast.error((err as { message?: string })?.message ?? 'The decision was not saved.')
    } finally {
      setSaving(null)
    }
  }

  return (
    <>
    {view?.finalCheck && <FinalCheckCard check={view.finalCheck} compact={compact} />}
    {view?.designCheck && <DesignCheckCard check={view.designCheck} compact={compact} busy={saving !== null} onRestore={() => { void restore() }} />}
    {open.length > 0 && <section aria-label="Decisions to confirm" className={`${compact ? '' : 'mb-6 '}rounded-xl border border-amber-200 bg-amber-50/60 p-4`}>
      <div className="flex items-start gap-3">
        <ClipboardCheck size={18} className="text-amber-700 mt-0.5 shrink-0" aria-hidden="true" />
        <div className="flex-1">
          <span className="text-[13px] font-semibold text-slate-800">Decisions to confirm ({open.length})</span>
          <p className="m-0 text-[11.5px] text-slate-600 leading-relaxed">
            The proposal was written with these planned choices. They are not yours until you confirm or change them.
          </p>
        </div>
      </div>
      <ul className="mt-3 list-none p-0 m-0 flex flex-col gap-3">
        {open.map(item => {
          const draft = editing[item.key]
          const busy = saving === item.key
          return (
            <li key={item.key} className="rounded-lg border border-slate-200 bg-white p-3 text-[12px] text-slate-700" data-testid={`decision-${item.key}`}>
              <div className="font-semibold text-slate-800">{item.label}</div>
              <div className="mt-0.5">{item.isPlaceholder ? <em className="text-amber-800">Not decided yet</em> : item.value}</div>
              {item.rationale && <div className="mt-1 text-slate-500">Why: {item.rationale}</div>}
              {item.assumptions.length > 0 && (
                <ul className="mt-1 pl-4 list-disc text-slate-500">
                  {item.assumptions.map(a => <li key={a}>Assumed: {a}</li>)}
                </ul>
              )}
              {item.sections.length > 0 && <div className="mt-1 text-slate-400">Used in {item.sections.join(', ')}</div>}
              {draft !== undefined ? (
                <div className="mt-2 flex gap-2">
                  <input aria-label={`New value for ${item.label}`} value={draft} disabled={busy}
                    onChange={e => setEditing(x => ({ ...x, [item.key]: e.target.value }))}
                    className="flex-1 rounded-md border border-slate-300 px-2 py-1 text-[12px]" />
                  <button type="button" disabled={busy} onClick={() => { void save(item, draft) }}
                    className="rounded-md bg-slate-800 px-2.5 py-1 font-semibold text-white disabled:opacity-50">Save</button>
                  <button type="button" disabled={busy} onClick={() => setEditing(x => { const { [item.key]: _, ...rest } = x; return rest })}
                    className="px-1 text-slate-500">Cancel</button>
                </div>
              ) : (
                <div className="mt-2 flex gap-3">
                  {!item.isPlaceholder && (
                    <button type="button" disabled={busy} onClick={() => { void save(item, item.value) }}
                      className="font-semibold text-emerald-700 disabled:opacity-50">Confirm</button>
                  )}
                  <button type="button" disabled={busy} onClick={() => setEditing(x => ({ ...x, [item.key]: item.isPlaceholder ? '' : item.value }))}
                    className="font-semibold text-slate-700">{item.isPlaceholder ? 'Decide' : 'Change'}</button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>}
    </>
  )
}
