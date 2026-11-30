import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { HelpCircle } from 'lucide-react'
import { cn } from '../../lib/utils'
import { UI_MODES, type SearchUiMode } from '../../lib/findPapersInput'

/** Topic · Title · Author · DOI as one segmented control. One tab stop; the arrow keys move and choose, as for any radio group. */
export function ModeControl({ value, onChange }: { value: SearchUiMode; onChange: (mode: SearchUiMode) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const move = (e: ReactKeyboardEvent, index: number) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (index + step + UI_MODES.length) % UI_MODES.length
    onChange(UI_MODES[next].value); refs.current[next]?.focus()
  }
  return (
    <div role="radiogroup" aria-label="Search by" className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
      {UI_MODES.map((m, i) => {
        const on = m.value === value
        return (
          <button
            key={m.value} ref={el => { refs.current[i] = el }} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1}
            onClick={() => onChange(m.value)} onKeyDown={e => move(e, i)}
            className={cn(
              'min-h-[32px] rounded-md px-3 py-1.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
              on ? 'bg-white font-medium text-purple-text shadow-sm ring-1 ring-slate-200' : 'text-slate-700 hover:bg-white/70',
            )}
          >{m.label}</button>
        )
      })}
    </div>
  )
}

/** The explanation of where results come from, out of the way until asked for. */
export function HowResultsAreFound() {
  const [open, setOpen] = useState(false)
  const id = useId()
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key) }
  }, [open])
  return (
    <span ref={box} className="relative inline-flex">
      <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} aria-controls={id}
        className="inline-flex min-h-[24px] items-center gap-1 rounded text-[12.5px] font-medium text-purple-accent hover:text-purple-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
        <HelpCircle size={14} aria-hidden />How results are found
      </button>
      {open && (
        <span id={id} role="note" className="absolute left-1/2 top-full z-20 mt-2 block -translate-x-1/2 text-left w-[min(24rem,calc(100vw-2.5rem))] rounded-xl border border-slate-200 bg-white p-3.5 text-[12.5px] font-normal leading-relaxed text-slate-700 shadow-xl">
          Topic searches use OpenAlex first, and other open databases when it finds too few results. Title, author and DOI searches use OpenAlex. Each result shows which database it came from and whether it has an abstract or a PDF link.
        </span>
      )}
    </span>
  )
}
