import { BookMarked, History, Sparkles } from 'lucide-react'

const CHIP = 'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium bg-white hover:bg-slate-50 transition-colors'
const CHIP_STYLE = { color: 'var(--color-purple-text)', border: '0.5px solid var(--color-purple-tint)' } as const

interface Props {
  wordCount: number
  /** This section's word target, when it has one. */
  target?: number
  onOpenReferences?: () => void
  onOpenHistory?: () => void
  onOpenEvidence?: () => void
}

/** Word count (with the section's target when there is one) and the References / History / Evidence chips. */
export function SectionMetaChips({ wordCount, target, onOpenReferences, onOpenHistory, onOpenEvidence }: Props) {
  const over = target !== undefined && target > 0 && wordCount > target
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      <span
        data-testid="word-count"
        className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold"
        style={{
          color: over ? 'var(--color-amber-text)' : 'var(--color-purple-text)',
          background: over ? 'var(--color-amber-tint)' : 'var(--color-purple-tint)',
        }}
      >
        {target ? `${wordCount.toLocaleString()} / ${target.toLocaleString()} words` : `${wordCount.toLocaleString()} words`}
        {over && <span className="sr-only"> (over the target)</span>}
      </span>
      {onOpenReferences && (
        <button type="button" onClick={onOpenReferences} title="Open references" className={CHIP} style={CHIP_STYLE}>
          <BookMarked size={11} aria-hidden="true" /> References
        </button>
      )}
      {onOpenHistory && (
        <button type="button" onClick={onOpenHistory} title="Version history" className={CHIP} style={CHIP_STYLE}>
          <History size={11} aria-hidden="true" /> History
        </button>
      )}
      {onOpenEvidence && (
        <button type="button" onClick={onOpenEvidence} title="Evidence coverage" className={CHIP} style={CHIP_STYLE}>
          <Sparkles size={11} aria-hidden="true" /> Evidence
        </button>
      )}
    </div>
  )
}
