import { Globe2 } from 'lucide-react'
import type { SearchRegion } from '../../api/webLibrary'

/** "Africa", "Africa and Asia", "Africa, Asia and Europe". */
function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/**
 * The note and the action for the regions a search read. Expanded: "Including the 54 countries of Africa" with "Search only "Africa"".
 * Not expanded: "Only papers that say Africa" with "Include its 54 countries". Null when the search named no region.
 */
export function regionNoteText(regions: SearchRegion[]): { note: string; action: string; expanded: boolean } | null {
  if (regions.length === 0) return null
  const names = joinNames(regions.map(r => r.name))
  const count = regions.reduce((n, r) => n + r.countryCount, 0)
  const expanded = regions.some(r => r.expanded)
  const word = regions.map(r => `"${r.name.replace(/^the /, '')}"`).join(' and ')
  return expanded
    ? { note: `Including the ${count} countries of ${names}`, action: `Search only ${word}`, expanded }
    : { note: `Only papers that name ${names} itself`, action: `Include its ${count} countries`, expanded }
}

/** Says why a paper on Kenya appears in a search for Africa, and lets the reader search the region word alone, or turn countries back on. */
export function RegionNote({ regions, onToggle }: { regions: SearchRegion[]; onToggle: (expand: boolean) => void }) {
  const text = regionNoteText(regions)
  if (!text) return null
  return (
    <p className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-600">
      <Globe2 size={13} className="text-slate-500" aria-hidden />
      <span>{text.note}</span>
      <span aria-hidden className="text-slate-300">·</span>
      <button
        type="button"
        onClick={() => onToggle(!text.expanded)}
        className="min-h-[24px] rounded font-medium text-purple-accent underline-offset-2 hover:text-purple-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"
      >
        {text.action}
      </button>
    </p>
  )
}
