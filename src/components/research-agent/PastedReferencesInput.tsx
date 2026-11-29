import { useId, useRef, useState } from 'react'
import { FileSpreadsheet, Loader2, Plus } from 'lucide-react'
import { Button } from '../ui/Button'
import { useAutoResize } from '../../hooks/useAutoResize'
import { parseReferenceLines, summariseParsed } from '../../lib/parseReferenceLines'

const SECONDARY = 'border-slate-300 text-slate-800 bg-white hover:bg-slate-50 disabled:opacity-100 disabled:bg-slate-100 disabled:text-slate-600 disabled:border-slate-200'

interface Props {
  /** Called with the recognised lines only. Unrecognised lines never block this. */
  onAdd: (lines: string[]) => void
  /** Called with the text of a chosen CSV file. */
  onImportCsv: (csvText: string) => void
  importing?: boolean
}

export function addReferencesLabel(n: number): string {
  return n === 0 ? 'Add references' : `Add ${n} reference${n === 1 ? '' : 's'}`
}

export function PastedReferencesInput({ onAdd, onImportCsv, importing = false }: Props) {
  const id = useId()
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useAutoResize(ref, text)

  const parsed = parseReferenceLines(text)
  const n = parsed.recognised.length
  const hasText = text.trim().length > 0
  const summary = summariseParsed(parsed)

  const add = () => {
    if (n === 0) return
    onAdd(parsed.recognised.map(r => r.line))
    // Keep only what was not recognised so the student can fix or skip those lines.
    setText(parsed.unrecognised.map(u => u.line).join('\n'))
  }

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    onImportCsv(await file.text())
  }

  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-semibold text-slate-800 mb-1">Paste references, DOIs, or URLs</label>
      <p id={`${id}-help`} className="text-[12px] mb-2" style={{ color: 'var(--text-muted)' }}>
        One entry per line: DOIs, URLs, or full reference strings.
      </p>
      <textarea
        id={id}
        ref={ref}
        rows={4}
        value={text}
        onChange={e => setText(e.target.value)}
        aria-describedby={`${id}-help ${id}-status`}
        placeholder={'10.1016/j.example.2023.001\nhttps://pubmed.ncbi.nlm.nih.gov/...\nSmith, J. (2023). Title. Journal, 12(3), 45-67.'}
        className="w-full bg-white border border-slate-300 rounded-xl p-4 text-[12px] text-slate-800 font-mono outline-none focus:border-purple-accent focus:ring-2 focus:ring-purple-tint resize-none overflow-hidden placeholder:text-[color:var(--text-muted)]"
      />

      <div id={`${id}-status`} aria-live="polite" className="mt-2 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
        {summary}
      </div>
      {parsed.unrecognised.length > 0 && (
        <ul className="mt-1.5 space-y-1" aria-label="Lines not recognised">
          {parsed.unrecognised.map(u => (
            <li key={u.index} className="text-[12px] rounded-md px-2 py-1" style={{ background: 'var(--color-amber-tint)', color: 'var(--color-amber-text)' }}>
              <span className="font-semibold">Line {u.index}:</span> <span className="font-mono break-all">{u.line}</span>
            </li>
          ))}
          <li className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
            Fix these lines or leave them; recognised lines can be added anyway.
          </li>
        </ul>
      )}

      {hasText && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" size="sm" className={SECONDARY} disabled={n === 0} onClick={add} leftIcon={<Plus size={13} aria-hidden="true" />}>
            {addReferencesLabel(n)}
          </Button>
          {n === 0 && <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Paste at least one DOI, URL or reference.</span>}
        </div>
      )}

      <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-3">
        <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Have a CSV export (e.g. from Consensus)?</p>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onFile} />
        <Button
          type="button" variant="secondary" size="sm" className={SECONDARY} disabled={importing}
          onClick={() => fileRef.current?.click()}
          leftIcon={importing ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <FileSpreadsheet size={13} aria-hidden="true" />}
        >
          {importing ? 'Importing…' : 'Import CSV'}
        </Button>
      </div>
    </div>
  )
}
