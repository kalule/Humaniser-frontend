import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Loader2, RotateCcw, Telescope, FileText } from 'lucide-react'
import toast from 'react-hot-toast'
import type { DeepResearchReport, FollowUpQuote, DeepResearchSession, EvidenceSource } from '../../api/deepResearch'
import { strengthLabel } from '../../lib/deepResearch'
import { savePlan, useDeepResearchCounts } from '../../lib/deepResearchCounts'
import {
  SECTION, againstItems, chipsFor, dedupeNotices, headerStatus, isSaved, keyFindingGroups, metaLine, resultsToc, splitQuestions, statusBannerLine, unresearchedNote,
} from '../../lib/deepResearchResultsView'
import {
  buildCitationIndex, currentSection, dedupeByDoi, findGroup, groupLimitations, idsOf, mergeSourceRows, needsFollowUp, prefillFrom,
  verdictOf, type Prefill, type SourceGroup,
} from '../../lib/deepResearchView'
import { AcademicReportCard } from './AcademicReportCard'
import { ReportUnavailable } from './deepResearchParts'
import { SourceDetail } from './resultsBlocks'
import { ResultsHeader, TocNav, type MenuItem, type PrimaryAction } from './ResultsHeader'
import { BottomLine, Disclosure, EvidenceAgainst, EvidenceByQuestion, FollowUpBox, Gaps, HowResearched, KeyFindings } from './resultsSections'
import { SourceList } from './SourceList'
import { SourcesDrawer, type DrawerFilter } from './SourcesDrawer'

export { SourceDetail } from './resultsBlocks'

// ── the results view ────────────────────────────────────────────────────────────────────────
//
// One centred column: the answer first (status, bottom line, what to keep in mind, key findings), then the evidence against,
// then the evidence by question, then what was not covered and how it was researched. Every source lives in one drawer, opened
// from a citation chip or from "Sources (N)"; every number comes from useDeepResearchCounts.

export interface DeepResearchResultsProps {
  session: DeepResearchSession
  rows: EvidenceSource[]
  busyId: string | null
  addedIds: Set<string>
  onDecide: (sourceId: string, decision: 'accept' | 'reject' | 'clear') => Promise<void>
  onAdd: (sourceId: string) => Promise<void>
  /** Saves several sources to the references in one go, with one message. Falls back to `onAdd` one at a time. */
  onAddMany?: (sourceIds: string[]) => Promise<void>
  onUse: (source: SourceGroup) => void
  onExport: () => void
  exporting: boolean
  onFollowUp: (prefill: Prefill) => void
  onNew: () => void
  /** The cited report. Null while it loads or if it could not be loaded; the evidence views work without it. */
  report?: DeepResearchReport | null
  reportFailed?: boolean
  onExportReport?: () => void
  exportingReport?: boolean
  /** Why the report failed, in words, when it did. */
  reportErrorHint?: string
  onRetryReport?: () => void
  retryingReport?: boolean
  /** Builds the report in the browser from the session's findings and sources. */
  onGenerateReport?: () => void
  generatingReport?: boolean
  /** What continuing (or, for an off-topic run, retrying) this session would do and cost, as the server priced it. */
  followUpQuote?: FollowUpQuote | null
  onContinue?: () => void
  continuing?: boolean
  /** Retries an off-topic run at no cost. */
  onRetry?: () => void
  /** R7: the earlier version is read-only. Nothing that starts or extends a run is offered; reading, saving and exporting stay. */
  readOnly?: boolean
  retrying?: boolean
  /** Start with the sources drawer open (and on this filter). Used by tests and deep links. */
  initialDrawerOpen?: boolean
  initialDrawerFilter?: DrawerFilter
}

export function DeepResearchResults({
  session, rows, busyId, addedIds, onDecide, onAdd, onAddMany, onUse, onExport, exporting, onFollowUp, onNew, report = null, reportFailed = false,
  onExportReport, exportingReport = false, reportErrorHint, onRetryReport, retryingReport = false, onGenerateReport, generatingReport = false,
  followUpQuote = null, onContinue, continuing = false, onRetry, retrying = false, readOnly = false, initialDrawerOpen = false, initialDrawerFilter = 'all',
}: DeepResearchResultsProps) {
  const result = session.result
  const questions = useMemo(() => result?.questions ?? [], [result])
  // One entry per paper: the same DOI found twice is one source here.
  const groups = useMemo(() => dedupeByDoi(mergeSourceRows(rows)), [rows])
  const needsReview = session.status === 'NeedsReview'
  const failed = session.status === 'Failed'
  // Every verdict below is the server's; nothing here re-derives one.
  const unanswered = questions.filter(q => verdictOf(q) !== 'Answered').length
  const withoutEvidence = useMemo(() => new Set(splitQuestions(questions).unresearched.map(q => q.id)), [questions])
  const { researched, unresearched } = useMemo(() => splitQuestions(questions), [questions])
  const canContinue = !readOnly && !needsReview && needsFollowUp(session.status) && !!followUpQuote?.canContinue && !!onContinue
  const canRetry = !readOnly && needsReview && !!followUpQuote?.canRetryFree && !!onRetry

  // One list of what is cited and under which numbers, and one set of counts read from it.
  const citation = useMemo(() => buildCitationIndex(groups, report, result?.keyFindings), [groups, report, result])
  const numbers = citation.numbers
  const counts = useDeepResearchCounts(session, groups, citation.cited)

  // ── what the page says ──
  const answer = needsReview ? null : report?.bottomLine[0] ?? null
  const answerChips = useMemo(() => (answer ? chipsFor(answer.sourceIds, groups, numbers) : []), [answer, groups, numbers])
  // A sentence with no citation is never shown as the answer.
  const bottomText = answer && answerChips.length > 0 ? answer.text : null
  const bottomNote = report?.bottomLineNote ?? (failed ? 'The research hit a problem before it could answer.' : 'No verified source supports a direct answer yet.')
  const findings = useMemo(() => keyFindingGroups(needsReview ? null : report, needsReview ? null : result, groups, numbers, bottomText), [needsReview, report, result, groups, numbers, bottomText])
  const against = useMemo(() => (needsReview ? [] : againstItems(report, groups, numbers, findings)), [needsReview, report, groups, numbers, findings])
  const notices = useMemo(() => {
    const caveats = report
      ? [...report.bottomLine, ...report.sections.flatMap(s => s.claims)].flatMap(c => c.caveats ?? [])
      : (result?.keyFindings ?? []).flatMap(f => f.caveats)
    return dedupeNotices([...groupLimitations(result?.limitations ?? []), ...caveats])
  }, [report, result])
  const gaps = (report?.gaps ?? []).filter(g => !withoutEvidence.has(g.questionId))
  const hasGaps = gaps.length > 0 || (result?.gapCandidates ?? []).some(g => g.status === 'GapCandidate')
  const status = needsReview ? headerStatus('NeedsReview', unanswered) : headerStatus(session.status, unanswered)
  const strength = needsReview ? null : report?.evidenceStrength ?? result?.evidenceStrength ?? null
  const banner = needsReview ? null : statusBannerLine(session)

  // ── section state ──
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({})
  const [openQuestions, setOpenQuestions] = useState<Set<string>>(new Set())
  const [keepDetails, setKeepDetails] = useState(false)
  const [allFindings, setAllFindings] = useState(false)
  const [academicOpen, setAcademicOpen] = useState(false)
  const toggleSection = (id: string) => setOpenSections(s => ({ ...s, [id]: !s[id] }))
  const toggleQuestion = (id: string) => setOpenQuestions(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  // ── the drawer ──
  const [drawerOpen, setDrawerOpen] = useState(initialDrawerOpen)
  const [filter, setFilter] = useState<DrawerFilter>(initialDrawerFilter)
  const [focusId, setFocusId] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])
  const openSources = () => { setFocusId(null); setFilter('all'); setDrawerOpen(true) }
  // A citation chip, a question row or a reference opens the drawer at that source.
  const openSource = (id: string) => { setFocusId(findGroup(groups, id)?.id ?? id); setFilter('all'); setDrawerOpen(true) }

  // ── the table of contents ──
  const toc = useMemo(() => resultsToc({
    findings: findings.length > 0, against: against.length > 0, byQuestion: questions.length > 0, gaps: hasGaps && !needsReview, method: !!result,
  }), [findings.length, against.length, questions.length, needsReview, hasGaps, result])
  const [currentId, setCurrentId] = useState<string | null>(null)
  useEffect(() => {
    let frame = 0
    const measure = () => {
      frame = 0
      const tops = toc.flatMap(o => { const el = document.getElementById(o.id); return el ? [{ id: o.id, top: el.getBoundingClientRect().top }] : [] })
      setCurrentId(currentSection(tops, 140))
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(measure) }
    measure()
    window.addEventListener('scroll', onScroll, true)      // capture: the page scrolls inside the app shell, not the window
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', onScroll); if (frame) cancelAnimationFrame(frame) }
  }, [toc])

  const jumpTo = (id: string) => {
    // A collapsed section opens before it is scrolled to, so the jump never lands on a closed heading.
    if (id === SECTION.against || id === SECTION.gaps || id === SECTION.method || id === SECTION.references) setOpenSections(s => ({ ...s, [id]: true }))
    if (id === SECTION.academic) setAcademicOpen(true)
    requestAnimationFrame(() => {
      const el = document.getElementById(id)
      if (!el) return
      el.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
      el.focus({ preventScroll: true })
      setCurrentId(id)
    })
  }

  // ── decisions on a source: every record of the same paper moves together ──
  const exclude = async (g: SourceGroup) => {
    await Promise.all(idsOf(g).map(id => onDecide(id, 'reject')))
    setAnnounce(`Excluded: ${g.title}`)
    toast((t) => (
      <span className="flex items-center gap-3 text-[13px]">
        Excluded from this evidence.
        <button className="font-semibold text-purple-deep hover:underline" onClick={() => { toast.dismiss(t.id); void Promise.all(idsOf(g).map(id => onDecide(id, 'clear'))).then(() => setAnnounce(`Restored: ${g.title}`)) }}>Undo</button>
      </span>
    ), { duration: 8000 })
  }
  const restore = async (g: SourceGroup) => { await Promise.all(idsOf(g).map(id => onDecide(id, 'accept'))); setAnnounce(`Using again: ${g.title}`) }
  const add = async (g: SourceGroup) => { await onAdd(g.id); setAnnounce(`Added to references: ${g.title}`) }

  // ── actions ──
  const plan = useMemo(() => needsReview ? { cited: [], accepted: [] } : savePlan(groups, citation.cited, addedIds), [needsReview, groups, citation.cited, addedIds])
  const [saving, setSaving] = useState(false)
  const savePapers = async (which: 'cited' | 'accepted') => {
    const list = plan[which]
    if (list.length === 0 || saving) return
    setSaving(true)
    try {
      if (onAddMany) await onAddMany(list.map(g => g.id))
      else for (const g of list) await onAdd(g.id)
      setAnnounce(`Saved ${list.length} paper${list.length === 1 ? '' : 's'} to your references`)
    } finally { setSaving(false) }
  }
  const ask = (q: string) => onFollowUp({ ...prefillFrom(session), question: q, unanswered: [] })

  const findGapsTarget = withoutEvidence.size > 0 ? 'not-researched' : gaps.length > 0 ? SECTION.gaps : hasGaps ? SECTION.gaps : null

  // The header's one filled button.
  const remaining = canContinue ? followUpQuote!.unansweredQuestions : unanswered
  const showContinue = !readOnly && !needsReview && (canContinue || (unanswered > 0 && needsFollowUp(session.status)))
  const primary: PrimaryAction | null = needsReview && !readOnly
    ? {
      label: 'Retry search · free', onClick: () => onRetry?.(), disabled: !canRetry || retrying, busy: retrying, icon: <RotateCcw size={14} aria-hidden="true" />,
      title: canRetry ? 'Runs the same question again with a fresh search. Nothing is charged.' : followUpQuote?.reason ?? 'This run has already been retried.',
    }
    : showContinue
      ? {
        label: `Research remaining ${remaining} question${remaining === 1 ? '' : 's'}`, onClick: () => onContinue?.(), disabled: !canContinue, busy: continuing, icon: <Telescope size={14} aria-hidden="true" />,
        title: canContinue ? undefined : (followUpQuote?.reason ?? 'The server could not price a follow-up right now. Try again in a moment, or start new research from this.'),
      }
      : onExportReport
        ? { label: 'Export report', onClick: onExportReport, busy: exportingReport, icon: <FileText size={14} aria-hidden="true" /> }
        : null
  const exportIsPrimary = primary?.label === 'Export report'

  const menuItems: MenuItem[] = [
    ...(!needsReview && onExportReport && !exportIsPrimary ? [{ id: 'export', label: 'Export report', onSelect: onExportReport, busy: exportingReport }] : []),
    ...(!needsReview ? [{
      id: 'gaps', label: `Find gaps${unanswered > 0 ? ` (${unanswered})` : ''}`, onSelect: () => findGapsTarget && jumpTo(findGapsTarget), disabled: !findGapsTarget,
      title: findGapsTarget ? 'Jump to what the evidence did not answer' : 'No gaps were found',
    }] : []),
    // Each label says what it saves. The numbers come from savePlan (deepResearchCounts), the same ones the actions use.
    // NOTE: these save to the project's references (add-to-project), not to the Research Library.
    ...(!needsReview ? [{
      id: 'save', label: plan.cited.length === 0 ? 'Cited papers saved' : `Save cited papers (${plan.cited.length})`, onSelect: () => void savePapers('cited'), disabled: plan.cited.length === 0, busy: saving,
      title: plan.cited.length === 0 ? 'Every paper this report cites is already in your references' : 'Adds the papers this report cites that are not in your references yet',
    }] : []),
    ...(!needsReview && plan.accepted.length > plan.cited.length ? [{
      id: 'save-all', label: `Save all accepted papers (${plan.accepted.length})`, onSelect: () => void savePapers('accepted'), busy: saving,
      title: 'Adds every accepted, verified paper that is not in your references yet, cited or not',
    }] : []),
    { id: 'package', label: 'Download evidence package', onSelect: onExport, busy: exporting, title: 'A JSON file with your questions, accepted and contradicting sources, gaps, search coverage and what was used.' },
    ...(needsFollowUp(session.status) ? [{ id: 'new-from', label: 'Start new research from this', onSelect: () => onFollowUp(prefillFrom(session)) }] : []),
    { id: 'edit', label: 'Edit question', onSelect: () => onFollowUp({ ...prefillFrom(session), unanswered: [] }) },
    { id: 'new', label: 'New research', onSelect: onNew },
    ...(rows.length > 0 && !needsReview ? [{ id: 'academic', label: 'Full academic report', onSelect: () => jumpTo(SECTION.academic) }] : []),
  ]
  const priceNote = canContinue
    ? `Uses ${followUpQuote!.followUpCredits} credits; unused credits are returned. Keeps your ${followUpQuote!.answeredQuestions} answered question${followUpQuote!.answeredQuestions === 1 ? '' : 's'} and researches only the rest.`
    : needsReview && canRetry ? 'Uses no credits: the search failed on our side.' : null

  const referenceItems = citation.ids.map(id => groups.find(g => g.id === id)).filter((g): g is SourceGroup => !!g)

  return (
    <div className="mx-auto max-w-[760px] xl:grid xl:max-w-[1000px] xl:grid-cols-[minmax(0,760px)_180px] xl:gap-12">
      <div role="status" aria-live="polite" className="sr-only">{announce}</div>

      <div className="min-w-0 space-y-6">
        <ResultsHeader
          question={session.researchQuestion} meta={metaLine(session, counts.cited)} status={status}
          strengthLine={strength ? `Evidence strength: ${strengthLabel(strength)}` : null}
          primary={primary} priceNote={priceNote} sourcesCount={counts.total} onOpenSources={openSources}
          menuItems={menuItems} toc={toc} onJump={jumpTo}
        />

        {banner && (
          <p role={banner.tone === 'danger' ? 'alert' : 'status'} data-testid="status-banner"
            className={`border-l-2 py-1 pl-3 text-[13px] ${banner.tone === 'danger' ? 'border-red-400 text-red-900' : banner.tone === 'warning' ? 'border-amber-400 text-amber-900' : 'border-slate-300 text-slate-700'}`}>
            {banner.text}
          </p>
        )}

        {needsReview ? (
          <section role="alert" aria-labelledby="off-topic-h" className="border-l-2 border-red-400 py-1 pl-3">
            <h2 id="off-topic-h" className="flex items-center gap-2 text-[16px] font-semibold text-red-900"><AlertTriangle size={16} aria-hidden="true" /> Results look off-topic</h2>
            <p className="mt-1 text-[14px] text-red-950">{session.completionNote ?? 'Most searches returned papers about a different subject, so no answer is given.'}</p>
            {questions.some(q => q.offTopicQuery) && (
              <ul className="mt-2 space-y-0.5 text-[12px] text-red-900">
                {questions.filter(q => q.offTopicQuery).map(q => <li key={q.id} className="break-words"><span className="font-semibold">{q.shortTitle ?? q.type}:</span> searched <code className="font-mono">{q.offTopicQuery}</code></li>)}
              </ul>
            )}
            {followUpQuote?.canRetryFree === false && <p className="mt-2 text-[12px] text-red-900">This run has already been retried.</p>}
            {notices.length > 0 && <ul className="mt-2 space-y-1 text-[13px] text-slate-700">{notices.map((n, i) => <li key={i}>{n.text}</li>)}</ul>}
          </section>
        ) : (
          <BottomLine text={bottomText} note={bottomNote} chips={answerChips} notices={notices}
            detailsOpen={keepDetails} onToggleDetails={() => setKeepDetails(v => !v)} onOpenSource={openSource} />
        )}

        {/* The cited findings, then the evidence against; or what to do when the report is not there */}
        {!needsReview && (
          <>
            {report?.builtLocally && (
              <p className="text-[13px] text-slate-600">Built here from this session&rsquo;s findings, because the server&rsquo;s report was not available. It follows the same rule: every sentence cites a verified source.</p>
            )}
            {!report && onExportReport && !reportFailed && <div className="flex justify-center py-4"><Loader2 className="animate-spin text-slate-500" aria-label="Loading the report" /></div>}
            {!report && reportFailed && (
              <ReportUnavailable hint={reportErrorHint} retrying={retryingReport} generating={generatingReport}
                canGenerate={rows.length > 0 && !!onGenerateReport} onRetry={() => onRetryReport?.()} onGenerate={() => onGenerateReport?.()} />
            )}
            <KeyFindings groups={findings} showAll={allFindings} onToggleAll={() => setAllFindings(v => !v)} onOpenSource={openSource} />
            <EvidenceAgainst items={against} open={!!openSections[SECTION.against]} onToggle={() => toggleSection(SECTION.against)} onOpenSource={openSource} />
          </>
        )}

        {result && (
          <EvidenceByQuestion researched={researched} unresearched={unresearched} groups={groups} numbers={numbers}
            openIds={openQuestions} onToggle={toggleQuestion} onOpenSource={openSource} noteFor={unresearchedNote} />
        )}
        {result && questions.length === 0 && <p className="text-[13px] text-slate-700">No questions were planned for this session.</p>}

        {!needsReview && <Gaps gaps={gaps} candidates={result?.gapCandidates ?? []} open={!!openSections[SECTION.gaps]} onToggle={() => toggleSection(SECTION.gaps)} />}

        {result && (
          <HowResearched sessionId={session.id} questions={questions} counts={counts} searchesRun={session.progress.searchesRun}
            open={!!openSections[SECTION.method]} onToggle={() => toggleSection(SECTION.method)} />
        )}

        {/* The long-form report is opened from More; it is not on the page until asked for. */}
        {academicOpen && rows.length > 0 && (
          <section id={SECTION.academic} tabIndex={-1} className="scroll-mt-20 border-t border-slate-200 pt-4 outline-none">
            <AcademicReportCard sessionId={session.id} canWrite={!readOnly} />
          </section>
        )}

        {!needsReview && referenceItems.length > 0 && (
          <Disclosure id={SECTION.references} title="References" meta={`(${referenceItems.length})`} open={!!openSections[SECTION.references]} onToggle={() => toggleSection(SECTION.references)}>
            <SourceList items={referenceItems} numbers={numbers} variant="full" idPrefix="ref" onOpen={openSource} label="References" />
          </Disclosure>
        )}

        {report && !needsReview && <FollowUpBox suggestions={report.gaps.map(g => g.question)} onAsk={ask} />}
      </div>

      <TocNav items={toc} currentId={currentId} onJump={jumpTo} />

      <SourcesDrawer
        open={drawerOpen} onClose={closeDrawer} groups={groups} counts={counts} citedIds={citation.cited} numbers={numbers}
        filter={filter} onFilter={setFilter} focusId={focusId} addedIds={addedIds} busyId={busyId} onCite={g => void add(g)}
        renderDetail={g => (
          <SourceDetail source={g} questions={questions} busy={busyId === g.id} added={isSaved(g, addedIds)}
            onAdd={() => void add(g)} onUse={() => onUse(g)} onExclude={() => void exclude(g)} onRestore={() => void restore(g)} />
        )}
      />
    </div>
  )
}
