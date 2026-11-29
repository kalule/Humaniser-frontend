import { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'

/**
 * The guidance line under a chapter title. It wraps instead of cutting a sentence off, and collapses behind a
 * "Show guidance" toggle (aria-expanded) once the section is approved, when the student rarely needs it. A choice
 * the student made with the toggle is kept for as long as this section is open.
 */
export function SectionGuidance({ text, approved }: { text: string; approved: boolean }) {
  const id = useId()
  const [choice, setChoice] = useState<boolean | null>(null)
  if (!text) return null
  const expanded = choice ?? !approved
  return (
    <div className="mt-1">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setChoice(!expanded)}
        className="inline-flex items-center gap-1 rounded text-[12px] font-medium"
        style={{ color: 'var(--text-secondary)' }}
      >
        <ChevronDown size={12} aria-hidden="true" className={expanded ? '' : '-rotate-90'} />
        {expanded ? 'Hide guidance' : 'Show guidance'}
      </button>
      {expanded && (
        <p id={id} className="mt-1 text-[14px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {text}
        </p>
      )}
    </div>
  )
}
