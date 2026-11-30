import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Loader2, Send } from 'lucide-react'
import { cn } from '../../lib/utils'
import { deepResearchApi, type EvidenceQuestion, type GapCandidate, type VerifiedEvidencePackage } from '../../api/deepResearch'
import { MIN_QUESTION_CHARS } from '../../lib/deepResearch'
import type { ResultsCounts } from '../../lib/deepResearchCounts'
import {
  KEY_FINDINGS_SHOWN, NOTICE_LINES_SHOWN, SECTION, noticeLine, type AgainstItem, type Chip, type FindingGroup, type Notice,
} from '../../lib/deepResearchResultsView'
import { bySourceYearDesc, questionAnchor, shortQuestion, stepTitle, verdictOf, type SourceGroup } from '../../lib/deepResearchView'
import { CitationMarker } from './deepResearchParts'
import { SourceList } from './SourceList'

// The sections of the completed results page. One heading style per level, dividers instead of tinted cards, and colour only
// for the few things that are exceptions (Contradicts, No effect, errors).

const h2 = 'text-[16px] font-semibold text-slate-900'
const linkBtn = 'rounded text-[13px] font-medium text-purple-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40'

export function ChipRow({ chips, onOpen, selectedId }: { chips: Chip[]; onOpen: (id: string) => void; selectedId?: string | null }) {
  return <>{chips.map(c => <CitationMarker key={c.id} n={c.n} title={c.title} quote={c.quote} selected={selectedId === c.id} onOpen={() => onOpen(c.id)} />)}</>
}

/** A section whose heading is a button: a quiet row with a count, opening to its content. `preview` stays visible while closed. */
export function Disclosure({ id, title, meta, open, onToggle, preview, children }: {
  id: string; title: string; meta?: string; open: boolean; onToggle: () => void; preview?: ReactNode; children: ReactNode
}) {
  return (
    <section id={id} tabIndex={-1} aria-labelledby={`${id}-h`} className="scroll-mt-20 border-t border-slate-200 pt-4 outline-none">
      <h2 id={`${id}-h`} className={h2}>
        <button type="button" aria-expanded={open} aria-controls={`${id}-body`} onClick={onToggle}
          className="flex w-full items-center justify-between gap-3 rounded py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
          <span>{title}{meta && <span className="ml-2 text-[13px] font-normal text-slate-600">{meta}</span>}</span>
          <ChevronDown size={16} aria-hidden="true" className={cn('shrink-0 text-slate-500 transition-transform', open && 'rotate-180')} />
        </button>
      </h2>
      {!open && preview && <div className="mt-2">{preview}</div>}
      {open && <div id={`${id}-body`} className="mt-3">{children}</div>}
    </section>
  )
}

// ── the answer ──────────────────────────────────────────────────────────────────────────────

export function BottomLine({ text, note, chips, notices, detailsOpen, onToggleDetails, onOpenSource }: {
  text: string | null; note: string; chips: Chip[]; notices: Notice[]
  detailsOpen: boolean; onToggleDetails: () => void; onOpenSource: (id: string) => void
}) {
  const shown = notices.slice(0, NOTICE_LINES_SHOWN)
  const more = notices.slice(NOTICE_LINES_SHOWN)
  return (
    <section id={SECTION.bottom} tabIndex={-1} aria-labelledby="bottom-line-h" className="scroll-mt-20 outline-none">
      <h2 id="bottom-line-h" className={h2}>Bottom line</h2>
      <p className="mt-2 max-w-[68ch] text-[16px] leading-[1.75] text-slate-800">
        {text ? <>{text} <ChipRow chips={chips} onOpen={onOpenSource} /></> : note}
      </p>
      {notices.length > 0 && (
        <div className="mt-4">
          <h3 className="text-[13px] font-semibold text-slate-800">Keep in mind</h3>
          <ul className="mt-1 space-y-1 text-[13px] leading-snug text-slate-600" data-testid="keep-in-mind">
            {shown.map((n, i) => <li key={i}>{noticeLine(n)}</li>)}
            {detailsOpen && more.map((n, i) => <li key={`m${i}`}>{noticeLine(n)}</li>)}
          </ul>
          {more.length > 0 && (
            <button type="button" aria-expanded={detailsOpen} onClick={onToggleDetails} className={cn(linkBtn, 'mt-1')}>
              {detailsOpen ? 'Hide details' : `Details (${more.length} more)`}
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export function KeyFindings({ groups, showAll, onToggleAll, onOpenSource }: {
  groups: FindingGroup[]; showAll: boolean; onToggleAll: () => void; onOpenSource: (id: string) => void
}) {
  if (groups.length === 0) return null
  // The first five findings, in reading order; the rest are one click away, never dropped.
  let left = showAll ? Infinity : KEY_FINDINGS_SHOWN
  const total = groups.reduce((n, g) => n + g.items.length, 0)
  return (
    <section id={SECTION.findings} tabIndex={-1} aria-labelledby="key-findings-h" className="scroll-mt-20 border-t border-slate-200 pt-4 outline-none">
      <h2 id="key-findings-h" className={h2}>Key findings</h2>
      <div className="mt-2 space-y-4">
        {groups.map(g => {
          const items = g.items.slice(0, Math.max(0, left))
          left -= items.length
          if (items.length === 0) return null
          return (
            <div key={g.key}>
              {g.heading && <h3 className="text-[13px] font-semibold text-slate-700">{g.heading}</h3>}
              <ul className="mt-1 space-y-2">
                {items.map((it, i) => (
                  <li key={i} className="max-w-[68ch] text-[15px] leading-[1.7] text-slate-800">{it.text} <ChipRow chips={it.chips} onOpen={onOpenSource} /></li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
      {total > KEY_FINDINGS_SHOWN && (
        <button type="button" aria-expanded={showAll} onClick={onToggleAll} className={cn(linkBtn, 'mt-2')}>
          {showAll ? 'Show fewer findings' : `Show ${total - KEY_FINDINGS_SHOWN} more finding${total - KEY_FINDINGS_SHOWN === 1 ? '' : 's'}`}
        </button>
      )}
    </section>
  )
}

// ── evidence against ────────────────────────────────────────────────────────────────────────

function AgainstList({ items, onOpenSource }: { items: AgainstItem[]; onOpenSource: (id: string) => void }) {
  return (
    <ul className="space-y-3">
      {items.map(it => (
        <li key={it.key} className="max-w-[68ch] text-[14px] leading-relaxed text-slate-800">
          <span className={cn('mr-2 text-[12px] font-semibold', it.kind === 'Contradicts' ? 'text-amber-800' : 'text-sky-800')}>{it.kind}</span>
          {it.inFindings
            ? <span className="text-slate-600">Quoted in key findings. </span>
            : it.text
              ? <>{it.text}{' '}</>
              : <span>{it.title}{it.year ? ` (${it.year})` : ''}{' '}</span>}
          {!it.inFindings && it.quote && <span className="mt-0.5 block text-[13px] italic text-slate-600">&ldquo;{it.quote}&rdquo;</span>}
          <ChipRow chips={it.chips} onOpen={onOpenSource} />
        </li>
      ))}
    </ul>
  )
}

export function EvidenceAgainst({ items, open, onToggle, onOpenSource }: { items: AgainstItem[]; open: boolean; onToggle: () => void; onOpenSource: (id: string) => void }) {
  if (items.length === 0) return null
  const more = items.length - 1
  return (
    <Disclosure id={SECTION.against} title="Evidence that points the other way or finds no effect" meta={`(${items.length})`} open={open} onToggle={onToggle}
      preview={<div><AgainstList items={items.slice(0, 1)} onOpenSource={onOpenSource} />{more > 0 && <p className="mt-2 text-[12px] text-slate-600">{more} more, shown when this section is open.</p>}</div>}>
      <AgainstList items={items} onOpenSource={onOpenSource} />
    </Disclosure>
  )
}

// ── evidence by question ────────────────────────────────────────────────────────────────────

export function EvidenceByQuestion({ researched, unresearched, groups, numbers, openIds, onToggle, onOpenSource, noteFor }: {
  researched: EvidenceQuestion[]; unresearched: EvidenceQuestion[]; groups: SourceGroup[]; numbers: Map<string, number>
  openIds: Set<string>; onToggle: (id: string) => void; onOpenSource: (id: string) => void
  noteFor: (q: EvidenceQuestion) => string
}) {
  if (researched.length === 0 && unresearched.length === 0) return null
  const usedFor = (q: EvidenceQuestion) => groups.filter(g => g.links.some(l => l.questionId === q.id && l.decision === 'Accepted')).sort(bySourceYearDesc)
  const allNotResearched = unresearched.every(q => verdictOf(q) === 'NotResearched')
  return (
    <section id={SECTION.byQuestion} tabIndex={-1} aria-labelledby="by-question-h" className="scroll-mt-20 border-t border-slate-200 pt-4 outline-none">
      <h2 id="by-question-h" className={h2}>Evidence by question</h2>
      <div className="mt-2 divide-y divide-slate-100">
        {researched.map(q => {
          const used = usedFor(q)
          const n = q.acceptedSources ?? used.length
          const open = openIds.has(q.id)
          return (
            <div key={q.id} id={questionAnchor(q.id)} tabIndex={-1} className="scroll-mt-20 outline-none">
              <h3>
                <button type="button" aria-expanded={open} aria-controls={`q-body-${q.id}`} onClick={() => onToggle(q.id)}
                  className="flex w-full items-start justify-between gap-3 rounded py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
                  <span className="min-w-0">
                    <span className="block text-[14px] font-medium leading-snug text-slate-900">{q.question}</span>
                    <span className="mt-0.5 block text-[12px] tabular-nums text-slate-600">{n} source{n === 1 ? '' : 's'} accepted</span>
                  </span>
                  <ChevronDown size={16} aria-hidden="true" className={cn('mt-1 shrink-0 text-slate-500 transition-transform', open && 'rotate-180')} />
                </button>
              </h3>
              {open && (
                <div id={`q-body-${q.id}`} className="pb-3">
                  {verdictOf(q) !== 'Answered' && q.reasons.length > 0 && <p className="mb-1 text-[12px] text-slate-600">{q.reasons.slice(0, 2).join(' ')}</p>}
                  <SourceList items={used} numbers={numbers} variant="compact" idPrefix={`q-${q.id}`} questionId={q.id} onOpen={onOpenSource} label={`Sources for: ${shortQuestion(q.question, 60)}`} />
                </div>
              )}
            </div>
          )
        })}
      </div>
      {unresearched.length > 0 && (
        <div id="not-researched" tabIndex={-1} className="mt-3 scroll-mt-20 outline-none">
          <h3 className="text-[13px] font-semibold text-slate-700">
            {unresearched.length} question{unresearched.length === 1 ? '' : 's'} {allNotResearched ? 'not researched' : 'without accepted evidence'}
          </h3>
          <ul className="mt-1 space-y-1">
            {unresearched.map(q => (
              <li key={q.id} id={questionAnchor(q.id)} tabIndex={-1} className="scroll-mt-20 text-[13px] text-slate-600 outline-none">
                {q.question} <span className="text-slate-500">&mdash; {noteFor(q)}</span>
                {verdictOf(q) === 'OffTopic' && q.offTopicQuery && <span className="mt-0.5 block break-words text-[12px]">Search used: <code className="font-mono">{q.offTopicQuery}</code></span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

// ── gaps ────────────────────────────────────────────────────────────────────────────────────

export function Gaps({ gaps, candidates, open, onToggle }: {
  gaps: { question: string; reason: string }[]; candidates: GapCandidate[]; open: boolean; onToggle: () => void
}) {
  const leads = candidates.filter(c => c.status === 'GapCandidate').flatMap(c => c.reasons)
  if (gaps.length === 0 && leads.length === 0) return null
  return (
    <Disclosure id={SECTION.gaps} title="What this does not cover" open={open} onToggle={onToggle}>
      {gaps.length > 0 && (
        <ul className="space-y-2">
          {gaps.map((g, i) => <li key={i} className="text-[13px] text-slate-800"><span className="font-medium">{g.question}</span><span className="block text-slate-600">{g.reason}</span></li>)}
        </ul>
      )}
      {leads.length > 0 && (
        <div className={gaps.length > 0 ? 'mt-4' : undefined}>
          <h3 className="text-[13px] font-semibold text-slate-700">Possible gaps</h3>
          <p className="text-[12px] text-slate-600">Leads based on what this search found, not proof that nothing has been published.</p>
          <ul className="mt-1 space-y-1 text-[13px] text-slate-800">{leads.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </div>
      )}
    </Disclosure>
  )
}

// ── how this was researched ─────────────────────────────────────────────────────────────────

type LogState = { status: 'idle' | 'loading' | 'error' } | { status: 'ok'; pkg: VerifiedEvidencePackage }

export function HowResearched({ sessionId, questions, counts, searchesRun, open, onToggle }: {
  sessionId: string; questions: EvidenceQuestion[]; counts: ResultsCounts; searchesRun: number; open: boolean; onToggle: () => void
}) {
  const [log, setLog] = useState<LogState>({ status: 'idle' })
  const [technical, setTechnical] = useState(false)
  // The queries come from the evidence package; it is fetched when the section is first opened, not on every page view.
  const requested = useRef(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    if (!open || requested.current) return
    requested.current = true
    setLog({ status: 'loading' })
    deepResearchApi.evidencePackage(sessionId)
      .then(pkg => { if (alive.current) setLog({ status: 'ok', pkg }) })
      .catch(() => { if (alive.current) setLog({ status: 'error' }) })
  }, [open, sessionId])

  const funnel: [string, number][] = [
    ['Found', counts.found], ['Off-topic', counts.offTopic], ['Left out', counts.leftOut], ['Accepted', counts.accepted],
    ['Cited', counts.cited], ['Contradict', counts.contradicts], ['No effect', counts.noEffect],
  ]
  const usage = log.status === 'ok' ? log.pkg.usage : null
  const summary = usage
    ? `${usage.searches} search${usage.searches === 1 ? '' : 'es'} · ${usage.llmCalls} AI call${usage.llmCalls === 1 ? '' : 's'} · ${Math.round(usage.elapsedSeconds)} seconds`
    : `${searchesRun} search${searchesRun === 1 ? '' : 'es'}`
  return (
    <Disclosure id={SECTION.method} title="How this was researched" meta={summary} open={open} onToggle={onToggle}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-[13px] sm:grid-cols-4" aria-label="Where the sources went">
        {funnel.map(([label, n]) => (
          <div key={label} className="flex items-baseline justify-between gap-2 border-b border-slate-100 py-1">
            <dt className="text-slate-600">{label}</dt><dd className="font-semibold tabular-nums text-slate-900">{n}</dd>
          </div>
        ))}
      </dl>
      {log.status === 'loading' && <div className="flex justify-center py-4"><Loader2 className="animate-spin text-slate-500" aria-label="Loading the search log" /></div>}
      {log.status === 'error' && <p className="mt-3 text-[13px] text-slate-600">The search log could not be loaded. Try again in a moment.</p>}
      {log.status === 'ok' && (log.pkg.searchCoverage.length === 0
        ? <p className="mt-3 text-[13px] text-slate-600">No searches were recorded.</p>
        : (
          <>
            <ul className="mt-3">
              {log.pkg.searchCoverage.map((s, i) => {
                const q = questions.find(x => x.id === s.questionId)
                return (
                  <li key={i} className="border-t border-slate-100 py-2 first:border-t-0">
                    <p className="text-[12px] font-semibold text-slate-700">{s.contradictionSearch ? 'Search for disagreement' : 'Search'}{q ? ` · ${stepTitle(q)}` : ''}</p>
                    <p className="mt-0.5 break-words font-mono text-[12px] text-slate-700">{s.query}</p>
                    <p className="mt-0.5 text-[12px] text-slate-600">{s.newCandidates} new source{s.newCandidates === 1 ? '' : 's'}, {s.duplicates} already seen</p>
                    {technical && (
                      <p className="mt-0.5 text-[12px] text-slate-500" data-testid="provider-diagnostics">
                        {s.providers.map(p => `${p.provider}: ${p.outcome === 'Results' ? `${p.results} results` : p.outcome}`).join(', ')}
                      </p>
                    )}
                  </li>
                )
              })}
            </ul>
            <button type="button" aria-expanded={technical} onClick={() => setTechnical(v => !v)} className={cn(linkBtn, 'mt-2')}>Technical details</button>
          </>
        ))}
    </Disclosure>
  )
}

// ── follow-up ───────────────────────────────────────────────────────────────────────────────

export function FollowUpBox({ suggestions, onAsk }: { suggestions: string[]; onAsk: (question: string) => void }) {
  const [text, setText] = useState('')
  const ok = text.trim().length >= MIN_QUESTION_CHARS
  const usable = suggestions.filter(q => q.trim().length >= MIN_QUESTION_CHARS).slice(0, 3)
  return (
    <section id="report-followup" aria-labelledby="followup-h" className="border-t border-slate-200 pt-4">
      <h2 id="followup-h" className={h2}>Ask a follow-up</h2>
      <p className="mt-0.5 text-[13px] text-slate-600">It runs as a new research session, with your question filled in so you can edit it first.</p>
      {usable.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Suggested follow-ups">
          {usable.map(q => (
            <button key={q} type="button" onClick={() => setText(q)} title={q}
              className="max-w-full truncate rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[12px] text-slate-700 hover:border-purple-accent hover:text-purple-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">{q}</button>
          ))}
        </div>
      )}
      <form className="mt-2 flex gap-2" onSubmit={e => { e.preventDefault(); if (ok) onAsk(text.trim()) }}>
        <label htmlFor="report-followup-input" className="sr-only">Follow-up question</label>
        <input id="report-followup-input" value={text} onChange={e => setText(e.target.value)} maxLength={1500} placeholder="e.g. Does this hold for first-year students?"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-[13px] text-slate-800 outline-none focus:border-purple-accent focus-visible:ring-2 focus-visible:ring-purple-accent/30" />
        <button type="submit" disabled={!ok}
          className={cn('inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-4 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/50',
            ok ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50' : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500')}>
          <Send size={13} aria-hidden="true" /> Ask
        </button>
      </form>
    </section>
  )
}
