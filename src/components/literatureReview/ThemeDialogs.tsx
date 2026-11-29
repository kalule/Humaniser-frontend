import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { Modal } from '../ui/Modal'
import type { Evidence, PoolSource, Theme } from '../../lib/literatureReview'
import { chipLabel, plural, quoteLocation, themeCheck } from '../../lib/literatureReviewThemes'
import { btn } from './styles'

/**
 * Merge: pick the theme to fold this one into and see the result before anything changes: the title it keeps, how many sources and points it
 * has. The merged theme keeps the first theme's title (rename it afterwards); the student can undo for a few seconds after confirming.
 */
export function MergeDialog({ theme, themes, onConfirm, onClose }: { theme: Theme; themes: Theme[]; onConfirm: (otherId: string) => void; onClose: () => void }) {
  const others = themes.filter(t => t.id !== theme.id)
  const [otherId, setOtherId] = useState<string>('')
  const other = others.find(t => t.id === otherId)
  const sourceIds = other ? new Set([...theme.sources, ...other.sources].map(s => s.literatureId)) : null
  const points = other ? theme.points.length + other.points.length : 0
  const excluded = other ? themeCheck(theme).excluded + themeCheck(other).excluded : 0

  return (
    <Modal isOpen onClose={onClose} title={`Merge “${theme.title}” with…`} size="md">
      <fieldset className="space-y-1.5">
        <legend className="text-[13px] text-slate-800">Choose the theme to merge with. Both are replaced by one theme.</legend>
        <div className="mt-2 max-h-60 space-y-1 overflow-auto">
          {others.map(o => (
            <label key={o.id} className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 p-2 text-[13px] hover:bg-slate-50">
              <input type="radio" name="lr-merge-with" value={o.id} checked={otherId === o.id} onChange={() => setOtherId(o.id)} className="mt-0.5" />
              <span><span className="font-medium text-slate-900">{o.title}</span><span className="block text-slate-700">{plural(o.sources.length, 'source')} · {themeCheck(o).label}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <div aria-live="polite" className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[13px] text-slate-900">
        {other && sourceIds ? (
          <>
            <p className="font-medium">The merged theme</p>
            <p className="mt-0.5">Title: <span className="font-medium">{theme.title}</span></p>
            <p>{plural(sourceIds.size, 'source')} · {plural(points, 'point')}{excluded > 0 ? ` (${excluded} not verified)` : ''}</p>
            <p className="mt-0.5 text-slate-700">“{other.title}” is folded in. Its points are re-checked against the combined sources.</p>
          </>
        ) : <p className="text-slate-700">Choose a theme to see the result.</p>}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={btn.secondary}>Cancel</button>
        <button type="button" disabled={!other} onClick={() => other && onConfirm(other.id)} className={btn.primary}>Merge themes</button>
      </div>
    </Modal>
  )
}

/**
 * The source record and the passage a point leans on. The quote is shown exactly as it was checked: word for word against the extracted text.
 * This is the extracted record, not the paper's full text; the DOI link opens the paper itself.
 */
export function SourcePassageDialog({ source, themeSource, evidence, extra, onClose }: {
  source: PoolSource | undefined; themeSource: Theme['sources'][number] | undefined; evidence?: Evidence; extra?: Evidence[]; onClose: () => void
}) {
  const title = source?.title ?? themeSource?.title ?? 'A source no longer in the review'
  const authors = source?.authors ?? themeSource?.authors
  const year = source?.year ?? themeSource?.year
  const quotes = [evidence, ...(extra ?? [])].filter((q): q is Evidence => !!q)
  return (
    <Modal isOpen onClose={onClose} title="Source record" size="lg">
      <h3 className="text-[15px] font-semibold text-slate-900 [overflow-wrap:anywhere]">{title}</h3>
      <p className="mt-1 text-[13px] text-slate-800">
        {themeSource ? chipLabel(themeSource) : year ?? ''}{authors ? ` · ${authors}` : ''}{source?.journal ? ` · ${source.journal}` : ''}
      </p>
      {source?.doi ? (
        <p className="mt-1 text-[13px]"><a href={`https://doi.org/${source.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '')}`} target="_blank" rel="noreferrer" className={`${btn.link} inline-flex items-center gap-1`}>Open the paper <ExternalLink size={12} aria-hidden /></a></p>
      ) : null}
      {quotes.length > 0 ? (
        <div className="mt-3 space-y-2">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-700">Passage the point rests on</p>
          {quotes.map((q, i) => (
            <blockquote key={i} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[13px] text-slate-900">
              <mark className="rounded bg-yellow-100 px-0.5 text-slate-900">“{q.quote}”</mark>
              <footer className="mt-1 text-[12px] text-slate-700">Extracted field: {quoteLocation(q.field)}</footer>
            </blockquote>
          ))}
        </div>
      ) : <p className="mt-3 text-[13px] text-slate-700">No quote from this source is stored for this point.</p>}
      <div className="mt-4 flex justify-end"><button type="button" onClick={onClose} className={btn.secondary}>Close</button></div>
    </Modal>
  )
}
