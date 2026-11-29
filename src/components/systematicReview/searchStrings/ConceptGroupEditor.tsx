import { Plus, X } from 'lucide-react'
import type { ConceptGroup } from '../../../lib/searchQuery'
import { btn } from '../../literatureReview/styles'
import { ChipListInput } from '../eligibility/ChipListInput'

/**
 * A search as concept groups: each group lists alternative terms (any of them may match), and every group must match. Terms
 * with spaces are quoted when the query is built; a trailing * matches word endings.
 */
export function ConceptGroupEditor({ groups, labels, onChange, disabled, onDirty }: {
  groups: ConceptGroup[]
  /** A name per group, e.g. the criterion it came from ("Population"). */
  labels: string[]
  onChange: (next: ConceptGroup[]) => void
  disabled?: boolean
  onDirty?: () => void
}) {
  const shown = groups.length ? groups : [{ terms: [] }]
  return (
    <div>
      <ol className="space-y-2">
        {shown.map((g, i) => (
          <li key={i}>
            {i > 0 && <p aria-hidden className="mb-2 text-center text-[12px] font-semibold uppercase tracking-wide text-slate-700">and</p>}
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <ChipListInput
                    label={`${labels[i] ?? `Concept ${i + 1}`}: any of these terms`}
                    items={g.terms}
                    disabled={disabled}
                    onDirty={onDirty}
                    placeholder="Add a term, e.g. undergraduate* or university students"
                    onChange={terms => onChange(shown.map((x, j) => (j === i ? { terms } : x)))}
                  />
                </div>
                {!disabled && shown.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove ${labels[i] ?? `concept ${i + 1}`}`}
                    onClick={() => onChange(shown.filter((_, j) => j !== i))}
                    className="mt-5 shrink-0 rounded-md p-1.5 text-slate-600 outline-none hover:bg-slate-200 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-purple-accent/40"
                  >
                    <X size={15} aria-hidden />
                  </button>
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>
      {!disabled && (
        <button type="button" className={`${btn.small} mt-2`} onClick={() => onChange([...shown, { terms: [] }])}>
          <Plus size={13} aria-hidden /> Add concept
        </button>
      )}
    </div>
  )
}
