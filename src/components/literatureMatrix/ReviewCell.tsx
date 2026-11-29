import { useEffect, useRef, useState } from 'react'
import { literatureMatrixApi } from '../../api/literatureMatrix'
import { failureMessage, MAX_CELL_CHARS, statusLabel, studyLabel, withCell, type EvidenceCell, type Evidence, type MatrixColumn, type MatrixStudy } from '../../lib/literatureMatrix'
import { cellFlags } from '../../lib/literatureMatrixEvidence'
import { cn } from '../../lib/utils'
import { StatusChip } from './parts'

const chip = 'inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-1.5 py-px text-[11px] font-medium leading-4'

/**
 * One value in the Review evidence table. It shows the value, whether it is the researcher's own or the model's, what to doubt about it
 * (low confidence, a passage that could not be confirmed), and, on request, the passage it came from. The edit is a separate button, so a
 * click on the value never starts an edit by accident. A value the researcher changes is marked "Edited by you" and the extracted one is kept.
 */
export function ReviewCell({ row, column, loadEvidence, invalidate, onSaved, onError }: {
  row: MatrixStudy
  column: MatrixColumn
  /** The study's evidence (every cell's passages), fetched once and shared by the cells of that row. */
  loadEvidence: (studyId: string) => Promise<Evidence>
  /** The study's evidence changed (a value was edited), so what was fetched is out of date. */
  invalidate: (studyId: string) => void
  onSaved: (r: MatrixStudy) => void
  onError: (m: string) => void
}) {
  const cell = row.cells.find(c => c.columnId === column.id)
  const flags = cellFlags(cell)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState(false)
  const [detail, setDetail] = useState<EvidenceCell | null | 'loading'>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (editing) area.current?.focus() }, [editing])

  const who = `${column.label} for ${studyLabel(row)}`
  const toggleSource = async () => {
    if (open) { setOpen(false); return }
    setOpen(true)
    setDetail('loading')
    try {
      const evidence = await loadEvidence(row.id)
      setDetail(evidence.cells.find(c => c.columnId === column.id) ?? null)
    } catch (e) {
      setOpen(false)
      onError(failureMessage(e, 'load'))
    }
  }

  const start = () => { setDraft(cell?.value ?? ''); setEditing(true) }
  const save = async () => {
    setEditing(false)
    const next = draft.trim()
    if (next === (cell?.value ?? '').trim()) return
    if (next.length > MAX_CELL_CHARS) { onError(`A cell can hold up to ${MAX_CELL_CHARS.toLocaleString('en-GB')} characters.`); return }
    // Clearing a cell that holds only an extracted value would remove nothing of the researcher's: there is nothing to save.
    if (next.length === 0 && !flags.edited) return
    setSaving(true)
    try {
      invalidate(row.id)
      onSaved(withCell(row, await literatureMatrixApi.updateCell(row.id, column.id, { value: next })))
      setOpen(false)
      setDetail(null)
    } catch (e) {
      onError(failureMessage(e, 'save'))
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <td className="min-w-[200px] max-w-[320px] border-b border-slate-200 bg-purple-tint/20 px-2 py-1.5">
        <label className="sr-only" htmlFor={`cell-${row.id}-${column.id}`}>{who}</label>
        <textarea id={`cell-${row.id}-${column.id}`} ref={area} rows={4} value={draft} maxLength={MAX_CELL_CHARS} onChange={e => setDraft(e.target.value)} onBlur={save}
          onKeyDown={e => { if (e.key === 'Escape') setEditing(false) }} className="w-full rounded border border-slate-300 p-1.5 text-[13px]" />
        <p className="text-[11px] text-slate-600">Saved, and marked as edited by you, when you leave the box. Esc cancels.{flags.edited ? ' Empty it to show the extracted value again.' : ''}</p>
      </td>
    )
  }

  const hasValue = !!cell?.value
  const passages = detail && detail !== 'loading' ? detail.passages : []
  return (
    <td className="min-w-[200px] max-w-[320px] border-b border-slate-200 px-3 py-2 align-top">
      {hasValue ? <p className="line-clamp-6 text-slate-900 [overflow-wrap:anywhere]" title={cell.value ?? undefined}>{cell.value}</p> : null}
      <p className="mt-1 flex flex-wrap items-center gap-1">
        {flags.edited
          ? <span className={cn(chip, 'border-purple-accent/40 bg-purple-tint text-purple-text')} title="You wrote or corrected this value. The extracted one is kept.">Edited by you{cell?.verified ? ' · ✓' : ''}</span>
          : <StatusChip status={cell?.status} verified={cell?.verified} interpretation={column.isInterpretation} />}
        {flags.lowConfidence ? <span className={cn(chip, 'border-amber-300 bg-amber-50 text-amber-950')} title="The model was not sure of this value. Check it against the source.">Low confidence</span> : null}
        {saving ? <span className="text-[11px] text-slate-600">Saving…</span> : null}
      </p>
      {flags.flagText ? <p className="mt-1 text-[12px] text-amber-900">{flags.flagText}</p> : null}
      <p className="mt-1 flex flex-wrap items-center gap-3 text-[12px]">
        {hasValue ? (
          <button type="button" aria-expanded={open} onClick={() => void toggleSource()} aria-label={`${open ? 'Hide' : 'Show'} the source passage for ${who}`}
            className="rounded font-medium text-purple-deep underline outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">{open ? 'Hide source' : 'Source'}</button>
        ) : null}
        <button type="button" onClick={start} aria-label={`${hasValue ? 'Edit' : 'Enter a value for'} ${who}`}
          className="rounded font-medium text-slate-800 underline outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">{hasValue ? 'Edit' : 'Enter a value'}</button>
      </p>
      {open ? (
        <div role="region" aria-label={`Source of ${who}`} className="mt-1.5 rounded-md border border-slate-200 bg-slate-50 p-2 text-[12px] text-slate-800">
          {detail === 'loading' ? <p>Loading the passage…</p> : (
            <>
              {flags.edited && detail && detail.aiValue ? <p className="mb-1 font-medium text-slate-700">The passage below is for the extracted value, not for yours: “{detail.aiValue}”</p> : null}
              {passages.length > 0 ? (
                <ul className="space-y-1.5">
                  {passages.map((p, i) => (
                    <li key={i}>
                      <blockquote className="border-l-2 border-slate-300 pl-2 italic [overflow-wrap:anywhere]">“{p.text}”</blockquote>
                      <p className="pl-2 text-[11px] text-slate-600">{p.basis === 'FullText' ? 'Full text' : p.basis === 'Abstract' ? 'Abstract' : 'Title'}{p.locator && p.locator !== 'Abstract' && p.locator !== 'Title' ? `, ${p.locator}` : ''}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{flags.edited && !detail?.aiValue ? 'You entered this value, so there is no source passage.' : 'No supporting passage was confirmed for this value. Check it against the paper before relying on it.'}</p>
              )}
              <p className="mt-1 text-[11px] text-slate-600">{statusLabel(cell?.status, column.isInterpretation).long}</p>
            </>
          )}
        </div>
      ) : null}
    </td>
  )
}
