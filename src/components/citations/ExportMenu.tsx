import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Download } from 'lucide-react'
import type { CitationDto, FormatStyle } from '../../types/citation'
import { FORMAT_LABELS } from '../../types/citation'
import { bibliographyText, downloadText, toBibTex, toRis } from '../../lib/citationExport'
import type { HarvardVariant } from '../../lib/csl/variants'
import { cls } from './ui'

interface Props {
  records: readonly CitationDto[]
  style: FormatStyle
  variant?: HarvardVariant
  /** "all" in the header, "selected" for the bulk bar. Only changes wording. */
  scope?: 'all' | 'selected'
  onCopyText: (text: string, what: string) => void
  onError: (msg: string) => void
  announce: (msg: string) => void
}

export function ExportMenu({ records, style, variant, scope = 'all', onCopyText, onError, announce }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const empty = records.length === 0
  const noun = scope === 'selected' ? 'selected' : 'all'

  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])

  const run = async (kind: 'copy' | 'docx' | 'ris' | 'bib') => {
    setOpen(false)
    try {
      if (kind === 'copy') onCopyText(bibliographyText(records, style, variant), `${records.length} references (${FORMAT_LABELS[style]})`)
      else if (kind === 'ris') { downloadText(toRis(records), 'references.ris', 'application/x-research-info-systems'); announce('Downloaded references.ris') }
      else if (kind === 'bib') { downloadText(toBibTex(records), 'references.bib', 'application/x-bibtex'); announce('Downloaded references.bib') }
      else {
        const { downloadCitationDocx } = await import('../../lib/csl/citationDocx')
        await downloadCitationDocx(records, style, variant); announce('Downloaded references.docx')
      }
    } catch (err) { onError(err instanceof Error ? err.message : 'Export failed.') }
  }

  const items: [string, 'copy' | 'docx' | 'ris' | 'bib'][] = [
    [`Copy ${noun} (${FORMAT_LABELS[style]})`, 'copy'], [`Word (.docx, ${FORMAT_LABELS[style]})`, 'docx'], ['RIS (.ris)', 'ris'], ['BibTeX (.bib)', 'bib'],
  ]
  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setOpen(false); root.current?.querySelector('button')?.focus(); return }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const buttons = Array.from(root.current!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    buttons[(at + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
  }

  return (
    <div ref={root} className="relative" onKeyDown={onMenuKey}>
      <button type="button" className={cls.secondary} aria-haspopup="menu" aria-expanded={open}
        aria-disabled={empty} title={empty ? 'Save a reference to export' : undefined}
        onClick={() => { if (!empty) setOpen(o => !o) }}>
        <Download size={13} aria-hidden /> {empty ? 'Export' : scope === 'selected' ? 'Export ' + records.length + ' selected' : 'Export all ' + records.length} <ChevronDown size={12} aria-hidden />
        {empty && <span className="sr-only"> (disabled: add a reference to export)</span>}
      </button>
      {open && (
        <div role="menu" aria-label="Export references" className="absolute right-0 z-50 mt-1.5 w-60 rounded-xl border border-border-h bg-white p-1.5 shadow-lg">
          {items.map(([label, kind], n) => (
            <button key={kind} type="button" role="menuitem" autoFocus={n === 0} className={`w-full rounded-md px-2.5 py-2 text-left text-[13px] text-slate-800 hover:bg-slate-100 ${cls.focus}`} onClick={() => void run(kind)}>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
