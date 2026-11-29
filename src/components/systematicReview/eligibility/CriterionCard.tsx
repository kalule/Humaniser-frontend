import { useEffect, useId, useState } from 'react'
import {
  ChevronDown, ClipboardList, GitCompare, Pill, Sparkles, Target, Trash2, Users,
} from 'lucide-react'
import { cn } from '../../../lib/utils'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import type { CriterionType, EligibilityCriterion, SearchStringUse } from '../../../types/systematicReview'
import { SEARCH_USE_OPTIONS, criterionTitle, parseChips, serializeChips } from '../../../lib/systematicReviewEligibility'
import { inputClass } from '../../literatureReview/styles'
import { useSaveTracker } from '../saveTracker'
import { ChipListInput } from './ChipListInput'

const ICONS: Record<CriterionType, React.ElementType> = {
  Population: Users, Intervention: Pill, Comparator: GitCompare, Outcome: Target, StudyDesign: ClipboardList, Custom: Sparkles,
}

/**
 * One eligibility criterion: a one-line summary that expands to its fields. The name is only editable for custom criteria; for
 * Population, Outcome and the rest the type is the name. When the protocol is locked and no amendment is open, the card is
 * read-only.
 */
export function CriterionCard({ reviewId, criterion, readOnly, amendmentReason, defaultExpanded, onDelete }: {
  reviewId: string
  criterion: EligibilityCriterion
  readOnly: boolean
  amendmentReason: string | null
  defaultExpanded?: boolean
  onDelete: (criterion: EligibilityCriterion) => void
}) {
  const store = useSystematicReviewStore()
  const tracker = useSaveTracker()
  const id = useId()
  const [expanded, setExpanded] = useState(!!defaultExpanded)
  const [name, setName] = useState(criterion.name)
  const [description, setDescription] = useState(criterion.description)

  // A regenerate or undo replaces the criterion underneath an open card; show what the server now holds.
  useEffect(() => { setName(criterion.name); setDescription(criterion.description) }, [criterion.name, criterion.description])

  const include = parseChips(criterion.include)
  const exclude = parseChips(criterion.exclude)

  const save = (patch: Partial<{ name: string; description: string; include: string | null; exclude: string | null; searchStringUse: SearchStringUse }>) =>
    tracker.track(() => store.updateCriterion(reviewId, criterion.id, {
      name: criterion.type === 'Custom' ? name.trim() || criterion.name : criterion.name,
      description,
      include: criterion.include,
      exclude: criterion.exclude,
      searchStringUse: criterion.searchStringUse,
      amendmentReason,
      ...patch,
    })).catch(() => {})

  const Icon = ICONS[criterion.type]
  const title = criterionTitle(criterion)
  const use = SEARCH_USE_OPTIONS.find(o => o.value === criterion.searchStringUse) ?? SEARCH_USE_OPTIONS[1]
  const panelId = `${id}-panel`

  return (
    <article aria-label={title} className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-2 px-3 py-2.5 sm:px-4">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded(v => !v)}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"
        >
          <Icon size={16} className="shrink-0 text-purple-accent" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-[14px] font-semibold text-slate-900">{title}</span>
              <span className={cn(
                'rounded-full border px-2 py-0.5 text-[12px] font-medium',
                criterion.searchStringUse === 'DatabaseFilter' ? 'border-purple-accent/40 bg-purple-tint text-purple-text' : 'border-slate-300 bg-slate-50 text-slate-700',
              )}>
                {use.badge}
              </span>
            </span>
            <span className={cn('block truncate text-[13px]', criterion.description ? 'text-slate-700' : 'italic text-amber-text')}>
              {criterion.description || 'No description yet'}
            </span>
          </span>
          <ChevronDown size={16} aria-hidden className={cn('shrink-0 text-slate-600 transition-transform', expanded && 'rotate-180')} />
          <span className="sr-only">{expanded ? 'Collapse' : 'Expand'}</span>
        </button>
        {!readOnly && (
          <button
            type="button"
            onClick={() => onDelete(criterion)}
            aria-label={`Delete ${title} criterion`}
            title={`Delete ${title}`}
            className="shrink-0 rounded-md p-1.5 text-slate-600 outline-none hover:bg-red-50 hover:text-red-700 focus-visible:ring-2 focus-visible:ring-purple-accent/40"
          >
            <Trash2 size={15} aria-hidden />
          </button>
        )}
      </div>

      {expanded && (
        <div id={panelId} className="space-y-4 border-t border-slate-100 px-3 pb-4 pt-3 sm:px-4">
          {criterion.type === 'Custom' && (
            <div>
              <label htmlFor={`${id}-name`} className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-slate-700">Name</label>
              <input
                id={`${id}-name`} value={name} disabled={readOnly}
                onChange={e => { setName(e.target.value); tracker.markDirty() }}
                onBlur={() => { if (name.trim() && name !== criterion.name) void save({ name: name.trim() }) }}
                className={inputClass}
              />
            </div>
          )}

          <div>
            <label htmlFor={`${id}-desc`} className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-slate-700">Description</label>
            <textarea
              id={`${id}-desc`} rows={2} value={description} disabled={readOnly}
              aria-describedby={`${id}-desc-help`}
              onChange={e => { setDescription(e.target.value); tracker.markDirty() }}
              onBlur={() => { if (description !== criterion.description) void save({ description }) }}
              className={cn(inputClass, 'resize-y')}
            />
            <p id={`${id}-desc-help`} className="mt-1 text-[12px] text-slate-600">
              Describe how reviewers should interpret this criterion. Screening ignores a criterion with no description.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <ChipListInput
              label="Include" items={include} disabled={readOnly} onDirty={tracker.markDirty}
              placeholder="What qualifies? e.g. Undergraduate students"
              onChange={next => void save({ include: serializeChips(next) })}
            />
            <ChipListInput
              label="Exclude" items={exclude} disabled={readOnly} onDirty={tracker.markDirty}
              placeholder="What rules a study out?"
              onChange={next => void save({ exclude: serializeChips(next) })}
            />
          </div>

          <fieldset disabled={readOnly}>
            <legend className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-slate-700">How this criterion is used</legend>
            <div className="flex flex-col gap-1.5 sm:flex-row sm:gap-4">
              {SEARCH_USE_OPTIONS.map(o => (
                <label key={o.value} className="flex cursor-pointer items-center gap-2 text-[14px] text-slate-900">
                  <input
                    type="radio" name={`${id}-use`} value={o.value}
                    checked={criterion.searchStringUse === o.value}
                    onChange={() => void save({ searchStringUse: o.value })}
                    className="text-purple-accent focus-visible:ring-2 focus-visible:ring-purple-accent/40"
                  />
                  {o.label}
                </label>
              ))}
            </div>
            <p className="mt-1 text-[12px] text-slate-600">{use.effect}</p>
          </fieldset>
        </div>
      )}
    </article>
  )
}
