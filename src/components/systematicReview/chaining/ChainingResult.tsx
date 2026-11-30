import { formatDate } from '../../../lib/utils'
import {
  addedSentence, capNote, directionLabel, foundSentence, removalBreakdown, seedProblemNote,
} from '../../../lib/chainingAids'
import type { SnowballResult } from '../../../types/systematicReview'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * What the last search found, in the words a methods section would use, with what it could not do said plainly (capped lists, studies
 * that failed or were not found, a search that was stopped). The next action is screening the new records, not re-running deduplication:
 * each run de-duplicates what it adds.
 */
export function ChainingResult({ result, toScreen, onScreen }: { result: SnowballResult; toScreen: number; onScreen: () => void }) {
  const added = addedSentence(result)
  const removed = removalBreakdown(result)
  const cap = capNote(result)
  const problems = seedProblemNote(result)
  const remaining = result.seedsRemaining ?? 0

  return (
    <section aria-labelledby="sr-chain-result" className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 id="sr-chain-result" className="text-[15px] font-semibold text-slate-900">
        Last search{result.ranAt ? <span className="font-normal text-slate-700"> · {formatDate(result.ranAt)}</span> : null}
      </h3>
      <p className="mt-0.5 text-[13px] text-slate-700">
        {directionLabel(result.backward ?? true, result.forward ?? true)} · {plural(result.sourcePapersProcessed, 'study', 'studies')} searched in OpenAlex
      </p>

      <p className="mt-2 text-[14px] text-slate-900">{foundSentence(result)}</p>
      {added && <p className="mt-0.5 text-[14px] text-slate-900">{added}</p>}
      {removed && <p className="mt-0.5 text-[13px] text-slate-800">Removed by your filters: {removed}.</p>}
      {result.abstractsRecovered > 0 && (
        <p className="mt-0.5 text-[13px] text-slate-800">
          {plural(result.abstractsRecovered, 'added paper')} arrived without an abstract and had one recovered from PubMed or Crossref.
        </p>
      )}

      <div className="mt-3 space-y-2">
        {result.cancelled && <Notice tone="info" role="status">You stopped this search. What it had found is kept; the studies it had not reached were not searched.</Notice>}
        {cap && <Notice tone="warning">{cap}</Notice>}
        {problems && <Notice tone="warning">{problems}</Notice>}
        {remaining > 0 && (
          <Notice tone="info">{plural(remaining, 'included study', 'included studies')} {remaining === 1 ? 'has' : 'have'} not been searched yet. Select {remaining === 1 ? 'it' : 'them'} above and search again.</Notice>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {toScreen > 0 ? (
          <>
            <button type="button" className={btn.primary} onClick={onScreen}>Screen the {toScreen} new {toScreen === 1 ? 'record' : 'records'}</button>
            <span className="text-[13px] text-slate-700">They are already checked against the records you have. Screen them at title and abstract like the rest.</span>
          </>
        ) : (
          <p className="text-[13px] text-slate-700">{result.newPapersAdded === 0 ? 'Nothing new to screen from this search.' : 'The records this search added have been screened.'}</p>
        )}
      </div>
    </section>
  )
}
