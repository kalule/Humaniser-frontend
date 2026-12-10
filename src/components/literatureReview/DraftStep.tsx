import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Circle, CircleSlash, History, Pencil, PenLine, RefreshCw, Trash2 } from 'lucide-react'
import { literatureReviewApi } from '../../api/literatureReview'
import {
  errorMessage, fromEditable, gateRefusal, isRunActive, shortCite, toEditable,
  type Outline, type OutlineSection, type PoolSource, type Review, type SearchStrategy, type Section, type SectionVersion, type Theme,
} from '../../lib/literatureReview'
import {
  STATE_LABEL, WORD_TARGET_HELP, adoptBaselines, costLabel, creditSummary, displayTitle, footerSummary, isCharged, loadAccepted, loadBaselines, loadReviewed,
  plainText, plural, quotesFor, saveAccepted, saveBaselines, saveReviewed, sectionSignature, sectionState, serverTracked, staleCodes, staleCost, whenLabel, wordLabel, wordState, wordTotals,
  type Baselines, type SectionState,
} from '../../lib/literatureReviewDraft'
import { useAuthStore } from '../../store/authStore'
import { cn } from '../../lib/utils'
import { Loading, Notice, Panel, RunBanner } from './ui'
import { btn, inputClass } from './styles'
import { useRunPoll } from '../../hooks/useRunPoll'
import { useConfirm } from '../ui/ConfirmDialog'
import { TextLevelBadge, TextLevelSummary } from './TextLevel'
import { StepFooter } from './StepFooter'
import { hasUnlimitedCredits } from '../../lib/usageMeter'
import { createCiteRenderer, type CitePiece, type CiteRenderer, type CiteSegment } from '../../lib/citeTokens'

/** What the server charges for one model-written section (LiteratureReviewStudio:DraftCreditsPerSection). */
const CREDITS_PER_SECTION = 4

// Icon plus text, never colour alone. Tones are dark-on-light to stay above WCAG AA contrast.
const STATE_STYLE: Record<SectionState, { tone: string; icon: typeof Circle }> = {
  notDrafted: { tone: 'border-slate-400 bg-slate-100 text-slate-900', icon: Circle },
  noEvidence: { tone: 'border-amber-500 bg-amber-50 text-amber-950', icon: CircleSlash },
  drafted: { tone: 'border-green-600 bg-green-50 text-green-950', icon: CheckCircle2 },
  edited: { tone: 'border-purple-400 bg-purple-50 text-purple-950', icon: PenLine },
  stale: { tone: 'border-amber-500 bg-amber-50 text-amber-950', icon: AlertTriangle },
  reviewed: { tone: 'border-green-700 bg-green-100 text-green-950', icon: CheckCircle2 },
}

function StatePill({ state }: { state: SectionState }) {
  const { tone, icon: Icon } = STATE_STYLE[state]
  return <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-medium', tone)}><Icon size={12} aria-hidden />{STATE_LABEL[state]}</span>
}

const secId = (code: string) => `lr-sec-${code}`

/**
 * Step 5: the draft. Each section is written only from checked points and may cite only the review's sources; every new draft is
 * checked straight away. A section navigator, a live summary of what was written and charged, word-count guidance, safe regeneration
 * and citation popovers sit around the section cards. Review marks, stale flags and "accept length" are kept in this browser until
 * the server has fields for them.
 */
export function DraftStep({ review, onChanged, onNext, onBack, onAddEvidence }: {
  review: Review; onChanged: () => void; onNext: () => void; onBack?: () => void; onAddEvidence?: () => void
}) {
  const unlimited = useAuthStore(s => hasUnlimitedCredits(s.user?.creditsLimit))
  const [outline, setOutline] = useState<Outline | null | undefined>(undefined)
  const [sections, setSections] = useState<Section[]>([])
  const [pool, setPool] = useState<PoolSource[]>([])
  const [themes, setThemes] = useState<Theme[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [editingOutline, setEditingOutline] = useState(false)
  const [showOutline, setShowOutline] = useState(false)
  const [announce, setAnnounce] = useState('')
  const [reviewed, setReviewed] = useState<Set<string>>(() => loadReviewed(review.id))
  const [accepted, setAccepted] = useState<Set<string>>(() => loadAccepted(review.id))
  const [baselines, setBaselines] = useState<Baselines>(() => loadBaselines(review.id))
  const [queue, setQueue] = useState<string[]>([])
  const regenCodes = useRef<Set<string>>(new Set())
  const { confirm, dialog } = useConfirm()

  const load = useCallback(async () => {
    try {
      const [o, s, p, t] = await Promise.all([
        literatureReviewApi.outline(review.id), literatureReviewApi.sections(review.id), literatureReviewApi.sources(review.id),
        literatureReviewApi.themes(review.id).catch(() => [] as Theme[]),
      ])
      setOutline(o); setSections(s); setPool(p); setThemes(t)
      return { o, s }
    } catch (e) { setError(errorMessage(e, 'The draft could not be loaded.')); return null }
  }, [review.id])
  useEffect(() => { void load() }, [load])

  // A written section adopts the outline it was written from the first time it is seen; after a regeneration it adopts the new one.
  const applyBaselines = useCallback((o: Outline | null, s: Section[], regenerated: ReadonlySet<string>) => {
    if (!o) return
    setBaselines(prev => {
      const next = adoptBaselines(o.sections, s, prev)
      for (const code of regenerated) { const os = o.sections.find(x => x.code === code); if (os) next[code] = sectionSignature(os) }
      saveBaselines(review.id, next)
      return next
    })
  }, [review.id])
  useEffect(() => { if (outline) applyBaselines(outline, sections, new Set()) }, [outline, sections, applyBaselines])

  const fetchRun = useCallback(() => literatureReviewApi.latestRun(review.id, 'Draft'), [review.id])
  const { run, setRun } = useRunPoll(fetchRun, () => {
    void load().then(r => {
      const regenerated = new Set(regenCodes.current); regenCodes.current.clear()
      if (r) applyBaselines(r.o, r.s, regenerated)
      setAnnounce('Drafting finished.')
    })
    onChanged()
  })
  const running = isRunActive(run)
  // Show each section as it is written: without this, every section read "Not written" until the whole run (and its check) ended.
  const progress = running ? `${run?.stage ?? ''}|${run?.done ?? 0}` : null
  // Only the sections change while drafting runs (G2, review 398a5e8f): reload just them on each progress step; the outline, sources and themes
  // are reloaded once, when the run ends (above).
  const loadSections = useCallback(() => { literatureReviewApi.sections(review.id).then(setSections).catch(() => undefined) }, [review.id])
  useEffect(() => { if (progress) { loadSections(); setAnnounce(run?.stage ? `Drafting: ${run.stage}` : 'Drafting') } }, [progress, loadSections, run?.stage])

  const start = async (fn: () => Promise<Awaited<ReturnType<typeof literatureReviewApi.draftAll>>>): Promise<boolean> => {
    setBusy(true)
    setError(null)
    try {
      // Source gate: too few sources for the review, or a theme on too few. The student may continue anyway; that is recorded.
      for (let attempt = 0; ; attempt++) {
        try { setRun(await fn()); return true } catch (e) {
          const refusal = gateRefusal(e)
          if (!refusal || attempt >= 2) throw e
          const ok = await confirm({
            title: refusal === 'SOURCE_GATE' ? 'Too few sources for a review of this length'
              : refusal === 'CORE_EVIDENCE_GATE' ? 'Too few sources from the setting you are asking about' : 'Some themes rest on too few sources',
            message: errorMessage(e, 'This review has fewer sources than it usually needs.'),
            confirmLabel: 'Continue anyway',
          })
          if (!ok) return false
          await literatureReviewApi.overrideSourceGate(review.id, refusal === 'SOURCE_GATE' ? 'SourceMinimum' : refusal === 'CORE_EVIDENCE_GATE' ? 'CoreMinimum' : 'ThinTheme')
        }
      }
    } catch (e) { setError(errorMessage(e, 'Drafting could not be started.')); return false } finally { setBusy(false) }
  }

  // Regenerating the stale sections runs them one after another: the server drafts one section per run.
  useEffect(() => {
    if (queue.length === 0 || running || busy) return
    const [code, ...rest] = queue
    setQueue(rest)
    regenCodes.current.add(code)
    void start(() => literatureReviewApi.draftSection(review.id, code)).then(ok => { if (!ok) setQueue([]) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue, running, busy])

  // A server that keeps section history says itself which sections are stale, reviewed and length-accepted; an older one is read from this browser.
  const tracked = serverTracked(sections)
  const localStale = useMemo(() => staleCodes(outline?.sections ?? [], sections, baselines), [outline, sections, baselines])
  const stale = useMemo(() => tracked ? new Set(sections.filter(s => s.stale).map(s => s.code)) : localStale, [tracked, sections, localStale])
  const reviewedSet = useMemo(() => tracked ? new Set(sections.filter(s => s.reviewed).map(s => s.code)) : reviewed, [tracked, sections, reviewed])
  const acceptedSet = useMemo(() => tracked ? new Set(sections.filter(s => s.lengthAccepted).map(s => s.code)) : accepted, [tracked, sections, accepted])
  const summary = useMemo(() => creditSummary(sections, CREDITS_PER_SECTION, unlimited), [sections, unlimited])
  const totals = useMemo(() => wordTotals(sections), [sections])
  const poolById = useMemo(() => new Map(pool.map(p => [p.id, p])), [pool])
  // Citations in the review's own style, numbered across the whole review in outline order, as the export prints them (A1/A2/A4).
  const cite = useMemo(() => {
    const order = new Map((outline?.sections ?? []).map((o, i) => [o.code, i]))
    const texts = [...sections].sort((a, b) => (order.get(a.code) ?? 1e6) - (order.get(b.code) ?? 1e6)).map(s => s.text)
    return createCiteRenderer(texts, pool, review.citationStyle)
  }, [outline, sections, pool, review.citationStyle])

  const replaceSection = (updated: Section) => setSections(list => list.map(x => x.code === updated.code ? updated : x))
  const setMark = (code: string, on: boolean) => {
    if (tracked) {
      setSections(list => list.map(x => x.code === code ? { ...x, reviewed: on } : x))
      literatureReviewApi.setSectionState(review.id, code, { reviewed: on }).then(replaceSection).catch(e => { setError(errorMessage(e, 'The review mark could not be saved.')); void load() })
      return
    }
    setReviewed(prev => { const next = new Set(prev); if (on) next.add(code); else next.delete(code); saveReviewed(review.id, next); return next })
  }
  const acceptLength = (code: string) => {
    if (tracked) {
      setSections(list => list.map(x => x.code === code ? { ...x, lengthAccepted: true } : x))
      literatureReviewApi.setSectionState(review.id, code, { lengthAccepted: true }).then(replaceSection).catch(e => { setError(errorMessage(e, 'The length could not be saved.')); void load() })
      return
    }
    setAccepted(prev => { const next = new Set(prev).add(code); saveAccepted(review.id, next); return next })
  }
  const restore = async (s: Section, version: SectionVersion) => {
    try {
      replaceSection(await literatureReviewApi.restoreSectionVersion(review.id, s.code, version.id))
      setAnnounce(`Restored an earlier version of ${s.title}.`); onChanged()
    } catch (e) { setError(errorMessage(e, 'That version could not be restored.')) }
  }

  const regenerate = async (s: Section) => {
    const charged = isCharged(s.kind)
    const edited = s.status === 'Edited'
    const ok = await confirm({
      title: `Regenerate "${s.title}"?`,
      message: <>
        {charged ? `This costs ${costLabel(CREDITS_PER_SECTION, unlimited)}${unlimited ? '.' : ' and is charged only if a draft is written.'}` : 'This section is written from your records, so there is no charge.'}
        {' '}The current text{edited ? ', including your edits,' : ''} will be replaced.{' '}
        {tracked ? 'It is kept in the section\u2019s history (the last five versions), so you can restore it.' : 'There is no version history on this server, so copy anything you want to keep first.'}
      </>,
      confirmLabel: 'Regenerate', cancelLabel: 'Cancel', tone: 'warning',
    })
    if (!ok) return
    regenCodes.current.add(s.code)
    if (!tracked) setMark(s.code, false)
    void start(() => literatureReviewApi.draftSection(review.id, s.code))
  }

  const regenerateStale = async () => {
    const { count, credits, edited } = staleCost(sections, stale, CREDITS_PER_SECTION)
    const ok = await confirm({
      title: `Regenerate ${count} stale ${plural(count, 'section')}?`,
      message: <>
        {credits > 0 ? `Cost: ${costLabel(credits, unlimited)}${unlimited ? '.' : ' at most.'}` : 'No charge.'} Each section is rewritten from its current outline entry and evidence.
        {edited.length > 0 ? ` You edited ${edited.map(s => `"${s.title}"`).join(', ')}; ${plural(edited.length, 'that edit', 'those edits')} will be replaced.` : ''}
      </>,
      confirmLabel: 'Regenerate', cancelLabel: 'Cancel', tone: 'warning',
    })
    if (!ok) return
    setQueue(sections.filter(s => stale.has(s.code)).map(s => s.code))
  }

  const jump = (code: string) => {
    const el = document.getElementById(secId(code))
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    el?.focus?.({ preventScroll: true })
  }
  // "Go to section" on the Review step links here with #lr-sec-<code>: once that section is on the page, bring it into view.
  const sectionCount = sections.length
  useEffect(() => {
    const hash = typeof window === 'undefined' ? '' : window.location.hash
    if (!hash.startsWith('#lr-sec-') || sectionCount === 0) return
    const code = decodeURIComponent(hash.slice('#lr-sec-'.length))
    if (document.getElementById(secId(code))) jump(code)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- jump only reads the DOM
  }, [sectionCount])

  if (outline === undefined && !error) return <Panel><Loading /></Panel>
  if (!outline) return <Panel title="Draft" id="lr-draft"><Notice>Build the outline in the Themes step first.</Notice></Panel>
  const unwritten = sections.filter(s => s.status === 'NotDrafted' || s.status === 'Failed').length
  const anyWritten = summary.writtenCount > 0
  const outlineByCode = new Map(outline.sections.map(o => [o.code, o]))
  const busyAll = busy || running || queue.length > 0
  const draftRemaining = () => void start(() => literatureReviewApi.draftAll(review.id))

  const navItems = sections.map(s => ({ s, state: sectionState(s, { stale: stale.has(s.code), reviewed: reviewedSet.has(s.code) }) }))
  const nav = (label: string) => (
    <nav aria-label={label}>
      <ol className="space-y-0.5">
        {navItems.map(({ s, state }, i) => {
          const { icon: Icon, tone } = STATE_STYLE[state]
          return (
            <li key={s.code}>
              <button type="button" onClick={() => jump(s.code)} className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-slate-900 outline-none hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-purple-accent/40">
                <Icon size={14} className={cn('mt-0.5 shrink-0 rounded-full', tone.split(' ').find(c => c.startsWith('text-')))} aria-hidden />
                <span className="min-w-0 flex-1"><span className="text-slate-700">{i + 1}. </span>{s.title}<span className="sr-only"> ({STATE_LABEL[state]})</span></span>
              </button>
            </li>
          )
        })}
      </ol>
      <button type="button" onClick={() => { setShowOutline(true); setEditingOutline(true) }} className={cn(btn.small, 'mt-2 w-full justify-center')}>Edit outline</button>
    </nav>
  )

  const staleInfo = staleCost(sections, stale, CREDITS_PER_SECTION)

  return (
    <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="hidden lg:block">
        <div className="sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-2">
          <p className="px-2 pb-1 text-[12px] font-semibold uppercase tracking-wide text-slate-700">Sections</p>
          {nav('Sections')}
        </div>
      </aside>

      <div className="min-w-0 space-y-4">
        <details className="rounded-xl border border-slate-200 bg-white p-2 lg:hidden">
          <summary className="cursor-pointer px-2 py-1 text-[14px] font-medium text-slate-900">Sections ({sections.length})</summary>
          <div className="mt-1">{nav('Sections (menu)')}</div>
        </details>

        <div role="status" aria-live="polite" className="sr-only">{announce}</div>

        {(!anyWritten || showOutline || editingOutline) ? (
          <Panel title="Outline" id="lr-outline" description={`${outline.sections.length} sections · about ${outline.totalWords.toLocaleString()} words`}
            actions={<button type="button" onClick={() => setEditingOutline(v => !v)} className={btn.secondary} aria-expanded={editingOutline}>{editingOutline ? 'Close' : 'Edit outline'}</button>}>
            {editingOutline ? <OutlineEditor reviewId={review.id} outline={outline} onSaved={o => { setOutline(o); setEditingOutline(false); void load() }} />
              : <ol className="list-decimal space-y-0.5 pl-5 text-[13px] text-slate-900">{outline.sections.map(s => <li key={s.code ?? s.title}>{s.title}</li>)}</ol>}
          </Panel>
        ) : null}

        <Panel title="Draft" id="lr-draft"
          description={unlimited ? 'Each section uses only checked evidence from your sources. Drafting is included in your plan.'
            : `Each section uses only checked evidence from your sources. A written section costs ${CREDITS_PER_SECTION} credits; the search and source sections are written from your records and are free.`}
          actions={anyWritten && unwritten > 0
            ? <button type="button" onClick={draftRemaining} disabled={busyAll} className={btn.secondary}>Draft {unwritten} remaining {plural(unwritten, 'section')}</button> : undefined}>
          <RunBanner run={run} label="Drafting" />
          {anyWritten && !running ? <p className="mt-2 text-[13px] text-slate-900" data-testid="credit-summary">{summary.text}</p> : null}
          {anyWritten ? (
            <p className="mt-1 text-[13px] text-slate-800" data-testid="word-total">
              Total {totals.words.toLocaleString()} {plural(totals.words, 'word')} · outline target ~{totals.target.toLocaleString()}
              <button type="button" className={cn(btn.link, 'ml-2 text-[13px]')} onClick={() => setShowOutline(v => !v)} aria-expanded={showOutline}>{showOutline ? 'Hide outline' : 'Show outline'}</button>
            </p>
          ) : null}
          <div className="mt-2"><TextLevelSummary reviewId={review.id} pool={pool} /></div>
          {error ? <div className="mt-2"><Notice tone="error">{error}</Notice></div> : null}
        </Panel>

        {staleInfo.count > 0 ? (
          <Notice tone="warning" role="status">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{staleInfo.count} {plural(staleInfo.count, 'section needs', 'sections need')} regenerating: the outline changed after {plural(staleInfo.count, 'it was', 'they were')} written.</span>
              <button type="button" onClick={() => void regenerateStale()} disabled={busyAll} className={btn.small}><RefreshCw size={13} aria-hidden /> Regenerate stale sections · {staleInfo.credits > 0 ? costLabel(staleInfo.credits, unlimited) : 'no charge'}</button>
            </div>
          </Notice>
        ) : null}

        {sections.map(s => (
          <SectionCard key={s.code} reviewId={review.id} section={s} poolById={poolById} cite={cite} themes={themes} themeIds={outlineByCode.get(s.code)?.themeIds ?? []}
            busy={busyAll} stale={stale.has(s.code)} reviewed={reviewedSet.has(s.code)} accepted={acceptedSet.has(s.code)} unlimited={unlimited}
            history={tracked} onRestore={v => void restore(s, v)}
            onRegenerate={() => void regenerate(s)} onDraft={() => void start(() => literatureReviewApi.draftSection(review.id, s.code))}
            onMark={on => setMark(s.code, on)} onAcceptLength={() => acceptLength(s.code)} onAddEvidence={onAddEvidence}
            onSaved={updated => { replaceSection(updated); if (!tracked) setMark(updated.code, true); setAnnounce(`Saved ${updated.title}.`); onChanged() }} />
        ))}
        {dialog}

        <StepFooter
          onBack={onBack} backHint="to themes"
          summary={anyWritten ? footerSummary(sections, reviewedSet, stale) : undefined}
          reason={!anyWritten && running ? 'Drafting is under way.' : undefined}
          primaryLabel={anyWritten ? 'Continue to review' : `Draft ${unwritten} ${plural(unwritten, 'section')}`}
          onPrimary={anyWritten ? onNext : draftRemaining}
          primaryDisabled={!anyWritten && (busyAll || unwritten === 0)}
        />
      </div>
    </div>
  )
}

/** One citation as the review's style prints it. Each source inside a bracket is its own chip; a chip opens the source and its checked passages. */
function CitationText({ segment, poolById, quotesOf }: {
  segment: Extract<CiteSegment, { kind: 'cite' }>; poolById: Map<string, PoolSource>; quotesOf: (sourceId: string) => { quote: string; field: string }[]
}) {
  const chip = (piece: Extract<CitePiece, { kind: 'source' | 'group' }>, key: number) => (
    <CitationChip key={key} label={piece.text} sourceIds={piece.kind === 'source' ? [piece.sourceId] : piece.sourceIds} poolById={poolById} quotesOf={quotesOf} />)
  return <>
    {segment.pieces.map((piece, i) => piece.kind === 'text' ? <Fragment key={i}>{piece.text}</Fragment> : chip(piece, i))}
    {segment.unknownIds.map(id => <span key={id} className="mx-0.5 rounded bg-red-100 px-1 text-[12px] text-red-900" title="This citation is not a source in the review">not in the review: {id}</span>)}
  </>
}

function CitationChip({ label, sourceIds, poolById, quotesOf }: {
  label: string; sourceIds: string[]; poolById: Map<string, PoolSource>; quotesOf: (sourceId: string) => { quote: string; field: string }[]
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])
  return (
    <span ref={ref} className="relative inline" onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}>
      <button type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(v => !v)}
        className="rounded px-0.5 text-purple-950 underline decoration-purple-400 decoration-dotted underline-offset-2 outline-none hover:bg-purple-100 focus-visible:ring-2 focus-visible:ring-purple-accent/50">{label}</button>
      {open ? (
        <span role="dialog" aria-label={`Source for ${label}`} className="absolute left-0 top-full z-30 mt-1 block w-72 rounded-lg border border-slate-300 bg-white p-3 text-left text-[12px] font-normal leading-snug text-slate-900 shadow-lg">
          {sourceIds.map(id => {
            const source = poolById.get(id)
            const quotes = quotesOf(id)
            return <span key={id} className="mb-2 block border-b border-slate-100 pb-2 last:mb-0 last:border-b-0 last:pb-0">
              {source ? <>
                <span className="block font-semibold">{displayTitle(source.title)}</span>
                <span className="mt-0.5 block text-slate-800">{source.authors || 'Unknown authors'}{source.year ? ` (${source.year})` : ''}{source.journal ? `, ${source.journal}` : ''}</span>
                {quotes.length > 0 ? <span className="mt-2 block"><span className="block font-medium">Checked passage{quotes.length === 1 ? '' : 's'} from this source</span>
                  {quotes.map((q, i) => <span key={i} className="mt-1 block border-l-2 border-purple-300 pl-2 italic">&ldquo;{q.quote}&rdquo; <span className="not-italic text-slate-700">({q.field})</span></span>)}</span>
                  : <span className="mt-2 block text-slate-700">No checked passage is stored for this section&rsquo;s themes.</span>}
                {source.doi ? <a href={`https://doi.org/${source.doi}`} target="_blank" rel="noreferrer" className={cn(btn.link, 'mt-2 inline-block')}>Open source</a> : null}
              </> : <span>This source is no longer in the review.</span>}
            </span>
          })}
          <button type="button" onClick={() => setOpen(false)} className={cn(btn.small, 'mt-2')}>Close</button>
        </span>
      ) : null}
    </span>
  )
}

function SectionCard({ reviewId, section, poolById, cite, themes, themeIds, busy, stale, reviewed, accepted, unlimited, history, onRestore, onRegenerate, onDraft, onMark, onAcceptLength, onAddEvidence, onSaved }: {
  reviewId: string; section: Section; poolById: Map<string, PoolSource>; cite: CiteRenderer; themes: Theme[]; themeIds: string[]; busy: boolean; stale: boolean; reviewed: boolean
  accepted: boolean; unlimited: boolean; history: boolean; onRestore: (v: SectionVersion) => void; onRegenerate: () => void; onDraft: () => void; onMark: (on: boolean) => void; onAcceptLength: () => void
  onAddEvidence?: () => void; onSaved: (s: Section) => void
}) {
  const [editing, setEditing] = useState<{ text: string; sources: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const state = sectionState(section, { stale, reviewed })
  const words = wordState(section, accepted)
  const save = async () => {
    if (!editing) return
    setError(null)
    try { onSaved(await literatureReviewApi.editSection(reviewId, section.code, fromEditable(editing.text, editing.sources))); setEditing(null) }
    catch (e) { setError(errorMessage(e, 'The section could not be saved.')) }
  }
  const noEvidence = state === 'noEvidence'
  return (
    <article id={secId(section.code)} tabIndex={-1} className="scroll-mt-4 rounded-xl border border-slate-200 bg-white p-4 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40" aria-labelledby={`${secId(section.code)}-title`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 id={`${secId(section.code)}-title`} className="text-[15px] font-semibold text-slate-900">{section.title}</h3>
        <div className="flex flex-wrap items-center gap-2">
          {section.text ? (
            <span className="text-[13px] text-slate-800" title={WORD_TARGET_HELP}>
              {wordLabel(section)}
              {words === 'over' ? <span className="ml-1 font-medium text-amber-900"> · over target</span> : words === 'under' ? <span className="ml-1 font-medium text-amber-900"> · under target</span> : null}
            </span>
          ) : null}
          <StatePill state={state} />
        </div>
      </div>
      {section.failureReason ? <p className="mt-1 text-[13px] text-amber-950">{section.failureReason}</p> : null}
      {stale ? <p className="mt-1 text-[13px] text-amber-950">The outline entry for this section changed after it was written. Regenerate it to match.</p> : null}
      {error ? <div className="mt-2"><Notice tone="error">{error}</Notice></div> : null}

      {editing ? (
        <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
          <div>
            <label htmlFor={`lr-edit-${section.code}`} className="sr-only">Text of {section.title}</label>
            <textarea id={`lr-edit-${section.code}`} rows={14} value={editing.text} onChange={e => setEditing({ ...editing, text: e.target.value })} className={inputClass + ' font-[inherit] leading-relaxed'} />
            <p className="mt-1 text-[12px] text-slate-700">Citations show as [@1], [@2] … ([@n1] where the authors are the subject: "Kelly et al. (2019) report"). Keep them to keep each claim tied to its source; a number not in the list is flagged when the review is checked.</p>
            <div className="mt-2 flex gap-2"><button type="button" onClick={() => void save()} className={btn.small}>Save</button><button type="button" onClick={() => setEditing(null)} className={btn.small}>Cancel</button></div>
          </div>
          <ol className="list-none space-y-1 text-[12px] text-slate-900" aria-label="Citation numbers">
            {editing.sources.map((id, i) => <li key={id}><span className="font-semibold">[@{i + 1}]</span> {shortCite(poolById.get(id))} — {displayTitle(poolById.get(id)?.title ?? 'not in this review')}</li>)}
          </ol>
        </div>
      ) : section.text ? (
        <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
          <div className="space-y-3 text-[14px] leading-relaxed text-slate-900">
            {section.text.split('\n\n').map((para, i) => (
              <p key={i}>
                {cite.segments(para).map((part, j) => part.kind === 'text' ? <Fragment key={j}>{part.text}</Fragment>
                  : <CitationText key={j} segment={part} poolById={poolById} quotesOf={id => quotesFor(themes, themeIds, id)} />)}
              </p>
            ))}
          </div>
          <div className="text-[12px] text-slate-900">
            <p className="font-medium uppercase tracking-wide text-slate-700">Cited sources</p>
            <ul className="mt-1 space-y-1">{section.citedSourceIds.map(id => <li key={id} className="[overflow-wrap:anywhere]">{shortCite(poolById.get(id))} — {displayTitle(poolById.get(id)?.title ?? 'no longer in the review')}<TextLevelBadge source={poolById.get(id)} /></li>)}</ul>
          </div>
        </div>
      ) : null}

      {noEvidence ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {onAddEvidence ? <button type="button" onClick={onAddEvidence} className={btn.small}>Add evidence in Themes</button> : null}
          <button type="button" disabled={busy} onClick={onDraft} className={btn.small}><RefreshCw size={13} aria-hidden /> Try again</button>
        </div>
      ) : !editing ? (
        <div role="group" aria-label={`Actions for ${section.title}`} className="mt-3 flex flex-wrap gap-1.5">
          <button type="button" disabled={busy} onClick={section.text ? onRegenerate : onDraft} className={btn.small}>
            <RefreshCw size={13} aria-hidden /> {section.text ? 'Regenerate' : 'Draft this section'}
            {section.text ? <span className="font-normal text-slate-700"> · {isCharged(section.kind) ? costLabel(CREDITS_PER_SECTION, unlimited) : 'no charge'}</span> : null}
          </button>
          {section.text ? <button type="button" disabled={busy} onClick={() => { const e = toEditable(section.text); setEditing({ text: e.editable, sources: e.sources }) }} className={btn.small}><Pencil size={13} aria-hidden /> Edit</button> : null}
          {section.text ? <button type="button" aria-pressed={reviewed} onClick={() => onMark(!reviewed)} className={btn.small}><CheckCircle2 size={13} aria-hidden /> {reviewed ? 'Reviewed' : 'Mark as reviewed'}</button> : null}
          {words === 'over' || words === 'under' ? <button type="button" onClick={onAcceptLength} className={btn.small}>Accept length</button> : null}
          {history && (section.versionCount ?? 0) > 0 ? <button type="button" aria-expanded={showHistory} onClick={() => setShowHistory(v => !v)} className={btn.small}><History size={13} aria-hidden /> History ({section.versionCount})</button> : null}
        </div>
      ) : null}
      {showHistory && !editing ? <HistoryPanel reviewId={reviewId} section={section} cite={cite} busy={busy} onRestore={v => { onRestore(v); setShowHistory(false) }} /> : null}
      {section.kind === 'Methods' && section.text.includes('Search strategy appendix') ? <SearchStrategyAppendix reviewId={reviewId} /> : null}
    </article>
  )
}

/** The section's earlier texts, newest first, each beside the current text so the difference can be read, with Restore. */
function HistoryPanel({ reviewId, section, cite, busy, onRestore }: {
  reviewId: string; section: Section; cite: CiteRenderer; busy: boolean; onRestore: (v: SectionVersion) => void
}) {
  const [versions, setVersions] = useState<SectionVersion[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    literatureReviewApi.sectionVersions(reviewId, section.code).then(v => { if (live) setVersions(v) }).catch(e => { if (live) setError(errorMessage(e, 'The history could not be loaded.')) })
    return () => { live = false }
  }, [reviewId, section.code, section.wordCount, section.text])
  const read = (t: string) => plainText(t, cite)
  const REASON = { Regenerate: 'Before a regeneration', Edit: 'The draft, before your first edit', Restore: 'Before a restore' } as const
  return (
    <div role="region" aria-label={`History of ${section.title}`} className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[13px] text-slate-900">
      <p className="font-medium">Earlier versions (the last five are kept)</p>
      {error ? <p className="mt-1 text-red-900">{error}</p> : versions === null ? <p className="mt-1">Loading…</p> : versions.length === 0 ? <p className="mt-1">Nothing is kept yet.</p> : (
        <ul className="mt-2 space-y-2">
          {versions.map(v => (
            <li key={v.id} className="rounded-md border border-slate-200 bg-white p-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{REASON[v.reason] ?? v.reason} · {whenLabel(v.createdAt)} · {v.wordCount} {plural(v.wordCount, 'word')}</span>
                <span className="flex gap-1.5">
                  <button type="button" aria-expanded={open === v.id} onClick={() => setOpen(open === v.id ? null : v.id)} className={btn.small}>{open === v.id ? 'Hide comparison' : 'Compare'}</button>
                  <button type="button" disabled={busy} onClick={() => onRestore(v)} className={btn.small}>Restore</button>
                </span>
              </div>
              {open === v.id ? (
                <div className="mt-2 grid gap-2 md:grid-cols-2">
                  <div><p className="text-[12px] font-medium uppercase tracking-wide text-slate-700">This version</p><p className="mt-1 whitespace-pre-wrap leading-relaxed">{read(v.text)}</p></div>
                  <div><p className="text-[12px] font-medium uppercase tracking-wide text-slate-700">Current text</p><p className="mt-1 whitespace-pre-wrap leading-relaxed">{read(section.text)}</p></div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[12px] text-slate-700">Restoring keeps the text it replaces, so a restore can be undone too.</p>
    </div>
  )
}

/** The full search strings and details, read from the stored search run; they are an appendix of the exported review, not part of its word count. */
function SearchStrategyAppendix({ reviewId }: { reviewId: string }) {
  const [data, setData] = useState<SearchStrategy | null | 'error'>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open || data) return
    literatureReviewApi.searchStrategy(reviewId).then(setData).catch(() => setData('error'))
  }, [open, data, reviewId])
  return (
    <details className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[13px] text-slate-900" onToggle={e => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer font-medium">Search strategy (appendix to the exported review)</summary>
      {data === 'error' ? <p className="mt-2 text-red-900">The search strategy could not be loaded.</p> : data === null ? <p className="mt-2">Loading…</p> : !data.text ? <p className="mt-2">No database search was run for this review, so there is no search strategy.</p> : (
        <div className="mt-2 space-y-2">
          {data.text.split('\n\n').map((block, i) => <p key={i} className="whitespace-pre-wrap break-words font-mono text-[12px] leading-relaxed">{block}</p>)}
        </div>
      )}
    </details>
  )
}

function OutlineEditor({ reviewId, outline, onSaved }: { reviewId: string; outline: Outline; onSaved: (o: Outline) => void }) {
  const [sections, setSections] = useState<OutlineSection[]>(outline.sections)
  const [error, setError] = useState<string | null>(null)
  const update = (i: number, patch: Partial<OutlineSection>) => setSections(s => s.map((x, j) => j === i ? { ...x, ...patch } : x))
  const move = (i: number, dir: -1 | 1) => setSections(s => { const n = [...s]; [n[i], n[i + dir]] = [n[i + dir], n[i]]; return n })
  const save = async () => {
    setError(null)
    try { onSaved(await literatureReviewApi.saveOutline(reviewId, sections)) } catch (e) { setError(errorMessage(e, 'The outline could not be saved.')) }
  }
  return (
    <div className="space-y-2">
      {sections.map((s, i) => (
        <div key={s.code ?? i} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2">
          <label className="sr-only" htmlFor={`lr-ol-t-${i}`}>Title of section {i + 1}</label>
          <input id={`lr-ol-t-${i}`} value={s.title} maxLength={200} onChange={e => update(i, { title: e.target.value })} className={inputClass + ' min-w-0 flex-1'} />
          <label className="sr-only" htmlFor={`lr-ol-w-${i}`}>Words for section {i + 1}</label>
          <input id={`lr-ol-w-${i}`} type="number" min={100} max={5000} step={50} value={s.targetWords} onChange={e => update(i, { targetWords: Number(e.target.value) })} className={inputClass + ' w-24'} />
          <button type="button" disabled={i <= 1} onClick={() => move(i, -1)} className={btn.small} aria-label={`Move "${s.title}" up`}><ArrowUp size={13} aria-hidden /></button>
          <button type="button" disabled={i === 0 || i === sections.length - 1} onClick={() => move(i, 1)} className={btn.small} aria-label={`Move "${s.title}" down`}><ArrowDown size={13} aria-hidden /></button>
          <button type="button" disabled={i === 0} onClick={() => setSections(x => x.filter((_, j) => j !== i))} className={btn.small} aria-label={`Remove "${s.title}"`}><Trash2 size={13} aria-hidden /></button>
        </div>
      ))}
      <p className="text-[12px] text-slate-700">The introduction stays first. Removing a section deletes its draft. Changing a section&rsquo;s title, themes or length marks it stale.</p>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <button type="button" onClick={() => void save()} className={btn.small}>Save outline</button>
    </div>
  )
}
