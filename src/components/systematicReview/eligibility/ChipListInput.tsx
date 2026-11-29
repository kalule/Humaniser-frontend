import { useId, useState } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../../lib/utils'

/**
 * A list of short items typed one at a time: Enter adds, × removes, Backspace in the empty field removes the last one. Pasting
 * several lines adds each line. Text still in the field when it loses focus is added too, so nothing typed is lost. Long items
 * wrap instead of being cut off.
 */
export function ChipListInput({ label, items, onChange, disabled, placeholder, onDirty }: {
  label: string
  items: string[]
  onChange: (next: string[]) => void
  disabled?: boolean
  placeholder?: string
  /** Called when the student starts typing (so the save indicator can say "Unsaved changes"). */
  onDirty?: () => void
}) {
  const id = useId()
  const [text, setText] = useState('')

  const add = (raw: string) => {
    const lines = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
    const fresh = lines.filter((l, i) => !items.some(x => x.toLowerCase() === l.toLowerCase()) && lines.findIndex(o => o.toLowerCase() === l.toLowerCase()) === i)
    setText('')
    if (fresh.length) onChange([...items, ...fresh])
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-slate-700">{label}</label>
      <div className={cn('rounded-lg border border-slate-300 bg-white p-1.5 focus-within:border-purple-accent focus-within:ring-2 focus-within:ring-purple-accent/20', disabled && 'bg-slate-50')}>
        {items.length > 0 && (
          <ul aria-label={`${label} items`} className="mb-1 flex flex-wrap gap-1.5">
            {items.map((item, i) => (
              <li key={`${item}-${i}`} className="flex max-w-full items-start gap-1 rounded-md bg-slate-100 py-1 pl-2 pr-1 text-[13px] text-slate-900">
                <span className="min-w-0 whitespace-normal break-words">{item}</span>
                {!disabled && (
                  <button
                    type="button"
                    aria-label={`Remove "${item}" from ${label}`}
                    onClick={() => onChange(items.filter((_, j) => j !== i))}
                    className="shrink-0 rounded p-0.5 text-slate-600 outline-none hover:bg-slate-200 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-purple-accent/40"
                  >
                    <X size={12} aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!disabled && (
          <input
            id={id}
            value={text}
            placeholder={placeholder}
            aria-describedby={`${id}-hint`}
            onChange={e => { setText(e.target.value); onDirty?.() }}
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); add(text) }
              else if (e.key === 'Backspace' && text === '' && items.length > 0) onChange(items.slice(0, -1))
            }}
            onPaste={e => {
              const pasted = e.clipboardData.getData('text')
              if (/\r?\n/.test(pasted)) { e.preventDefault(); add(`${text}\n${pasted}`) }
            }}
            onBlur={() => { if (text.trim()) add(text) }}
            className="w-full min-w-[8rem] border-0 bg-transparent px-1.5 py-1 text-[14px] text-slate-900 outline-none placeholder:text-slate-500"
          />
        )}
        {disabled && items.length === 0 && <p id={id} className="px-1.5 py-1 text-[13px] text-slate-600">None</p>}
      </div>
      {!disabled && <p id={`${id}-hint`} className="mt-1 text-[12px] text-slate-600">Press Enter to add each item.</p>}
    </div>
  )
}
