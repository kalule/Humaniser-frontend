import { defaultSeedSelection, seedStatusLabel, seedsSummary } from '../../../lib/chainingAids'
import type { SnowballSeed } from '../../../types/systematicReview'
import { btn } from '../../literatureReview/styles'

/**
 * The included studies a search can start from. Each shows whether it can be searched (it needs a DOI) and when it was last searched,
 * so the student sees what a run will cover before starting it.
 */
export function SeedStudies({ seeds, selected, onChange, disabled }: {
  seeds: SnowballSeed[]
  selected: Set<string>
  onChange: (next: Set<string>) => void
  disabled: boolean
}) {
  const toggle = (id: string) => {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id); else next.add(id)
    onChange(next)
  }
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="text-[14px] font-semibold text-slate-900">Studies to search</legend>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-[13px] text-slate-800">{seedsSummary(seeds)}</p>
        <button type="button" className={btn.link + ' text-[13px]'} onClick={() => onChange(new Set(defaultSeedSelection(seeds)))}>Select the ones not searched yet</button>
        <button type="button" className={btn.link + ' text-[13px]'} onClick={() => onChange(new Set(seeds.filter(s => s.searchable).map(s => s.paperId)))}>Select all</button>
        <button type="button" className={btn.link + ' text-[13px]'} onClick={() => onChange(new Set())}>Select none</button>
      </div>
      <ul className="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
        {seeds.map(s => (
          <li key={s.paperId}>
            <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2 has-[:disabled]:cursor-default">
              <input type="checkbox" className="mt-1" checked={selected.has(s.paperId)} disabled={!s.searchable} onChange={() => toggle(s.paperId)} />
              <span className="min-w-0">
                <span className="block break-words text-[14px] text-slate-900">{s.title || 'Untitled study'}</span>
                <span className="block text-[13px] text-slate-700">{[s.publicationDate, seedStatusLabel(s)].filter(Boolean).join(' · ')}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  )
}
