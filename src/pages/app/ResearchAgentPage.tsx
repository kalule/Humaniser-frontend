import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { hasRealProjectTitle, shouldAutoGenerateTitles } from '../../lib/proposalTitle'
import { citationFlagsBySection } from '../../lib/citationFlagScan'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ChevronLeft, ChevronRight, ChevronDown, Download, MoreHorizontal,
  Sparkles, Loader2, CheckCircle2, Circle, BookOpen,
  Lock, RefreshCw, FileText, AlertCircle, Check, Edit2,
  PenLine, ShieldCheck, X, GraduationCap,
  ClipboardList, Mic, HelpCircle, Copy, FolderOpen, Globe, Layers,
  BookMarked, Menu, AlertTriangle, Clock, Minus,
} from 'lucide-react'
import type { ApiError } from '../../types'
import { cn } from '../../lib/utils'
import { useAutoResize } from '../../hooks/useAutoResize'
import { StepStatusLabel, ProgressMeters } from '../../components/research-agent/SetupStatus'
import {
  SETUP_STEP_IDS, countConfirmed, deriveProposalProgress, deriveStepStatuses, confirmedStepsOf, legacyConfirmedSteps,
  clearLegacyConfirmedSteps, CONFIRMED_STEPS_KEY, readableStepLabel, setupStatusReason, type SetupStepId,
} from '../../lib/setupStepStatus'
import { approvalFingerprint, deriveApprovalState, sidebarStatusText } from '../../lib/approvalState'
import { clearEditedEntries, isMarkedEdited, markEditedEntries } from '../../lib/approvalMarks'
import { deriveSaveStatus } from '../../lib/saveStatus'
import { exportSummary } from '../../lib/exportSummary'
import { abstractGuidance } from '../../lib/sectionGuidance'
import { openViewId, railRowKind } from '../../lib/railHighlight'
import { ExportButton } from '../../components/research-agent/ExportButton'
import { RewriteConfirm } from '../../components/research-agent/RewriteConfirm'
import { RewriteUndoToast } from '../../components/research-agent/RewriteUndoToast'
import { countBodyWords } from '../../lib/wordCount'
import { resumeRunIfReviewCleared, wordsForSection } from '../../lib/proposalRun'
import { useResearchStore } from '../../store/researchStore'
import { useLibraryStore } from '../../store/libraryStore'
import { useAuthStore } from '../../store/authStore'
import { useUiStore } from '../../store/uiStore'
import { CREDIT_COSTS } from '../../config/creditCosts'
import { researchApi } from '../../api/research'
import { proposalJourneyApi } from '../../api/proposalJourney'
import { useSectionDraftStream } from '../../hooks/useSectionDraftStream'
import { ToolSidebar } from '../../components/layout/ToolSidebar'
import { Tooltip } from '../../components/ui/Tooltip'
import ConfirmActionModal from '../../components/app/ConfirmActionModal'
import { DocumentSurface, type DocumentSurfaceHandle } from '../../components/research-agent/DocumentSurface'
import { ReviewNotesPanel } from '../../components/research-agent/ReviewNotesPanel'
import { LiteratureReviewEvidenceTablesPanel } from '../../components/research-agent/LiteratureReviewEvidenceTables'
import { SHOW_LIT_REVIEW_EVIDENCE_TABLES, SHOW_REVIEW_NOTES, SHOW_THESIS_AUDIT_BANNER, CONFIRM_APPROVAL_ISSUES, SHOW_METHODOLOGY_REFINEMENT, REQUIRE_CHAPTER_ORDER, useIsToolEnabled } from '../../config/features'
import { ReferencesDrawer } from '../../components/research-agent/ReferencesDrawer'
import { SectionVersionHistoryDrawer } from '../../components/research-agent/SectionVersionHistoryDrawer'
import { EvidenceCoverageDrawer } from '../../components/research-agent/EvidenceCoverageDrawer'
import { GapQuestionEditor, QUESTION_PREFIX, questionFromDescription } from '../../components/research-agent/GapQuestionEditor'
import { FactConflictsPanel } from '../../components/research-agent/FactConflictsPanel'
import { formatInTextCitation, type ParsedReference } from '../../lib/citationFormat'
import { bibliographyReferences, buildBibliographyKey, type BibliographyState } from '../../lib/bibliographyState'
import '../../styles/research-agent-editor.css'
import { SectionFixDiffModal } from '../../components/research-agent/SectionFixDiffModal'
import type {
  AcademicLevel, AlignmentIssue, AlignmentValidationResult, CitationFixAction, CitationFlag, CitationStyle,
  DocumentMode, FactConflict, FetchedLiterature, GeneratorMode, ProjectSection, ResearchProject,
  ResearchTopic, GeneratedTitle, SectionFixPreview, SectionStatus,
  MethodologyViolation, ProjectHypothesis, UpdateHypothesisPayload, DefencePreparation, ThesisAuditResult, RubricScores,
} from '../../types/research'
import toast from 'react-hot-toast'
import { ProposalMarkdown } from '../../components/research-agent/ProposalMarkdown'
import { factLabel } from '../../lib/factLabel'
import { AddSavedSourcesToProject } from '../../components/webLibrary/AddSavedSourcesToProject'
import { SegmentedControl, type SegmentedOption } from '../../components/ui/SegmentedControl'
import { Notice } from '../../components/ui/Notice'
import { SelectableCard, SelectableCardGroup } from '../../components/ui/SelectableCard'
import { StepHeader } from '../../components/research-agent/StepHeader'
import { FinishedProposalNotice } from '../../components/research-agent/FinishedProposalNotice'
import { MethodologySuggestion } from '../../components/research-agent/MethodologySuggestion'
import { methodologyChangeWarning, methodologyDependentSections, nextButtonLabel, sectionsAffectedByMethodologyChange } from '../../lib/methodologyImpact'
import { CurrentLiterature } from '../../components/research-agent/CurrentLiterature'
import { PastedReferencesInput } from '../../components/research-agent/PastedReferencesInput'
import { APPROVE_IMPROVING_LABEL, IMPROVING_DETAIL, isImprovementActive } from '../../lib/sectionImprovement'
import { countLiterature, chosenPapers, hasApprovedSections, tabCounts, webLines } from '../../lib/literatureSummary'
import { StudyDecisionsPanel } from '../../components/research-agent/StudyDecisionsPanel'
import { QualityReportCard } from '../../components/research-agent/QualityReportCard'
import { FixIssuesPanel } from '../../components/research-agent/FixIssuesPanel'
import { hasUnlimitedCredits } from '../../lib/usageMeter'
// STEPS and SECTION_PROMPTS live in src/data/proposalOutline.ts — shared with
// AutonomousProposalTools' autonomous generation flow, which needs the same
// chapter list and prompts without pulling in this whole page's module.
import { STEPS, SECTION_PROMPTS, getStepLabel } from '../../data/proposalOutline'
import { sectionWordLimit, PROPOSAL_SECTION_WORD_LIMITS } from '../../data/proposalLengthBudget'
import { abstractLockedReason as abstractLockedReasonFor, isAbstractStepLocked } from './abstractStepStatus'
import { canDraft, dedupeSections, DEFERRABLE_SECTIONS, isDraftAheadOn, needsAlignment, type DraftDecision } from '../../lib/sectionWorkflow'
import { adjacentStep, introductionWaits } from '../../lib/stepNavigation'
import { guidedParamsFor } from '../../lib/documentOutline'
import { useDesignFirst } from '../../hooks/useDesignFirst'
import { parseView, readStoredView, storeView, type ResearchAgentView } from '../../lib/researchAgentView'
import { DocumentModeView, type DocumentModeActions, type DocumentModeActionsState } from '../../components/research-agent/document/DocumentModeView'
import { apiErrorMessage } from '../../lib/deepResearch'
import { recommendMethodology, methodologyInputFingerprint, type MethodologyRecommendation } from '../../lib/methodologyRecommendation'
import { useConfirm } from '../../components/ui/ConfirmDialog'
import { DATA_COLLECTION_OPTIONS } from '../../lib/methodologyOptions'
import { ShareDocumentButton } from '../../components/sharing/ShareDocumentDialog'

export { STEPS }

// Stable reference so Zustand selectors that fall back to "no sections yet"
// don't return a fresh array each render (which trips React's
// useSyncExternalStore infinite-loop guard).
const EMPTY_SECTIONS: ProjectSection[] = []

// Structured API errors are unwrapped by client.ts before reaching page handlers.
// Preserve the server's actionable message for error codes this page does not yet
// have a dedicated interaction for.
const extractErrorMessage = (err: unknown): string | undefined =>
  err instanceof Error ? err.message : (err as { message?: string } | undefined)?.message

// Deduplicates project sections by code — a concurrent double-init can create duplicate DB rows
// for the same section (see initSections's StrictMode-double-fire guard). Keeps the row with the
// highest status, then most content, per code. Single source of truth used by BOTH StepRail (the
// sidebar word-count badge) and ChapterWriterView (the open editor) — previously StepRail read
// the raw, undeduplicated array while ChapterWriterView deduplicated via a sort-then-Map that
// actually kept the LAST duplicate seen (JS Map overwrites on repeated keys), not the best one
// as its comment claimed. Together those two bugs could show a stale/empty duplicate row's content
// (0 words) in the editor while the sidebar's badge, reading the raw array, happened to reflect
// the real generated row (524w) — the exact "sidebar and editor disagree" symptom this fixes.
// dedupeSections now lives in lib/sectionWorkflow so the Document view resolves sections identically.

// Groups alignment/quality issues by sectionCode for display, and separates out each group's
// 'LlmJudged' subset — the only issues eligible for "Apply fix" (see IssueSource in
// types/research.ts). A section can have both eligible and ineligible issues folded together
// (e.g. a coherence issue alongside a citation-mismatch issue on the same section code); the
// eligible subset is what a single "Apply fix" click sends to applySectionFix.
function groupIssuesBySection(issues: AlignmentIssue[]) {
  const order: string[] = []
  const bySection = new Map<string, AlignmentIssue[]>()
  for (const issue of issues) {
    if (!bySection.has(issue.sectionCode)) {
      bySection.set(issue.sectionCode, [])
      order.push(issue.sectionCode)
    }
    bySection.get(issue.sectionCode)!.push(issue)
  }
  return order.map(sectionCode => {
    const sectionIssues = bySection.get(sectionCode)!
    return {
      sectionCode,
      issues: sectionIssues,
      eligibleIssues: sectionIssues.filter(i => i.source === 'LlmJudged'),
    }
  })
}

function getSectionDescription(sectionCode?: string, isProposal = true): string {
  const descriptions: Record<string, string> = {
    '0.0':  abstractGuidance(isProposal),
    '1.0':  'Write a compelling introduction that contextualises the study and outlines its importance within the field.',
    '1.2':  'Provide historical and contextual background — how has the problem evolved and what do we know so far?',
    '2.0':  'Synthesise existing literature thematically and identify the gap this study addresses. Every paragraph must cite multiple sources.',
    // Aligned with the actual generation prompt (ResearchPrompts.cs's "3.1" case + the shared
    // "continuous prose paragraphs only" rule) — this previously described a stricter, invented
    // "one paragraph, every sentence cited" rule the backend never actually enforced (Phase 0
    // audit finding #6). No shared source of truth exists between this TS hint copy and the C#
    // prompt text today; hand-aligning here is the pragmatic fix, not a generator.
    '3.1':  'State the specific, evidence-based research problem with precision, referencing the gap identified in the literature. Quantify or qualify the consequences of not addressing it, and close with a single clear problem statement sentence. Continuous prose only — no lists.',
    '3.2':  'Justify the need for this study — scientific contribution, practical value, and contextual relevance.',
    '3.3':  'Present the theoretical or conceptual framework and explain how it applies to this specific study.',
    '4.1':  'State 3–4 specific, answerable research questions derived from the problem statement.',
    '4.2':  'State the single overarching aim of the study in one sentence beginning with an action verb.',
    '4.3':  'List 4–5 specific objectives aligned to the research questions, each with a SMART action verb.',
    '4.4':  'State null (H₀) and alternative (H₁) hypotheses for each quantitative objective.',
    '5.1':  'Describe the geographic and institutional study area with supporting citations.',
    '5.2':  'Name and justify the study design. Explain why alternatives were not appropriate.',
    '5.3':  'Define the target and accessible population with demographic characteristics.',
    '5.4':  'List inclusion and exclusion criteria — each must be operationalisable and evidence-based.',
    '5.5':  'State the sample size and show the calculation formula with all parameters.',
    '5.6':  'Describe the sampling strategy and step-by-step sampling procedure.',
    '5.7':  'Define all variables — type, role, operational definition, measurement scale, and data source.',
    '5.7a': 'Name the exact statistical test for every research question, with assumptions and the missing-data strategy.',
    '5.8':  'Describe the data collection instrument, procedure, and any training of collectors.',
    '5.9':  'Address validity, reliability, and quality control procedures for the instruments.',
    '5.10': 'Describe data storage, coding, cleaning, access control, and retention procedures.',
    '5.11': 'Address ethical principles: consent, confidentiality, risk-benefit, and institutional approval.',
    '5.12': 'Honestly discuss the limitations of the study design, sample, instruments, and potential biases.',
    '6.0':  'Report findings from each analysis. No interpretation here — only what was found.',
    '6.1':  'Present a Gantt chart of proposed activities across the study timeline.',
    '6.2':  'Itemise the proposed budget with justification for each line item.',
    '6.3':  'State dissemination plans — target journals, conferences, and policy stakeholders.',
    '7.0':  'Interpret findings against the literature and conceptual framework. Address the literature gap.',
    '8.0':  "Answer each research question and state the study's contribution to knowledge.",
    '8.1':  'Provide specific, evidence-based recommendations for policy, practice, and future research.',
  }
  return descriptions[sectionCode ?? ''] ?? 'Write this section using your project context and included literature.'
}

const CITATION_LABELS: Record<CitationStyle, string> = {
  apa7:    'APA 7 (Author, 2023)',
  harvard: 'Harvard (Author, 2023)',
  mla:     'MLA (Author 23)',
  ieee:    'IEEE [1]',
}

const LEVEL_LABELS: Record<AcademicLevel, string> = {
  UNDERGRADUATE: 'Undergraduate',
  MASTERS:       'Masters',
  PHD:           'PhD',
}

const SUGGESTION_CHIPS = [
  'Healthcare technology and patient care',
  'Artificial intelligence in education',
  'Climate change and sustainable agriculture',
  'Cybersecurity in financial systems',
  'Mental health interventions for youth',
]


// ── Shared sub-components ─────────────────────────────────────────────────────

function StepCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('max-w-3xl mx-auto bg-white rounded-xl border border-slate-200 shadow-sm', className)}>
      {children}
    </div>
  )
}

// ── Step 0: Research Topic ─────────────────────────────────────────────────────

const OWN_TOPIC_ID = '__own_topic__'

function ResearchTopicStep({
  project,
  isLoaded,
}: {
  project: ResearchProject
  /** The project shown is the server's copy, not one this browser kept from before. */
  isLoaded: boolean
  onNext:  () => void
}) {
  const { selectTopic, setGeneratedTitles, syncProject, updateProject } = useResearchStore()
  // The create-proposal flow only ever writes project.title, never fieldInterest (confirmed —
  // ProposalStudioPage's handleCreate passes ?title= into CreateProjectPayload.title only), so a
  // project created with a working title arrived here with an empty field despite already having
  // a real research question. Fall back to the title (excluding the generic placeholder) so that
  // text isn't silently discarded (Research Agent UX audit, 2026-10-03).
  const prefillFromTitle = !project.fieldInterest && project.title && project.title !== 'Untitled Research Project'
    ? project.title : ''
  const [field,    setField]      = useState(project.fieldInterest || prefillFromTitle)
  const [level,    setLevel]      = useState<AcademicLevel>(project.academicLevel)
  const [topics,   setLocalTopics] = useState<ResearchTopic[]>(project.suggestedTopics)
  const [chosen,   setChosen]     = useState<ResearchTopic | null>(project.selectedTopic)
  // Auto-select the user's pre-filled topic from the creation modal so "Confirm and continue"
  // succeeds immediately instead of returning HTTP 422 when the user already typed their topic.
  // PS-08: put back when a load replaces the project with a copy that has no topic (the card stayed ticked while the project
  // had none), and saved like a clicked card. Saved once, and only over the server's own copy: a save sends the whole
  // project, so one from a copy this browser kept could put old values over newer ones.
  const prefillRef = useRef<'none' | 'unsaved' | 'saved'>('none')
  useEffect(() => {
    if (!project.selectedTopic) {
      const own = chosen ?? (prefillFromTitle
        ? { id: OWN_TOPIC_ID, title: prefillFromTitle.trim(), description: '', tags: [], gapSummary: '' } : null)
      if (!own) return
      if (!chosen) setChosen(own)
      selectTopic(project.id, own)
      if (!project.fieldInterest && own.id === OWN_TOPIC_ID) updateProject(project.id, { fieldInterest: own.title })
      if (prefillRef.current === 'none') prefillRef.current = 'unsaved'
      return // the selection changes the project, which runs this again
    }
    if (!isLoaded || prefillRef.current !== 'unsaved') return
    prefillRef.current = 'saved'
    if (chosen && project.selectedTopic.title !== chosen.title) { setChosen(project.selectedTopic); return } // chosen elsewhere since
    syncProject(project.id).catch(() => toast.error('Could not save your topic. Try again.'))
  }, [project.id, project.selectedTopic, project.fieldInterest, isLoaded, prefillFromTitle, chosen, selectTopic, updateProject, syncProject])
  // When a topic is confirmed, show the summary view. Clicking "Edit Topic" flips back.
  const [confirmed, setConfirmed] = useState(!!project.selectedTopic)
  const [showPrefillBanner, setShowPrefillBanner] = useState(!!prefillFromTitle)
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  useAutoResize(textareaRef, field)

  const handleSelect = (t: ResearchTopic) => {
    setChosen(t)
    selectTopic(project.id, t)
    // The typed text is the field interest; it lived only in local state before, so the saved project kept "" (R22).
    const typed = field.trim()
    if (typed && typed !== project.fieldInterest) updateProject(project.id, { fieldInterest: typed })
    setConfirmed(true)
    setShowPrefillBanner(false)
    // Save the choice now rather than with the next step change, so a refresh or an earlier autosave cannot lose it.
    syncProject(project.id).catch(() => toast.error('Could not save your topic. Try again.'))
  }

  const handleUseOwnTopic = () => {
    const trimmed = field.trim()
    if (!trimmed) return
    handleSelect({ id: OWN_TOPIC_ID, title: trimmed, description: '', tags: [], gapSummary: '' })
  }

  const handleChangeTopic = () => {
    setChosen(null)
    selectTopic(project.id, null)
    setConfirmed(false)
    setLocalTopics([])
  }

  const handleChip = (chip: string) => {
    setField(chip)
    textareaRef.current?.focus()
  }

  const resultCards: (ResearchTopic & { isOwn?: boolean })[] = field.trim()
    ? [{ id: OWN_TOPIC_ID, title: field.trim(), description: '', tags: [], gapSummary: '', isOwn: true }, ...topics]
    : topics

  const handleCardKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const next = e.key === 'ArrowDown' ? (idx + 1) % resultCards.length : (idx - 1 + resultCards.length) % resultCards.length
    const el = document.getElementById(`topic-card-${resultCards[next].id}`)
    el?.focus()
  }

  // ── Confirmed topic summary view ─────────────────────────────────────────
  if (confirmed && chosen) {
    return (
      <StepCard>
        <div className="p-8">
          {/* Action buttons */}
          <div className="flex gap-3 mb-6">
            <button
              onClick={() => setConfirmed(false)}
              className="flex-1 flex items-center justify-center gap-2 border border-slate-200 rounded-lg py-2.5 px-4 text-[13px] font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <Edit2 size={13} /> Edit Topic
            </button>
            <button
              onClick={handleChangeTopic}
              className="flex-1 flex items-center justify-center gap-2 border border-slate-200 rounded-lg py-2.5 px-4 text-[13px] font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <RefreshCw size={13} /> Change Topic
            </button>
          </div>

          {/* Confirmed topic display */}
          <div className="mb-6">
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
              Your Research Topic
            </p>
            <p className="text-[17px] font-bold text-slate-900 leading-snug mb-3">
              {chosen.title}
            </p>
            <p className="text-[12px] text-slate-500 leading-relaxed">
              You can edit this topic or click <strong>Next</strong> to proceed to generating your research title.
            </p>
          </div>

          {/* A gap chosen from the literature (kept for projects that already picked one): refine its research question before titles are built from it. */}
          {chosen.id.startsWith('gap-') && (
            <GapQuestionEditor
              question={questionFromDescription(chosen.description)}
              gap={chosen.gapSummary}
              onSave={async q => {
                const next = { ...chosen, description: `${QUESTION_PREFIX} ${q}` }
                setChosen(next)
                selectTopic(project.id, next)
                setGeneratedTitles(project.id, [])
                await syncProject(project.id).catch(() => toast.error('Could not save your research question.'))
              }}
            />
          )}

          {/* Tags */}
          {chosen.tags?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-5">
              {chosen.tags.map(tag => (
                <span key={tag} className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px] font-medium">
                  {tag}
                </span>
              ))}
            </div>
          )}

          {/* Auto-save indicator */}
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-full bg-emerald-400" />
            <p className="text-[12px] text-slate-500">Progress automatically saved</p>
          </div>
        </div>
      </StepCard>
    )
  }

  // ── Topic generator view ──────────────────────────────────────────────────
  return (
    <StepCard>
      <div className="p-8">
        <p className="text-[13px] text-slate-600 mb-2">
          {field.trim()
            ? 'Review your topic. You will refine the title in the next step.'
            : 'Describe your field or interest, or start from an example below. You will refine the title in the next step.'}
        </p>
        <p className="mb-5">
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            <Clock size={11} aria-hidden="true" /> About 1-2 min
          </span>
        </p>

        {/* Pre-filled banner */}
        {showPrefillBanner && (
          <div className="bg-purple-tint border border-purple-accent/20 rounded-xl p-3.5 mb-5">
            <p className="text-[12px] text-purple-text">Pre-filled from your proposal. Review or change it below.</p>
          </div>
        )}

        {/* Academic Level */}
        <div className="mb-6">
          <label id="academic-level-label" className="block text-[13px] font-semibold text-slate-700 mb-2">Academic Level</label>
          <SegmentedControl<AcademicLevel>
            ariaLabelledBy="academic-level-label"
            value={level}
            onChange={setLevel}
            options={(['UNDERGRADUATE', 'MASTERS', 'PHD'] as AcademicLevel[]).map(l => ({ value: l, label: LEVEL_LABELS[l] }))}
          />
        </div>

        {/* Field textarea */}
        <div className="mb-5">
          <label htmlFor="research-topic-field" className="block text-[13px] font-semibold text-slate-700 mb-2">
            Enter your research topic or existing title
          </label>
          <textarea
            id="research-topic-field"
            ref={textareaRef}
            value={field}
            onChange={e => setField(e.target.value)}
            placeholder="A broad topic (e.g. digital learning adoption among university students) or a title you already have. You don't need a final title to look for gaps."
            rows={2}
            data-gramm="false"
            data-gramm_editor="false"
            data-enable-grammarly="false"
            className="w-full bg-white border border-slate-200 rounded-xl p-4 text-[13px] text-slate-700 placeholder-slate-500 resize-none overflow-hidden outline-none focus:border-purple-accent focus:ring-2 focus:ring-purple-tint transition-all"
          />
        </div>

        {/* Chips — only while the field is empty, so they read as starting points, not clutter
            once the student has already written something. */}
        {!field.trim() && (
          <div className="mb-6">
            <p className="text-[12px] text-slate-500 font-medium mb-2">Or start from an example:</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTION_CHIPS.map(chip => (
                <button
                  key={chip}
                  onClick={() => handleChip(chip)}
                  className="px-3 py-1.5 rounded-full border border-slate-200 text-[12px] text-slate-600 hover:border-purple-accent hover:text-purple-text hover:bg-purple-tint transition-all"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

      </div>

      {/* ── Topic cards (own-topic option + generated suggestions) ─────────── */}
      <AnimatePresence>
        {resultCards.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            className="border-t border-slate-100 overflow-hidden"
          >
            <div className="p-8 pt-6">
              <h3 ref={resultsHeadingRef} tabIndex={-1} className="text-[15px] font-bold text-slate-800 mb-0.5 outline-none">
                {topics.length > 0 ? 'Topic options' : 'Your topic'}
              </h3>
              {resultCards.length >= 2 && (
                <p className="text-[12px] text-slate-600 mb-4">Click a topic to select it.</p>
              )}

              <div role="radiogroup" aria-label="Research topic options" className="space-y-4">
                {resultCards.map((t, idx) => {
                  const isOwn = t.id === OWN_TOPIC_ID
                  const isSelected = chosen?.id === t.id
                  return (
                    <button
                      id={`topic-card-${t.id}`}
                      key={t.id}
                      role="radio"
                      aria-checked={isSelected}
                      tabIndex={isSelected || (!chosen && idx === 0) ? 0 : -1}
                      onKeyDown={e => handleCardKeyDown(e, idx)}
                      onClick={() => isOwn ? handleUseOwnTopic() : handleSelect(t)}
                      className={cn(
                        'w-full text-left bg-white border rounded-xl p-5 cursor-pointer transition-all duration-200 relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/50',
                        isSelected
                          ? 'border-2 border-purple-accent bg-purple-tint/30 shadow-sm'
                          : 'border border-slate-200 hover:bg-slate-50/50 hover:border-slate-300',
                      )}
                    >
                      <div className={cn(
                        'absolute top-4 right-4 w-5 h-5 rounded-full border-2 flex items-center justify-center',
                        isSelected ? 'border-purple-accent bg-purple-accent' : 'border-slate-300',
                      )}>
                        {isSelected && <Check size={11} className="text-white" />}
                      </div>

                      {isOwn ? (
                        <>
                          <p className="text-[11px] font-bold uppercase tracking-wide text-purple-text mb-1.5">Use my topic as written</p>
                          <p className="text-[14px] font-semibold text-slate-800 leading-snug pr-8">{t.title}</p>
                        </>
                      ) : (
                        <TopicCardBody topic={t} />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </StepCard>
  )
}

// Compact by default — full description and tags only on "Show details", so two cards can be
// compared without a 450px scroll each (Research Agent UX audit, 2026-10-03). The gap text was
// removed: generateTopics returns no supporting papers, so it was an unverified claim.
function TopicCardBody({ topic }: { topic: ResearchTopic }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <div onClick={e => e.stopPropagation()}>
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">Unverified idea</p>
      <p className="text-[14px] font-bold text-slate-900 leading-snug pr-8 mb-2">{topic.title}</p>
      <p className={cn('text-[12px] text-slate-600 leading-relaxed mb-2', !expanded && 'line-clamp-2')}>
        {topic.description}
      </p>
      {topic.tags?.length > 0 && expanded && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {topic.tags.map(tag => (
            <span key={tag} className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px] font-medium">
              {tag}
            </span>
          ))}
        </div>
      )}
      {/* No gap text here: generateTopics' gapSummary is an unchecked model assertion over six
          truncated abstracts. Verified gaps come only from Find research gaps. */}
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        className="text-[11px] font-medium text-purple-accent hover:text-purple-deep mt-2 transition-colors"
      >
        {expanded ? 'Show less' : 'Show details'}
      </button>
    </div>
  )
}

// Coarse keyword classifier for GeneratedTitle.methodology free text (e.g. "Cross-Sectional
// Survey", "Mixed-Methods Investigation") into the three canonical Tier 1 buckets the
// Methodology Type step uses. Used to pre-fill that step from whichever title the student
// picked — mirrors (and is a superset of) ResearchPrompts.ClassifyMethodology server-side,
// which only matches the literal words "qualitative"/"quantitative"/"mixed".
// ── Step 1: Research Title ─────────────────────────────────────────────────────

// Coarse keyword classifier for GeneratedTitle.methodology free text, so an already-confirmed
// methodology can be checked against what each title implies — mirrors (and is a superset of)
// ResearchPrompts.ClassifyMethodology server-side, which only matches the literal words
// "qualitative"/"quantitative"/"mixed". Display-only flag, never auto-corrects anything.
function classifyTitleDesign(methodology: string): 'Qualitative' | 'Quantitative' | 'Mixed Methods' | null {
  const text = methodology.toLowerCase()
  if (text.includes('mixed')) return 'Mixed Methods'
  if (text.includes('qualitative')) return 'Qualitative'
  if (text.includes('quantitative') || text.includes('survey') || text.includes('cross-sectional') || text.includes('experiment')) return 'Quantitative'
  return null
}

function ResearchTitleStep({ project }: { project: ResearchProject }) {
  const { updateProject, setGeneratedTitles } = useResearchStore()
  const [, setSearchParams] = useSearchParams()

  const existingTitles = project.generatedTitles ?? []
  const [titles,          setTitles]      = useState<GeneratedTitle[]>(existingTitles)
  const [selectedId,      setSelectedId]  = useState<string | null>(
    // Pre-select whichever title matches the stored project title, if any
    existingTitles.find(t => t.titleText === project.title)?.id ?? null
  )
  const [customTitle,     setCustomTitle] = useState(
    // Pre-fill custom input if the stored title doesn't match any generated one
    existingTitles.some(t => t.titleText === project.title) ? '' : (
      project.title === 'Untitled Research Project' ? '' : project.title
    )
  )
  const [generating, setGenerating] = useState(false)
  const [pendingRegenerateConfirm, setPendingRegenerateConfirm] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const customInputRef = useRef<HTMLInputElement>(null)
  const regenSubmittingRef = useRef(false)

  const chosenTopic = project.selectedTopic?.title ?? project.fieldInterest
  const hasSelection = Boolean(selectedId || customTitle.trim())

  const doGenerate = useCallback(async () => {
    if (!chosenTopic.trim() || regenSubmittingRef.current) return
    regenSubmittingRef.current = true
    setGenerating(true)
    try {
      const results = await researchApi.generateTitles(project.id, chosenTopic, project.academicLevel)
      setTitles(results)
      setGeneratedTitles(project.id, results)
      // The student's existing title is never discarded: it stays selected if a new card matches it, otherwise it
      // stays as their own (custom) title, so the stored title and what the step shows always agree.
      const current = useResearchStore.getState().projects.find(p => p.id === project.id)?.title ?? project.title
      const keep = hasRealProjectTitle(current) ? current : ''
      const match = keep ? results.find(r => r.titleText === keep) : undefined
      setSelectedId(match?.id ?? null)
      setCustomTitle(match ? '' : keep)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Failed to generate titles. Please try again.'))
    } finally {
      setGenerating(false)
      regenSubmittingRef.current = false
    }
  }, [project.id, chosenTopic, project.academicLevel])

  const handleRegenerateAllClick = () => {
    if (hasSelection) { setPendingRegenerateConfirm(true); return }
    doGenerate()
  }

  // Auto-generate on first load only when there is nothing to show yet: no cached titles and no title of the
  // student's own. A project that already has a title gets suggestions only when the student asks for them.
  useEffect(() => {
    if (shouldAutoGenerateTitles(existingTitles.length, project.title, chosenTopic)) {
      doGenerate()
    }
  }, []) // run once on mount

  const handleSelectCard = (t: GeneratedTitle) => {
    setSelectedId(t.id)
    setCustomTitle('')
    // Only pre-fill the canonical field when it classifies cleanly — leaving it unset is better
    // than writing a guess the Methodology Type step (and backend branching) can't recognise.
    updateProject(project.id, { title: t.titleText })
  }

  // Debounced custom-title sync — 600 ms after the user stops typing
  const handleCustomChange = (val: string) => {
    setCustomTitle(val)
    setSelectedId(null)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      updateProject(project.id, { title: val || 'Untitled Research Project' })
    }, 600)
  }

  // "Edit" on a generated card: no per-title edit handler exists anywhere (confirmed via
  // discovery — the backend only ever regenerates the whole batch), so editing a generated
  // title reuses the same custom-title field, pre-filled with that title's text, rather than
  // inventing a per-title update call.
  const handleEditCard = (t: GeneratedTitle) => {
    setSelectedId(null)
    handleCustomChange(t.titleText)
    customInputRef.current?.focus()
  }

  const methodologyMismatch = project.methodologyType
    ? titles.find(t => {
        const design = classifyTitleDesign(t.methodology)
        return design && design !== project.methodologyType
      })
    : null

  if (!chosenTopic.trim()) {
    return (
      <StepCard>
        <div className="p-8 text-center">
          <p className="text-[14px] font-semibold text-slate-700 mb-1">No topic confirmed yet</p>
          <p className="text-[13px] text-slate-500 mb-4">Choose or write a research topic first — titles are generated from it.</p>
          <button
            onClick={() => setSearchParams({ step: '0' })}
            className="px-4 py-2 rounded-lg bg-purple-accent hover:bg-purple-deep text-white text-[13px] font-medium transition-colors"
          >
            Go to Research Topic
          </button>
        </div>
      </StepCard>
    )
  }

  return (
    <StepCard>
      <div className="p-8">
        {/* Carry-over card */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">
                Your Research Topic
              </p>
              <p className="text-[14px] font-semibold text-slate-800 leading-snug">{chosenTopic}</p>
            </div>
            <button
              onClick={() => setSearchParams({ step: '0' })}
              className="shrink-0 flex items-center gap-1 text-[12px] font-medium text-purple-accent hover:text-purple-deep transition-colors"
            >
              <Edit2 size={12} /> Edit
            </button>
          </div>
          {project.selectedTopic?.id.startsWith('gap-') && project.selectedTopic.gapSummary && (
            <p className="text-[12px] text-slate-500 mt-2 leading-relaxed">{project.selectedTopic.gapSummary}</p>
          )}
        </div>

        {/* Header row */}
        <div className="flex items-center justify-between mb-4">
          <p className="text-[15px] font-bold text-slate-800">Research titles</p>
          <Tooltip label="Regenerating replaces every title below">
            <button
              onClick={handleRegenerateAllClick}
              disabled={generating}
              className="flex items-center gap-1.5 bg-purple-accent hover:bg-purple-deep text-white text-[12px] font-medium rounded-lg px-3 py-1.5 transition-colors disabled:opacity-60"
            >
              {generating
                ? <><Loader2 size={12} className="animate-spin" /> Generating…</>
                : <><RefreshCw size={12} /> Regenerate all</>}
            </button>
          </Tooltip>
        </div>

        {/* Loading skeleton */}
        {generating && (
          <div className="space-y-3 mb-6">
            {[1, 2, 3].map(i => (
              <div key={i} className="border border-slate-200 rounded-xl p-4 animate-pulse">
                <div className="h-3 bg-slate-200 rounded w-4/5 mb-2" />
                <div className="h-3 bg-slate-200 rounded w-2/3" />
              </div>
            ))}
          </div>
        )}

        {!generating && (
          <div role="radiogroup" aria-label="Research title options" className="space-y-3 mb-2">
            {/* Write my own — first option, same selected treatment as generated cards */}
            <div
              className={cn(
                'border rounded-xl p-4 transition-all duration-150',
                selectedId === null && customTitle.trim()
                  ? 'border-2 border-purple-accent bg-purple-tint/30 shadow-sm'
                  : 'border-slate-200 bg-white',
              )}
            >
              <label htmlFor="custom-title-input" className="block text-[12px] font-semibold text-slate-700 mb-1.5">
                Write my own title
              </label>
              <input
                id="custom-title-input"
                ref={customInputRef}
                value={customTitle}
                onChange={e => handleCustomChange(e.target.value)}
                placeholder="Type your own research title…"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-[13px] text-slate-800 placeholder-slate-400 outline-none focus:border-purple-accent focus:ring-2 focus:ring-purple-tint transition-all"
              />
              {customTitle && (
                <p className="text-[11px] text-slate-400 mt-1.5 text-right">
                  {customTitle.split(' ').filter(Boolean).length} words
                </p>
              )}
            </div>

            {/* Generated titles */}
            {titles.map(t => {
              const isSelected = selectedId === t.id
              const design = classifyTitleDesign(t.methodology)
              const mismatches = Boolean(project.methodologyType && design && design !== project.methodologyType)
              return (
                <div
                  key={t.id}
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={0}
                  onClick={() => handleSelectCard(t)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleSelectCard(t) } }}
                  className={cn(
                    'group block w-full text-left border rounded-xl p-4 text-sm transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/50',
                    isSelected
                      ? 'border-2 border-purple-accent bg-purple-tint/30 shadow-sm'
                      : 'border-slate-200 hover:border-slate-400 bg-white',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className={cn(
                      'text-[13px] leading-snug font-medium',
                      isSelected ? 'text-slate-900' : 'text-slate-700',
                    )}>
                      {t.titleText}
                    </p>
                    <button
                      onClick={e => { e.stopPropagation(); handleEditCard(t) }}
                      className="shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-purple-accent transition-all"
                    >
                      <Edit2 size={11} /> Edit
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                    <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium">
                      {t.methodology}
                    </span>
                    {mismatches && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-tint text-amber-text text-[11px] font-medium">
                        <AlertTriangle size={10} /> Differs from your chosen methodology
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {!generating && (
          <p className="text-[11px] text-slate-400 mb-5">
            {project.methodologyType
              ? methodologyMismatch
                ? 'One or more titles suggest a different design than your confirmed methodology — pick one that matches, or adjust your methodology on that step.'
                : ''
              : "Titles suggest a design. You'll confirm your methodology in step 4."}
          </p>
        )}

        {/* Workspace name note — there's no separate rename; the title chosen here is the
            same field the proposal list and breadcrumb both read. */}
        <p className="text-[11px] text-slate-400 mb-5">
          This also becomes your proposal's name in Proposal Studio — you can rename it any time.
        </p>

        {/* Auto-save indicator */}
        {!generating && (
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-full bg-emerald-400" />
            <p className="text-[12px] text-slate-400">Progress automatically saved</p>
          </div>
        )}
      </div>

      <AnimatePresence>
        {pendingRegenerateConfirm && (
          <ConfirmActionModal
            title="Regenerate all titles?"
            message="This replaces every suggested title below. Your current title is kept until you choose another one."
            confirmLabel="Regenerate all"
            onClose={() => setPendingRegenerateConfirm(false)}
            onConfirm={async () => { setPendingRegenerateConfirm(false); await doGenerate() }}
          />
        )}
      </AnimatePresence>
    </StepCard>
  )
}

// ── Step 2: Location ──────────────────────────────────────────────────────────

function LocationStep({ project }: { project: ResearchProject }) {
  const { setContent, updateProject } = useResearchStore()

  const enabled    = (project.sectionContent['location-enabled'] ?? 'true') !== 'false'
  // Both fields persist to real columns that ResearchPrompts.cs/ResearchService.cs
  // interpolate into every chapter-generation prompt ("Study Location: ..." /
  // "Study Population: ...") — previously these only lived in the generic
  // sectionContent bag and never reached generated content at all.
  const area       = project.studyLocation ?? ''
  const population = project.studyPopulation ?? ''

  const toggle = () => setContent(project.id, 'location-enabled', enabled ? 'false' : 'true')

  const canProceed = !enabled || (area.trim().length > 0 && population.trim().length > 0)

  return (
    <StepCard>
      <div className="p-8">
        {/* Header + toggle */}
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-[16px] font-bold text-slate-800">Research Project Location</h2>
          <button
            onClick={toggle}
            className="flex items-center gap-2 text-[12px] font-semibold text-slate-600 select-none"
          >
            <span className={cn(
              'relative inline-flex w-9 h-5 rounded-full transition-colors duration-200',
              enabled ? 'bg-[#1e293b]' : 'bg-slate-300',
            )}>
              <span className={cn(
                'absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all duration-200',
                enabled ? 'left-[18px]' : 'left-0.5',
              )} />
            </span>
            {enabled ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        {enabled ? (
          <>
            <p className="text-[13px] text-slate-600 mb-6 leading-relaxed">
              Location is enabled. Provide the geographical location and population for your research study.{' '}
              <span className="text-sky-600">This information will be used throughout your proposal to ensure context-specific content generation.</span>
            </p>

            {/* Geographical Area */}
            <div className="mb-5">
              <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                Geographical Area <span className="text-red-500">*</span>
              </label>
              <p className="text-[12px] text-slate-500 mb-2">
                Enter the country and name of place where you're going to conduct the study. Can be a school, company, clinic, hospital, etc.
              </p>
              <input
                value={area}
                onChange={e => updateProject(project.id, { studyLocation: e.target.value })}
                placeholder="e.g., Mulago Out Patient Clinic, Kampala, Uganda"
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-[13px] text-slate-700 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100 transition-all placeholder-slate-400"
              />
            </div>

            {/* Population */}
            <div className="mb-5">
              <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                Population <span className="text-red-500">*</span>
              </label>
              <p className="text-[12px] text-slate-500 mb-2">
                Specify the population you're going to study. Can be people (e.g., patients, students, healthcare workers), objects, or other entities.
              </p>
              <textarea
                rows={3}
                value={population}
                onChange={e => updateProject(project.id, { studyPopulation: e.target.value })}
                placeholder="e.g., Patients visiting the clinic, Healthcare workers, AI chatbots"
                className="w-full bg-white border border-slate-200 rounded-xl p-4 text-[13px] text-slate-700 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100 transition-all placeholder-slate-400 resize-none"
              />
            </div>

            {!canProceed && (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-xl">
                <p className="text-[12px] text-amber-700">
                  Please fill in both fields before proceeding. This information is required for generating contextually appropriate content.
                </p>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="text-[13px] text-slate-500 mb-5 leading-relaxed">
              Location is disabled. Your research will not include specific geographical or population context.
              You can enable it anytime by toggling the switch above.
            </p>
            <div className="border border-slate-200 rounded-xl p-6 text-center mb-5">
              <p className="text-[13px] font-medium text-slate-500 mb-1">Location Disabled</p>
              <p className="text-[12px] text-slate-400">
                Your research will proceed without specific geographical context. Enable location above to add context-specific information.
              </p>
            </div>
          </>
        )}

        {/* Context summary — shown when values exist */}
        {(area || population) && (
          <div className="border border-slate-200 rounded-xl p-4 mb-4">
            <p className="text-[12px] font-semibold text-slate-700 mb-2">Research Context Summary</p>
            <p className="text-[12px] text-slate-600 mb-1">
              <span className="font-medium text-slate-700">Location: </span>{area || '—'}
            </p>
            <p className="text-[12px] text-slate-600 mb-2">
              <span className="font-medium text-slate-700">Population: </span>{population || '—'}
            </p>
            <p className="text-[11px] text-sky-600 leading-relaxed">
              This information will be used throughout your proposal to ensure all generated content is contextually relevant to your study location and population.
            </p>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <div className="w-2 h-2 rounded-full bg-emerald-400" />
          <p className="text-[12px] text-slate-400">Progress automatically saved</p>
        </div>
      </div>
    </StepCard>
  )
}

// ── Step: Methodology Type ──────────────────────────────────────────────────────

type MethodologyTier1 = 'Qualitative' | 'Quantitative' | 'Mixed Methods'

const METHODOLOGY_TIER1: { value: MethodologyTier1; description: string }[] = [
  { value: 'Qualitative',   description: 'Interviews, focus groups, case studies — explores meaning and experience through non-numerical data.' },
  { value: 'Quantitative',  description: 'Surveys, experiments, statistical analysis — measures variables and tests relationships numerically.' },
  { value: 'Mixed Methods', description: 'Combines qualitative and quantitative strands within a single study.' },
]

const METHODOLOGY_TIER2: Record<MethodologyTier1, string[]> = {
  'Qualitative': ['Case Study', 'Phenomenology', 'Grounded Theory', 'Narrative Inquiry', 'Other'],
  'Quantitative': ['Correlational', 'Experimental', 'Quasi-Experimental', 'Case Study', 'Other'],
  'Mixed Methods': ['Case Study', 'Correlational', 'Other'],
}

const RECOMMENDATION_KEY = 'methodology-recommendation-v1'
const CONFIRMATION_SOURCE_KEY = 'methodology-confirmation-source'
const METHODOLOGY_TIME_FRAMES = ['Cross-sectional', 'Longitudinal', 'Unspecified']
const METHODOLOGY_COLLECTION = [...DATA_COLLECTION_OPTIONS]
const METHODOLOGY_ANALYSIS = ['Regression', 'Thematic Analysis', 'Descriptive Statistics', 'Other']
const METHODOLOGY_MIXED_DESIGNS = ['Convergent', 'Explanatory Sequential', 'Exploratory Sequential', 'Unspecified']

// Chapters whose framing/vocabulary branches on methodology type — kept in sync with
// MethodologySensitiveSectionCodes in ResearchService.cs and the branches in ResearchPrompts.
// docs/OPEN_ITEMS.md #81 — this list was missing "3.3" and "5.2" relative to the backend's
// authoritative list; the backend independently re-gates both (this is a client-side pre-check
// only), but the mismatch meant the friendly toast below never fired for those two codes.

function MethodologyTypeStep({ project }: { project: ResearchProject }) {
  const { updateProject, syncProject, loadProject, loadSections, setContent } = useResearchStore()
  const dbSections = useResearchStore(s => s.sections[project.id] ?? EMPTY_SECTIONS)
  const [loadingSuggestion, setLoadingSuggestion] = useState(false)
  const [suggestionError, setSuggestionError] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const requestRef = useRef(0)
  const { confirm: ask, dialog: confirmDialog } = useConfirm()

  // Setup steps run before the chapter-writing screen's own initSections/loadSections effect —
  // load here too so the "already generated content" lock-check below isn't working off a
  // stale/empty cache for a project the student is revisiting.
  useEffect(() => { loadSections(project.id) }, [project.id, loadSections])

  const tier1 = project.methodologyType as MethodologyTier1 | undefined
  const tier2 = project.methodologySubType ?? ''
  const hasGeneratedContent = dbSections.some(s => s.content && s.content.trim().length > 0)
  const dependentSections = methodologyDependentSections(dbSections)
  const affectedSections = sectionsAffectedByMethodologyChange(dbSections)
  const suggestion = (() => {
    try { return JSON.parse(project.sectionContent[RECOMMENDATION_KEY] ?? '') as MethodologyRecommendation }
    catch { return null }
  })()
  const currentFingerprint = methodologyInputFingerprint({ title: project.title, topic: project.selectedTopic?.title ?? project.fieldInterest, context: `${project.studyLocation ?? ''}|${project.studyPopulation ?? ''}|${project.academicLevel}` })
  const suggestionIsStale = Boolean(suggestion && suggestion.inputFingerprint !== currentFingerprint)

  const generateSuggestion = useCallback((clarificationAnswer?: string) => {
    const requestId = ++requestRef.current
    setLoadingSuggestion(true)
    setSuggestionError(false)
    const input = { title: project.title, topic: project.selectedTopic?.title ?? project.fieldInterest, context: `${project.studyLocation ?? ''}|${project.studyPopulation ?? ''}|${project.academicLevel}` }

    const persist = (next: MethodologyRecommendation) => {
      if (requestRef.current !== requestId) return
      setContent(project.id, RECOMMENDATION_KEY, JSON.stringify(next))
      return syncProject(project.id).catch(() => setSuggestionError(true))
    }
    // Local, synchronous fallback — used when the backend AI call fails (network error, 503,
    // etc.) so the suggestion panel still has something to show rather than a bare error state.
    // Doesn't receive clarificationAnswer — the deterministic engine has no way to act on a
    // free-form answer, so a clarification click that hits this path just re-runs the same
    // keyword pass on the original input.
    const fallbackToLocalEngine = () => {
      if (requestRef.current !== requestId) return
      try { void persist(recommendMethodology(input)) }
      catch { setSuggestionError(true) }
    }

    researchApi.recommendMethodology(project.id, clarificationAnswer)
      .then(result => {
        if (requestRef.current !== requestId) return
        void persist({
          ...result,
          design: result.design ?? undefined,
          alternative: result.alternative ?? undefined,
          clarificationQuestion: result.clarificationQuestion ?? undefined,
          clarificationOptions: result.clarificationOptions,
          inputFingerprint: methodologyInputFingerprint(input),
          version: 'methodology-recommendation-v1',
        })
      })
      .catch(fallbackToLocalEngine)
      .finally(() => { if (requestRef.current === requestId) setLoadingSuggestion(false) })
  }, [project.id, project.title, project.selectedTopic?.title, project.fieldInterest, project.studyLocation, project.studyPopulation, project.academicLevel, setContent, syncProject])

  useEffect(() => {
    if (!suggestion && project.title && project.title !== 'Untitled Research Project') generateSuggestion()
    return () => { requestRef.current += 1 }
  }, [project.id])

  const savingApproachRef = useRef<MethodologyTier1 | null>(null)
  const saveApproach = async (value: MethodologyTier1, source: 'accepted-suggestion' | 'manual-choice') => {
    // PS-11: one choice is one request. A second click on the same choice waits for the first, and the one-time confirm
    // below is for a choice made before this page opened, never for the one being saved here.
    if (savingApproachRef.current === value) return
    savingApproachRef.current = value
    autoConfirmedRef.current = true
    try { await saveAndConfirmApproach(value, source) }
    finally { if (savingApproachRef.current === value) savingApproachRef.current = null }
  }

  const saveAndConfirmApproach = async (value: MethodologyTier1, source: 'accepted-suggestion' | 'manual-choice') => {
    requestRef.current += 1
    updateProject(project.id, { methodologyType: value, methodologySubType: source === 'accepted-suggestion' ? (suggestion?.design ?? '') : (tier1 === value ? tier2 : '') })
    setContent(project.id, CONFIRMATION_SOURCE_KEY, source)
    try { await syncProject(project.id) }
    catch { toast.error('Could not save the research approach.'); return }
    // Refinement/confirm box hidden: choosing the approach is the confirmation.
    if (!SHOW_METHODOLOGY_REFINEMENT) await confirmMethodology(value, { skipImpactPrompt: true })
    else toast.success('Research approach saved.')
  }

  const applyTier1 = async (value: MethodologyTier1, source: 'accepted-suggestion' | 'manual-choice' = 'manual-choice') => {
    if (tier1 && tier1 !== value && hasGeneratedContent) {
      const n = affectedSections.length
      const ok = await ask({
        title: 'Change the research approach?',
        message: n > 0
          ? (
            <>
              <p>{methodologyChangeWarning(n)}</p>
              <p className="mt-2">Affected: {affectedSections.map(x => x.label).join(', ')}. Nothing is rewritten automatically.</p>
            </>
          )
          : `Chapters you have already drafted assumed "${tier1}". Changing this may mean regenerating them.`,
        confirmLabel: 'Change approach',
        tone: 'warning',
      })
      if (!ok) return
    }
    void saveApproach(value, source)
  }

  const applyTier2 = (value: string) => {
    const next = tier2 === value ? '' : value // click the selected pill again to deselect
    updateProject(project.id, { methodologySubType: next })
    setContent(project.id, 'methodology-design', next)
    syncProject(project.id).catch(() => toast.error('Could not save methodology refinement.'))
  }

  const saveDetail = (key: string, value: string) => {
    setContent(project.id, key, value)
    syncProject(project.id).then(() => toast.success('Methodology detail saved.')).catch(() => toast.error('Could not save methodology detail.'))
  }

  // docs/OPEN_ITEMS.md #81 — the explicit confirmation action. Distinct from the tier1/tier2
  // pickers above, which only ever autosave a free-editing scratch value via `sync` — this is
  // what actually unlocks generation/approval for methodology-sensitive chapters server-side.
  // Business rule SD-BR1 (UI half): a methodology is not confirmable without a data-collection method, because
  // the data collection, data management and ethics chapters are written from it and are blocked at approval
  // while it is blank. Re-confirmation is also offered when only the details changed (same type), so a project
  // that was confirmed with the field blank can be corrected without changing its methodology type.
  const selectedCollection = project.sectionContent['methodology-data-collection'] ?? ''
  const confirmedCollection = project.confirmedMethodology?.dataCollectionApproach ?? ''
  const methodologyTypeChanged = !project.confirmedMethodology || project.confirmedMethodology.methodologyType !== tier1
  const methodologyDetailsChanged = !methodologyTypeChanged && selectedCollection !== confirmedCollection
  const confirmedWithoutCollection = !methodologyTypeChanged && !confirmedCollection

  // Hidden confirm box: a project that picked an approach but never confirmed it (made before the box was
  // hidden) is confirmed once here, so methodology-dependent chapters are not left locked with no button.
  const autoConfirmedRef = useRef(false)
  useEffect(() => {
    if (SHOW_METHODOLOGY_REFINEMENT || autoConfirmedRef.current || !tier1 || project.confirmedMethodology) return
    autoConfirmedRef.current = true
    void confirmMethodology(tier1, { skipImpactPrompt: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tier1, project.confirmedMethodology])

  const confirmMethodology = async (type: MethodologyTier1 | undefined = tier1, opts: { skipImpactPrompt?: boolean } = {}) => {
    if (!type) return
    if (project.confirmedMethodology?.methodologyType === type && !SHOW_METHODOLOGY_REFINEMENT) return
    if (!opts.skipImpactPrompt && project.confirmedMethodology && project.confirmedMethodology.methodologyType !== tier1) {
      try {
        const impact = await researchApi.previewMethodologyChangeImpact(project.id, tier1)
        if (impact.isGenuineChange) {
          const parts = [
            impact.affectedApprovedSectionCodes.length > 0
              ? `${impact.affectedApprovedSectionCodes.length} approved chapter(s) (${impact.affectedApprovedSectionCodes.join(', ')}) will be un-approved and flagged for review`
              : null,
            impact.affectedDraftSectionCodes.length > 0
              ? `${impact.affectedDraftSectionCodes.length} draft chapter(s) (${impact.affectedDraftSectionCodes.join(', ')}) will be flagged for review`
              : null,
          ].filter(Boolean)
          const ok = await ask({
            title: 'Change the confirmed methodology?',
            message: (
              <>
                <p>From <strong className="font-semibold text-slate-800">{project.confirmedMethodology.methodologyType}</strong> to <strong className="font-semibold text-slate-800">{tier1}</strong>.</p>
                {parts.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1 pl-5">{parts.map(p => <li key={p}>{p}</li>)}</ul>
                )}
                <p className="mt-2">Content is preserved, not deleted.</p>
              </>
            ),
            confirmLabel: 'Change methodology',
            tone: 'warning',
          })
          if (!ok) return
        }
      } catch {
        // Preview failing shouldn't block confirmation itself — the backend re-derives the same
        // impact deterministically when it actually confirms, so this is best-effort UX only.
      }
    }

    setConfirming(true)
    try {
      await researchApi.confirmMethodology(project.id, {
        methodologyType: type,
        methodologySubType: type === tier1 ? tier2 : '',
        timeHorizon: project.sectionContent['methodology-time-frame'] ?? '',
        dataCollectionApproach: project.sectionContent['methodology-data-collection'] ?? '',
        dataAnalysisApproach: project.sectionContent['methodology-analysis'] ?? '',
      })
      await loadProject(project.id)
      toast.success(SHOW_METHODOLOGY_REFINEMENT ? 'Methodology confirmed.' : `Research approach confirmed: ${type}.`)
    } catch {
      toast.error('Could not confirm methodology.')
    } finally {
      setConfirming(false)
    }
  }

  return (
    <StepCard>
      <div className="p-8">
        <p className="text-[13px] mb-4 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          This sets the language and structure of your methodology chapters: qualitative studies use constructs and
          trustworthiness criteria, quantitative studies use variables and statistical validity.
        </p>

        {dependentSections.some(x => x.status === 'Approved') && (
          <div className="mb-4"><FinishedProposalNotice sections={dependentSections} affected={affectedSections} /></div>
        )}

        <MethodologySuggestion
          suggestion={suggestion}
          confirmed={project.confirmedMethodology?.methodologyType}
          loading={loadingSuggestion}
          error={suggestionError}
          stale={suggestionIsStale}
          onAccept={approach => void applyTier1(approach as MethodologyTier1, 'accepted-suggestion')}
          onRerun={generateSuggestion}
        />

        <SelectableCardGroup id="methodology-options" ariaLabel="Confirmed research approach" className="mb-4">
          {METHODOLOGY_TIER1.map(opt => (
            <SelectableCard
              key={opt.value}
              title={opt.value}
              description={opt.description}
              selected={tier1 === opt.value}
              badge={!loadingSuggestion && suggestion?.approach === opt.value ? 'Suggested' : undefined}
              onSelect={() => void applyTier1(opt.value)}
            />
          ))}
        </SelectableCardGroup>

        {!tier1 && (
          <div className="mb-6 p-3 bg-amber-50 border border-amber-200 rounded-xl">
            <p className="text-[12px] text-amber-700">
              Required — Chapter 5 sections that depend on methodology can't be generated until
              this is set.
            </p>
          </div>
        )}

        {SHOW_METHODOLOGY_REFINEMENT && tier1 && (
          <div className="mb-2">
            <p className="text-[13px] font-semibold text-slate-700 mb-1">
              Refine further <span className="text-slate-400 font-normal">(optional)</span>
            </p>
            <p className="text-[12px] text-slate-500 mb-3">
              Narrows chapter wording further — e.g. experimental vs. correlational designs use
              different variable framing. Skip if you're not sure yet.
            </p>
            <div className="flex flex-wrap gap-2">
              {METHODOLOGY_TIER2[tier1].map(sub => (
                <button
                  key={sub}
                  onClick={() => applyTier2(sub)}
                  className={cn(
                    'px-3 py-1.5 rounded-full text-[12px] font-medium border transition-all',
                    tier2 === sub
                      ? 'border-slate-800 bg-slate-800 text-white'
                      : 'border-slate-200 text-slate-600 hover:border-slate-300',
                  )}
                >
                  {sub}
                </button>
              ))}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <MethodologyDetailSelect label="Time frame" value={project.sectionContent['methodology-time-frame'] ?? ''} options={METHODOLOGY_TIME_FRAMES} onChange={value => saveDetail('methodology-time-frame', value)} />
              <MethodologyDetailSelect label="Data collection" value={project.sectionContent['methodology-data-collection'] ?? ''} options={METHODOLOGY_COLLECTION} onChange={value => saveDetail('methodology-data-collection', value)} />
              <MethodologyDetailSelect label="Analysis" value={project.sectionContent['methodology-analysis'] ?? ''} options={METHODOLOGY_ANALYSIS} onChange={value => saveDetail('methodology-analysis', value)} />
              {tier1 === 'Mixed Methods' && <MethodologyDetailSelect label="Mixed-methods design" value={project.sectionContent['methodology-mixed-design'] ?? ''} options={METHODOLOGY_MIXED_DESIGNS} onChange={value => saveDetail('methodology-mixed-design', value)} />}
            </div>
          </div>
        )}

        {SHOW_METHODOLOGY_REFINEMENT && tier1 && (
          <div className={cn(
            'mt-4 rounded-xl border p-4',
            project.confirmedMethodology
              ? project.confirmedMethodology.methodologyType === tier1
                ? 'border-emerald-200 bg-emerald-50'
                : 'border-amber-200 bg-amber-50'
              : 'border-amber-200 bg-amber-50',
          )}>
            {project.confirmedMethodology && project.confirmedMethodology.methodologyType === tier1 ? (
              <>
                <p className="text-[12px] font-semibold text-emerald-800">
                  ✓ Confirmed — {project.confirmedMethodology.methodologyType}
                  {project.confirmedMethodology.methodologySubType ? ` · ${project.confirmedMethodology.methodologySubType}` : ''}
                  {' '}(version {project.confirmedMethodology.version})
                </p>
                <p className="mt-1 text-[11px] text-emerald-700">
                  Confirmed {new Date(project.confirmedMethodology.confirmedAtUtc).toLocaleDateString()}.
                  Methodology-dependent chapters can now be generated and approved.
                </p>
              </>
            ) : (
              <>
                <p className="text-[12px] font-semibold text-amber-800">
                  {project.confirmedMethodology ? 'Methodology changed — re-confirmation required' : 'Not yet confirmed'}
                </p>
                <p className="mt-1 text-[11px] text-amber-700">
                  Methodology-dependent chapters (Hypotheses, Sampling, Study Variables, Quality
                  Assurance, and others) cannot be generated or approved until you confirm this
                  choice.
                </p>
              </>
            )}
            {confirmedWithoutCollection && (
              <p className="mt-2 text-[11px] font-medium text-amber-800">
                No data-collection method is confirmed. Chapters about data collection, data management and ethics
                cannot be approved until you choose one below and update the confirmed methodology.
              </p>
            )}
            {(methodologyTypeChanged || methodologyDetailsChanged) && !selectedCollection && (
              <p className="mt-2 text-[11px] text-amber-700">
                Choose a data-collection method (Data collection, above) to continue.
              </p>
            )}
            {(methodologyTypeChanged || methodologyDetailsChanged) && (
              <button
                onClick={() => void confirmMethodology()}
                disabled={confirming || !selectedCollection}
                title={!selectedCollection ? 'Choose a data-collection method first' : undefined}
                className="mt-3 rounded-lg bg-emerald-700 px-3 py-2 text-[12px] font-semibold text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-60"
              >
                {confirming ? 'Confirming…' : methodologyTypeChanged ? 'Confirm Methodology' : 'Update confirmed methodology'}
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-1.5 mt-6">
          <div className="w-2 h-2 rounded-full bg-emerald-400" />
          <p className="text-[12px] text-slate-400">Progress automatically saved</p>
        </div>
      </div>
      {confirmDialog}
    </StepCard>
  )
}

function MethodologyDetailSelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return <label className="text-[12px] font-medium text-slate-700">{label}
    <select value={value} onChange={event => onChange(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500">
      <option value="">Not specified</option>
      {options.map(option => <option key={option} value={option}>{option}</option>)}
    </select>
  </label>
}

// ── Generic Section Step ──────────────────────────────────────────────────────

function SectionStep({ project, stepId }: {
  project: ResearchProject
  stepId:  string
}) {
  const { setContent } = useResearchStore()
  const [generating, setGenerating] = useState(false)
  const profileTitle = useResearchStore(s => s.sections[project.id]?.find(x => x.code === stepId)?.profileTitle)
  const standard = SECTION_PROMPTS[stepId]
  const meta    = standard && profileTitle ? { ...standard, heading: profileTitle } : standard
  const content = project.sectionContent[stepId] ?? ''

  // Wizard generation is a single blocking request (no Hangfire job / poll behind it), so unlike
  // DocumentSurface's isStalled it can't watch a server-side status flip — it just times a local
  // clock against the same 3-minute threshold so the student isn't left staring at a spinner with
  // zero feedback on what's normally a much longer-than-usual wait.
  const [isStalled, setIsStalled] = useState(false)
  const generatingSinceRef = useRef<number | null>(null)

  useEffect(() => {
    if (!generating) {
      generatingSinceRef.current = null
      setIsStalled(false)
      return
    }
    generatingSinceRef.current = Date.now()
    setIsStalled(false)

    const STALL_MS = 3 * 60_000
    const interval = setInterval(() => {
      setIsStalled(!!generatingSinceRef.current && Date.now() - generatingSinceRef.current > STALL_MS)
    }, 5000)
    return () => clearInterval(interval)
  }, [generating])

  const handleGenerate = async () => {
    setGenerating(true)
    try {
      const content = await researchApi.generateWizardContent(project.id, stepId)
      setContent(project.id, stepId, content)
      toast.success(`${meta?.heading ?? stepId} generated`)
    } catch (err) {
      const status = (err as { response?: { status?: number } } | null)?.response?.status
      toast.error(
        status === 504
          ? 'Generation timed out — please try again.'
          : 'Generation failed — check the server is running.',
      )
    } finally {
      setGenerating(false)
    }
  }

  return (
    <StepCard>
      <div className="p-8">
        <div className="bg-sky-50/70 border border-sky-100 rounded-xl p-4 mb-6 flex gap-3">
          <div className="w-8 h-8 rounded-lg bg-sky-100 flex items-center justify-center shrink-0">
            <BookOpen size={15} className="text-sky-600" />
          </div>
          <div>
            <p className="text-[14px] font-semibold text-slate-800">{meta?.heading ?? stepId}</p>
            <p className="text-[12px] text-slate-500 mt-0.5 leading-relaxed">{meta?.prompt ?? 'Write the content for this section.'}</p>
          </div>
        </div>

        <div className="flex items-center justify-between mb-2">
          <label className="text-[13px] font-semibold text-slate-700">{meta?.heading ?? stepId}</label>
          <button
            onClick={handleGenerate}
            disabled={generating}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-[12px] font-medium transition-colors disabled:opacity-60"
          >
            {generating ? <Loader2 size={12} className="animate-spin" /> : null}
            {generating ? 'Generating…' : 'Generate with AI'}
          </button>
        </div>

        {generating && isStalled && (
          <p className="text-[12px] text-amber-600 mb-2">
            This is taking longer than usual. It should recover automatically within a
            few minutes — no need to leave this page.
          </p>
        )}

        <textarea
          rows={12}
          value={content}
          onChange={e => setContent(project.id, stepId, e.target.value)}
          placeholder={`Write your ${meta?.heading ?? stepId} here, or click "Generate with AI" to auto-draft…`}
          className="w-full bg-white border border-slate-200 rounded-xl p-4 text-[13px] text-slate-700 outline-none focus:border-slate-400 resize-none transition-all placeholder-slate-400 leading-relaxed"
        />
        <p className="text-[11px] text-slate-400 mt-1.5 text-right">
          {content.trim().split(/\s+/).filter(Boolean).length} words
        </p>
      </div>
    </StepCard>
  )
}

// ── Literature Gathering Step ─────────────────────────────────────────────────

type LitMode = 'documents' | 'web' | 'hybrid'

function LiteratureStep({
  project,
  onStartWriting,
  onLiterature,
}: {
  project: ResearchProject
  onStartWriting?: () => void
  onLiterature?: (literature: FetchedLiterature[]) => void
}) {
  const { setContent, updateProject, syncProject } = useResearchStore()
  const { documents, folders } = useLibraryStore()

  // AI Thesis's creation modal used to stash the source type under this
  // sectionContent key before project.gatherMode existed — still honoured
  // once here as a one-time migration fallback for projects created before
  // gatherMode was added (which all got backfilled to the "documents" default).
  // Web is the default. A stored "documents" mode with no documents picked is
  // indistinguishable from the old backend default, so it also opens on Web.
  const storedMode = (project.sectionContent['sourceTypePreference'] as LitMode) || project.gatherMode
  const hasPickedDocs = (project.selectedLibraryDocumentIds?.length ?? 0) > 0
  const initialMode: LitMode =
    storedMode === 'hybrid' || storedMode === 'web' ? storedMode
    : storedMode === 'documents' && hasPickedDocs ? 'documents'
    : 'web'
  const [mode,           setMode]          = useState<LitMode>(initialMode)
  // The page shows Web for an old "documents" default with nothing picked; keep the value that is sent the same as the one shown.
  const showsWebForOldDefault = mode === 'web' && project.gatherMode === 'documents'
  useEffect(() => {
    if (showsWebForOldDefault) updateProject(project.id, { gatherMode: 'web' })
  }, [showsWebForOldDefault, project.id, updateProject])
  const [selectedFolder, setSelectedFolder] = useState<string>('all')
  // Hydrated from the real persisted field — previously this always started
  // empty on mount even when documents had already been picked, so reloading
  // made every checkbox appear unchecked despite the selection still existing
  // in the free-text literature list below.
  const [selectedDocIds, setSelectedDocIds] = useState<Set<string>>(new Set(project.selectedLibraryDocumentIds ?? []))
  const [folderOpen,     setFolderOpen]    = useState(false)
  const [importing,      setImporting]     = useState(false)
  const sections = dedupeSections(useResearchStore(s => s.sections[project.id] ?? EMPTY_SECTIONS))
  const [fetched, setFetched] = useState<FetchedLiterature[]>([])
  const refetchFetched = useCallback(() => {
    researchApi.getLiterature(project.id).then(l => { setFetched(l); onLiterature?.(l) }).catch(() => setFetched([]))
  }, [project.id, onLiterature])
  useEffect(() => { refetchFetched() }, [refetchFetched])

  const handleModeChange = (m: LitMode) => {
    setMode(m)
    updateProject(project.id, { gatherMode: m })
    syncProject(project.id).catch(() => toast.error('Could not save your gathering mode.'))
  }

  const webVal = project.sectionContent['literature'] ?? ''

  // Committed pasted entries live one per line in the project's literature text, next to "[Library] …" lines.
  const commitWebLines = (next: string[]) => {
    const libraryLines = webVal.split(/\r?\n/).filter(l => l.trim().startsWith('[Library] '))
    setContent(project.id, 'literature', [...libraryLines, ...next].join('\n'))
    syncProject(project.id).catch(() => toast.error('Could not save your references.'))
  }
  const handleAddReferences = (lines: string[]) => {
    const existing = webLines(webVal)
    const fresh = lines.filter(l => !existing.includes(l))
    commitWebLines([...existing, ...fresh])
    const skipped = lines.length - fresh.length
    toast.success(`${fresh.length} reference${fresh.length === 1 ? '' : 's'} added${skipped > 0 ? ` (${skipped} already added)` : ''}`)
  }
  const handleRemoveWeb = (entry: string) => commitWebLines(webLines(webVal).filter(l => l !== entry))

  const handleImportCsv = async (csvText: string) => {
    setImporting(true)
    try {
      const result = await researchApi.importLiteratureCsv(project.id, csvText)
      refetchFetched()
      toast.success(
        result.imported > 0
          ? `${result.imported} reference${result.imported === 1 ? '' : 's'} imported${result.skipped > 0 ? ` (${result.skipped} already added)` : ''}`
          : 'No new references found to import.',
      )
    } catch (err) {
      const message = err instanceof Error ? err.message
        : (err as { message?: string } | undefined)?.message
      toast.error(message ?? 'Could not import this list — check it has a Title column.')
    } finally {
      setImporting(false)
    }
  }

  // Docs filtered by selected folder
  const filteredDocs = selectedFolder === 'all'
    ? documents
    : documents.filter(d => d.folderId === selectedFolder)

  const selectedFolder_ = folders.find(f => f.id === selectedFolder)

  const toggleDoc = (docId: string, docTitle: string) => {
    const next = new Set(selectedDocIds)
    let literatureText: string
    if (next.has(docId)) {
      next.delete(docId)
      literatureText = webVal.split('\n').filter(l => l.trim() !== `[Library] ${docTitle}`).join('\n')
    } else {
      next.add(docId)
      const entry = `[Library] ${docTitle}`
      const existing = webVal.trim()
      literatureText = existing ? `${existing}\n${entry}` : entry
    }
    setSelectedDocIds(next)
    setContent(project.id, 'literature', literatureText)
    // Persists the actual id selection (previously only this derived free-text
    // list survived a reload, not the checkbox state itself — see selectedDocIds above).
    updateProject(project.id, { selectedLibraryDocumentIds: Array.from(next) })
    syncProject(project.id).catch(() => toast.error('Could not save your document selection.'))
  }

  const counts = countLiterature(selectedDocIds.size, webVal, fetched)
  const tabs = tabCounts(counts)
  const MODES: SegmentedOption<LitMode>[] = [
    { value: 'documents', label: 'My Documents', icon: FolderOpen, count: tabs.documents },
    { value: 'web',       label: 'Web',          icon: Globe,      count: tabs.web       },
    { value: 'hybrid',    label: 'Both',         icon: Layers,     count: tabs.both      },
  ]
  const MODE_HELP: Record<LitMode, string> = {
    documents: 'My Documents: pick files you uploaded to your library.',
    web:       'Web: the app finds papers on your topic. You can also paste DOIs, URLs or references, or add papers you saved earlier.',
    hybrid:    'Both: use your documents together with papers found on the web and references you paste.',
  }
  const documentTitles = documents.filter(d => selectedDocIds.has(d.id)).map(d => d.title)
  const savedTitles = chosenPapers(webVal, fetched).map(l => l.title)

  const DocsBrowser = () => (
    <div>
      {/* Folder selector */}
      <div className="flex items-center gap-3 mb-4">
        <div className="relative">
          <button
            onClick={() => setFolderOpen(v => !v)}
            className="flex items-center gap-2 border border-slate-200 rounded-lg px-3 py-2 text-[12px] text-slate-700 bg-white hover:border-slate-300 transition-colors"
          >
            <FolderOpen size={13} className="text-slate-400" />
            {selectedFolder === 'all' ? 'All folders' : (selectedFolder_?.name ?? 'Folder')}
            <ChevronDown size={12} className={cn('text-slate-400 transition-transform', folderOpen && 'rotate-180')} />
          </button>
          {folderOpen && (
            <div className="absolute z-20 top-full mt-1 left-0 min-w-[160px] bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
              <button
                onClick={() => { setSelectedFolder('all'); setFolderOpen(false) }}
                className={cn('w-full text-left px-3 py-2 text-[12px] hover:bg-slate-50 transition-colors', selectedFolder === 'all' && 'font-semibold text-orange-500')}
              >
                All folders
              </button>
              {folders.map(f => (
                <button
                  key={f.id}
                  onClick={() => { setSelectedFolder(f.id); setFolderOpen(false) }}
                  className={cn('w-full text-left px-3 py-2 text-[12px] hover:bg-slate-50 transition-colors', selectedFolder === f.id && 'font-semibold text-orange-500')}
                >
                  {f.name}
                </button>
              ))}
            </div>
          )}
        </div>
        {selectedDocIds.size > 0 && (
          <span className="text-[11px] font-semibold bg-orange-100 text-orange-600 px-2 py-0.5 rounded-full">
            {selectedDocIds.size} selected
          </span>
        )}
      </div>

      {/* Document list */}
      {filteredDocs.length === 0 ? (
        <div className="text-center py-12 border-2 border-dashed border-slate-200 rounded-xl">
          <FolderOpen size={28} className="text-slate-300 mx-auto mb-2" />
          <p className="text-[13px] font-medium text-slate-500 mb-1">No documents yet</p>
          <p className="text-[12px] text-slate-400">Upload PDFs or documents in Documents, then come back to select them.</p>
        </div>
      ) : (
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {filteredDocs.map(doc => {
            const checked = selectedDocIds.has(doc.id)
            const folder  = folders.find(f => f.id === doc.folderId)
            return (
              <button
                key={doc.id}
                onClick={() => toggleDoc(doc.id, doc.title)}
                className={cn(
                  'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border text-left transition-all',
                  checked
                    ? 'border-orange-400 bg-orange-50'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50',
                )}
              >
                <div className={cn(
                  'w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors',
                  checked ? 'bg-orange-500 border-orange-500' : 'border-slate-300',
                )}>
                  {checked && <Check size={10} className="text-white" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] font-medium text-slate-800 truncate">{doc.title}</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {doc.isPdf || doc.type === 'pdf' ? 'PDF' : doc.type?.toUpperCase()}
                    {folder ? ` · ${folder.name}` : ''}
                  </p>
                </div>
                {checked && <CheckCircle2 size={14} className="text-orange-500 shrink-0" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )

  // An element, not an inline component: the input keeps a draft, which a component defined in
  // render would lose on every re-render.
  const webInput = (
    <PastedReferencesInput onAdd={handleAddReferences} onImportCsv={handleImportCsv} importing={importing} />
  )

  return (
    <StepCard className="max-w-3xl">
      <div className="p-6">
        {hasApprovedSections(sections) && (
          <div className="mb-4">
            <Notice>
              Your proposal is complete. New sources can change citations in approved chapters.
              Nothing is rewritten automatically.
            </Notice>
          </div>
        )}

        <div className="mb-4">
          <CurrentLiterature
            counts={counts}
            documentTitles={documentTitles}
            webEntries={webLines(webVal)}
            savedTitles={savedTitles}
            onRemoveWeb={handleRemoveWeb}
            searchesWeb={mode !== 'documents'}
          />
        </div>

        {/* Source mode */}
        <SegmentedControl<LitMode>
          ariaLabel="Where your sources come from"
          value={mode}
          onChange={handleModeChange}
          options={MODES}
        />
        <p className="mt-2 mb-5 text-[12px]" style={{ color: 'var(--text-muted)' }}>{MODE_HELP[mode]}</p>

        {/* Panel content */}
        {mode === 'documents' && DocsBrowser()}
        {mode === 'web'       && webInput}
        {mode === 'hybrid'    && (
          <div className="space-y-6">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider mb-3" style={{ color: 'var(--text-muted)' }}>From Documents</p>
              {DocsBrowser()}
            </div>
            <div className="border-t border-slate-100 pt-6">
              <p className="text-[11px] font-bold uppercase tracking-wider mb-3" style={{ color: 'var(--text-muted)' }}>From Web / DOI</p>
              {webInput}
            </div>
          </div>
        )}

        {/* Saved Sources: papers the student already saved, reused here without searching again */}
        <div className="mt-5">
          <AddSavedSourcesToProject projectId={project.id} onImported={refetchFetched} />
        </div>

        {/* Start writing CTA */}
        {onStartWriting && (
          <div className="mt-6 pt-6 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[13px] font-semibold text-slate-800">Ready to start writing?</p>
                <p className="text-[12px] text-slate-400 mt-0.5">Switch to the Chapter Writer to generate each section with AI.</p>
              </div>
              <button
                onClick={onStartWriting}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-[13px] font-semibold shadow-md shadow-orange-100 transition-all"
              >
                <PenLine size={14} /> Start Writing Chapters
              </button>
            </div>
          </div>
        )}
      </div>
    </StepCard>
  )
}

// ── References Step ───────────────────────────────────────────────────────────

function ReferencesStep({ project }: { project: ResearchProject }) {
  // dedupeSections — see its doc comment; a duplicate row for a code would otherwise let
  // Object.fromEntries/find silently resolve to whichever duplicate happens to win.
  const sections        = dedupeSections(useResearchStore(s => s.sections[project.id] ?? EMPTY_SECTIONS))
  const [compiled, setCompiled]   = useState<string>('')
  const [compiling, setCompiling] = useState(false)
  const [copied, setCopied]       = useState(false)

  // Parse numbered entries out of the compiled master bibliography string
  const entries = compiled
    .split('\n')
    .filter(l => /^\d+\.\s/.test(l.trim()))
    .map(l => l.trim())

  const draftedCount = sections.filter(s => s.status !== 'NotStarted' && s.status !== 'Generating').length

  const handleCompile = async () => {
    setCompiling(true)
    try {
      const result = await researchApi.compileBibliography(project.id)
      setCompiled(result)
    } catch {
      toast.error('Failed to compile bibliography. Please try again.')
    } finally {
      setCompiling(false)
    }
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(entries.join('\n\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <StepCard>
      <div className="p-8">
        {/* Header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <h2 className="text-[16px] font-bold text-slate-800">Master Bibliography</h2>
            <p className="text-[12px] text-slate-400 mt-0.5">
              {entries.length > 0
                ? `${entries.length} unique source${entries.length !== 1 ? 's' : ''} · compiled from ${draftedCount} section${draftedCount !== 1 ? 's' : ''}`
                : `${draftedCount} section${draftedCount !== 1 ? 's' : ''} available to scan`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {entries.length > 0 && (
              <button
                onClick={handleCopy}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-[12px] text-slate-600 hover:bg-slate-50 transition-colors"
              >
                {copied ? <CheckCircle2 size={13} className="text-emerald-500" /> : <Copy size={13} />}
                {copied ? 'Copied' : 'Copy all'}
              </button>
            )}
            <span className="text-[11px] bg-[#ede9fe] text-[#7c3aed] px-2.5 py-1 rounded-full font-medium">
              {CITATION_LABELS[project.citationStyle]}
            </span>
          </div>
        </div>

        {/* Compile CTA */}
        {!compiled && (
          <div className="mb-6 p-5 rounded-xl border border-[#ede9fe] bg-[#faf5ff]">
            <div className="flex items-start gap-3">
              <BookMarked size={18} className="text-[#7c3aed] shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-slate-800 mb-1">Compile Master Bibliography</p>
                <p className="text-[12px] text-slate-500 leading-relaxed">
                  Scans all {draftedCount} generated section{draftedCount !== 1 ? 's' : ''}, extracts every citation,
                  removes duplicates, and returns a single alphabetically-sorted reference list in {CITATION_LABELS[project.citationStyle]} style.
                </p>
              </div>
            </div>
            <button
              onClick={handleCompile}
              disabled={compiling || draftedCount === 0}
              className="mt-4 w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-50 disabled:cursor-not-allowed text-white text-[13px] font-semibold transition-colors"
            >
              {compiling
                ? <><Loader2 size={14} className="animate-spin" /> Compiling bibliography…</>
                : <>Compile Master Bibliography</>}
            </button>
            {draftedCount === 0 && (
              <p className="text-[11px] text-slate-400 text-center mt-2">
                Generate at least one section first to compile references.
              </p>
            )}
          </div>
        )}

        {/* Results */}
        {entries.length > 0 && (
          <ol className="space-y-4">
            {entries.map((entry, i) => {
              const text    = entry.replace(/^\d+\.\s*/, '')
              const doiMatch = text.match(/https?:\/\/doi\.org\/\S+/)
              const doiUrl  = doiMatch?.[0]
              const display = doiUrl ? text.replace(doiUrl, '').trimEnd() : text
              return (
                <li key={i} className="flex gap-3">
                  <span className="shrink-0 w-6 h-6 rounded-full bg-[#ede9fe] text-[#7c3aed] text-[11px] font-bold flex items-center justify-center mt-0.5">
                    {i + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] text-slate-700 leading-relaxed">{display}</p>
                    {doiUrl && (
                      <a
                        href={doiUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-[#7c3aed] hover:underline mt-0.5 inline-block break-all"
                      >
                        {doiUrl}
                      </a>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        )}

        {/* Re-compile button after first compile */}
        {compiled && (
          <button
            onClick={handleCompile}
            disabled={compiling}
            className="mt-6 flex items-center gap-1.5 text-[12px] text-slate-500 hover:text-[#7c3aed] transition-colors disabled:opacity-50"
          >
            <RefreshCw size={12} className={compiling ? 'animate-spin' : ''} />
            {compiling ? 'Re-compiling…' : 'Re-compile'}
          </button>
        )}
      </div>
    </StepCard>
  )
}

/** The project's literature as text: pasted references and documents, then the papers the student chose. */
function useLiteratureText(project: ResearchProject): string {
  const [fetched, setFetched] = useState<FetchedLiterature[]>([])
  useEffect(() => {
    let live = true
    researchApi.getLiterature(project.id).then(l => { if (live) setFetched(l) }, () => {})
    return () => { live = false }
  }, [project.id])
  const typed = project.sectionContent['literature'] ?? ''
  return [typed, ...chosenPapers(typed, fetched).map(l => `- ${l.title}${l.year ? ` (${l.year})` : ''}`)].filter(l => l.trim()).join('\n')
}

// ── Full Document Step ────────────────────────────────────────────────────────

function FullDocumentStep({ project }: { project: ResearchProject }) {
  // dedupeSections — see its doc comment; the compiled document must never silently
  // pick up an empty/stale duplicate row instead of the real generated content.
  const dbSections  = dedupeSections(useResearchStore(s => s.sections[project.id] ?? EMPTY_SECTIONS))
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [copied, setCopied]     = useState(false)

  // Build a lookup: sectionCode → content from the AI-generated sections store
  const dbContentMap = Object.fromEntries(dbSections.map(s => [s.code, s.content]))
  const literatureText = useLiteratureText(project)

  const getContent = (step: typeof STEPS[0]): string => {
    if (step.sectionKey) return dbContentMap[step.sectionKey] ?? ''
    // Wizard/setup steps: each stores its data differently
    switch (step.id) {
      case 'research-topic': {
        const topic = project.selectedTopic?.title ?? project.fieldInterest ?? ''
        const desc  = project.selectedTopic?.description ?? ''
        return [topic, desc].filter(Boolean).join('\n')
      }
      case 'research-title':
        return project.title ?? ''
      case 'location': {
        // Where setup stores them; older projects kept both with the section text.
        const area = project.studyLocation?.trim() || project.sectionContent['location'] || ''
        const pop  = project.studyPopulation?.trim() || project.sectionContent['location-population'] || ''
        return [area && `Study area: ${area}`, pop && `Target population: ${pop}`].filter(Boolean).join('\n\n')
      }
      case 'methodology-type':
        return [project.methodologyType, project.methodologySubType].filter(Boolean).join(' — ')
      case 'literature':
        return literatureText
      default:
        return project.sectionContent[step.id] ?? ''
    }
  }

  const labelOf = (step: typeof STEPS[0]) => getStepLabel(step, undefined, dbSections.find(s => s.code === step.id))
  // A location the student switched off is not a section waiting to be completed. Text already in it still shows.
  const docSteps    = STEPS.filter(s => s.group !== 'output' && !dbSections.find(x => x.code === s.id)?.isHidden
    && !(s.id === 'location' && project.sectionContent['location-enabled'] === 'false' && !getContent(s).trim()))
  const filledCount = docSteps.filter(s => getContent(s).trim()).length

  const toggleExpand = (id: string) =>
    setExpanded(prev => ({ ...prev, [id]: !prev[id] }))

  const handleCopyAll = async () => {
    const lines: string[] = [project.title || 'Research Proposal', '']
    for (const step of docSteps) {
      const content = getContent(step).trim()
      if (content) {
        lines.push(`## ${labelOf(step)}`, '', content, '')
      }
    }
    await navigator.clipboard.writeText(lines.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <StepCard>
      <div className="p-8">
        {/* Header */}
        <div className="flex items-start justify-between mb-6">
          <div className="flex-1 min-w-0 pr-4">
            <h2 className="text-[17px] font-bold text-slate-900 leading-snug">{project.title}</h2>
            <p className="text-[12px] text-slate-400 mt-1">
              {filledCount} of {docSteps.length} sections completed
            </p>
          </div>
          <button
            onClick={handleCopyAll}
            disabled={filledCount === 0}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-[12px] text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {copied ? <CheckCircle2 size={13} className="text-emerald-500" /> : <Copy size={13} />}
            {copied ? 'Copied' : 'Copy document'}
          </button>
        </div>

        {/* Section list */}
        <div className="space-y-1" data-full-document>
          {docSteps.map(step => {
            const content  = getContent(step).trim()
            const isOpen   = expanded[step.id] ?? false
            const PREVIEW  = 4
            const lines    = content.split('\n').filter(Boolean)
            // Blank lines are kept: they separate paragraphs, and a table cut from its text would not be one.
            const all      = content.split('\n')
            let end = 0
            for (let left = PREVIEW; end < all.length && left > 0; end++) if (all[end].trim()) left--
            while (end < all.length && all[end].trim().startsWith('|') && all[end - 1].trim().startsWith('|')) end++
            const preview  = all.slice(0, end).join('\n')
            const shown    = all.slice(0, end).filter(l => l.trim()).length
            const hasMore  = lines.length > shown

            return (
              <div key={step.id} className="rounded-xl border border-slate-100 overflow-hidden">
                {/* Section header row */}
                <button
                  onClick={() => content && toggleExpand(step.id)}
                  className={cn(
                    'w-full flex items-center gap-3 px-4 py-3 text-left transition-colors',
                    content ? 'hover:bg-slate-50 cursor-pointer' : 'cursor-default',
                  )}
                >
                  {content
                    ? <CheckCircle2 size={15} className="shrink-0 text-emerald-500" />
                    : <Circle size={15} className="shrink-0 text-slate-300" />}
                  <span className={cn(
                    'flex-1 text-[13px] font-semibold',
                    content ? 'text-slate-800' : 'text-slate-400',
                  )}>
                    {labelOf(step)}
                  </span>
                  {content && (
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {isOpen ? 'Collapse' : `${lines.length} line${lines.length !== 1 ? 's' : ''}`}
                    </span>
                  )}
                </button>

                {/* Content area */}
                {content && (
                  <div className="px-4 pb-4">
                    <div className="prose prose-sm max-w-none text-[12.5px] text-slate-600 leading-relaxed overflow-x-auto">
                      <ProposalMarkdown content={isOpen ? content : preview} />
                    </div>
                    {hasMore && (
                      <button
                        onClick={() => toggleExpand(step.id)}
                        className="mt-2 text-[11px] text-[#7c3aed] hover:underline"
                      >
                        {isOpen ? 'Show less' : `Show ${lines.length - shown} more lines…`}
                      </button>
                    )}
                  </div>
                )}

                {!content && (
                  <p className="px-4 pb-3 text-[12px] text-slate-400 italic">Section not yet completed.</p>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </StepCard>
  )
}

// ── Download Step ─────────────────────────────────────────────────────────────

function DownloadStep({ project }: { project: ResearchProject }) {
  const { exportDocx, exportThesisDocx, syncProject } = useResearchStore()
  // A thesis downloads through the thesis export (its own server gates and chapter order); the proposal
  // export would silently produce a proposal-shaped document for a thesis (Stage A finding).
  const isThesisProject = project.documentType === 'Thesis' || project.documentType === 'Dissertation'
  // PR 10: optional "Citation audit" appendix (proposals only).
  const [includeCitationAudit, setIncludeCitationAudit] = useState(false)
  // PR 11: bumped after a repair so the quality report is fetched again.
  const [qualityTick, setQualityTick] = useState(0)
  const downloadDocument = (acknowledgeCitationIssues: boolean) =>
    isThesisProject ? exportThesisDocx(project.id) : exportDocx(project.id, acknowledgeCitationIssues, false, includeCitationAudit)
  const [, setSearchParams] = useSearchParams()
  // dedupeSections — see its doc comment; the downloaded .docx must never silently
  // pick up an empty/stale duplicate row instead of the real generated content.
  const dbSections  = dedupeSections(useResearchStore(s => s.sections[project.id] ?? EMPTY_SECTIONS))
  const [downloading, setDownloading] = useState<'docx' | 'txt' | null>(null)
  const [blockedSections, setBlockedSections] = useState<Array<{ code: string; label: string; stepIdx: number; reason: string }> | null>(null)
  // "Fix issues and download" owns the issue list. The older per-section scan below only shows if that list could not be loaded.
  const [issuePanelFailed, setIssuePanelFailed] = useState(false)
  const [issuePanelBusy, setIssuePanelBusy] = useState(false)
  // The issue list (and its fallback scan) is controlled by the server's appsettings switch
  // Research:ProposalIssues:ShowInDownload. Hidden until the switch is read; hidden if it can't be read.
  const [showIssues, setShowIssues] = useState(false)
  useEffect(() => {
    let cancelled = false
    researchApi.getClientSettings()
      .then(s => { if (!cancelled) setShowIssues(s.showProposalIssues) })
      .catch(() => { if (!cancelled) setShowIssues(false) })
    return () => { cancelled = true }
  }, [])
  const stepIndexFor = (key: string) => STEPS.findIndex(s => s.id === key)

  const showAcknowledgedExportError = (err: unknown, toastId: string) => {
    const apiError = err as ApiError | undefined
    const message = (() => {
      switch (apiError?.code) {
        case 'FACT_CONFLICT':
          return 'Citation issues were acknowledged, but export is still blocked by an unresolved fact conflict. Resolve or dismiss the conflict in the affected section, then try again.'
        case 'ELIGIBILITY_CONTRADICTION':
          return 'Citation issues were acknowledged, but Study Population and Exclusion Criteria still conflict. Resolve or acknowledge that eligibility issue before exporting.'
        case 'UNRESOLVED_MARKERS':
          return apiError?.message || 'Export is blocked by open points in the text ("not yet confirmed", "Decision needed"). Settle or dismiss each one in Fix issues, or use Export as draft.'
        case 'EXPORT_PLACEHOLDER_LEAK':
          return 'Export is blocked because editor placeholder text remains in the proposal. Remove the placeholder and try again.'
        case 'PROSE_BODY_MISSING':
          return 'Export is blocked because a required section has no prose body.'
        case 'UNRESOLVED_CITATION_GAP':
        case 'CITATION_INTEGRITY_BLOCKED':
          return 'The server did not accept the citation acknowledgement. Refresh the page and try once more; if it persists, review the newly reported citation issues.'
        default:
          return apiError?.message || 'Export failed after acknowledging citation issues.'
      }
    })()
    toast.error(message, { id: toastId, duration: 9000 })
  }

  const handleDownloadAnyway = async (_blocked: Array<{ code: string }>) => {
    setDownloading('docx')
    const toastId = toast.loading('Acknowledging issues and building .docx…')
    try {
      await syncProject(project.id)
      await downloadDocument(true)
      toast.success('Download started!', { id: toastId })
      setBlockedSections(null)
    } catch (err) {
      showAcknowledgedExportError(err, toastId)
    } finally {
      setDownloading(null)
    }
  }

  const dbContentMap = Object.fromEntries(dbSections.map(s => [s.code, s.content]))
  const literatureText = useLiteratureText(project)
  const getContent = (step: typeof STEPS[0]): string => {
    if (step.sectionKey) return dbContentMap[step.sectionKey] ?? ''
    switch (step.id) {
      case 'research-topic': {
        const topic = project.selectedTopic?.title ?? project.fieldInterest ?? ''
        const desc  = project.selectedTopic?.description ?? ''
        return [topic, desc].filter(Boolean).join('\n')
      }
      case 'research-title': return project.title ?? ''
      case 'location': {
        // Where setup stores them; older projects kept both with the section text.
        const area = project.studyLocation?.trim() || project.sectionContent['location'] || ''
        const pop  = project.studyPopulation?.trim() || project.sectionContent['location-population'] || ''
        return [area && `Study area: ${area}`, pop && `Target population: ${pop}`].filter(Boolean).join('\n\n')
      }
      case 'methodology-type':
        return [project.methodologyType, project.methodologySubType].filter(Boolean).join(' — ')
      case 'literature': return literatureText
      default:           return project.sectionContent[step.id] ?? ''
    }
  }

  const labelOf = (step: typeof STEPS[0]) => getStepLabel(step, undefined, dbSections.find(s => s.code === step.id))
  const docSteps    = STEPS.filter(s => s.group !== 'output' && !dbSections.find(x => x.code === s.id)?.isHidden)
  const filledCount = docSteps.filter(s => getContent(s).trim()).length

  // "Drafted", not "ready": the checks below may still list issues in them.
  const draftedCount = dbSections.filter(s => s.content?.trim()).length

  const scanBlockedSections = async () => {
    const chapterSteps = STEPS.filter(s => s.type === 'chapter')
    const issues: Array<{ code: string; label: string; stepIdx: number; reason: string }> = []

    // 1. In-memory check for [CITATION NEEDED]
    for (const step of chapterSteps) {
      const sec = dbSections.find(s => s.code === step.id)
      if (sec?.content?.includes('[CITATION NEEDED]')) {
        const stepIdx = STEPS.findIndex(s => s.id === step.id)
        issues.push({
          code: step.id,
          label: labelOf(step),
          stepIdx,
          reason: 'Contains an unresolved "[CITATION NEEDED]" gap',
        })
      }
    }

    // 2. Fetch citation flags from backend for all chapter sections in parallel
    // One request for every chapter's flags (falls back to per-chapter requests if it is unavailable).
    const flagsBySection = await citationFlagsBySection(project.id, chapterSteps.map(s => s.id), researchApi)
    const flagResults = await Promise.all(
      chapterSteps.map(async (step) => {
        const flags = flagsBySection.get(step.id) ?? []
        const openFlags = flags.filter(f =>
          f.status === 'Open' &&
          f.mismatchTypes.some(m => m === 'ClaimContentMismatch' || m === 'ImplausibleYear' || m === 'UnresolvedCitation'
            || m === 'GeographicMismatch' || m === 'GeneralizationBeyondSample' || m === 'PopulationScopeViolation')
        )
        if (openFlags.length > 0) {
          const stepIdx = STEPS.findIndex(s => s.id === step.id)
          return {
            code: step.id,
            label: labelOf(step),
            stepIdx,
            reason: `${openFlags.length} flagged citation issue${openFlags.length > 1 ? 's' : ''} (unsupported claim or year)`,
          }
        }
        return null
      })
    )

    for (const item of flagResults) {
      if (item && !issues.some(i => i.code === item.code)) {
        issues.push(item)
      }
    }

    setBlockedSections(issues)
    return issues
  }

  // Automatically scan on mount so any blocked sections are identified immediately
  useEffect(() => {
    scanBlockedSections()
  }, [project.id])

  const handleDocx = async () => {
    setDownloading('docx')
    const toastId = toast.loading('Saving and building .docx…')
    try {
      await syncProject(project.id)
      // With the issue list off for this user, the download acknowledges citation issues instead of stopping on them.
      await downloadDocument(!showIssues)
      toast.success('Download started.', { id: toastId })
    } catch (err) {
      toast.dismiss(toastId)
      const errorCode = (err as ApiError | undefined)?.code
      if (errorCode === 'UNRESOLVED_CITATION_GAP' || errorCode === 'CITATION_INTEGRITY_BLOCKED') {
        const found = await scanBlockedSections()
        const title = errorCode === 'UNRESOLVED_CITATION_GAP'
          ? 'Export Blocked: Unresolved Citation Gap'
          : 'Export Blocked: Flagged Citation'

        toast((t) => (
          <div className="flex flex-col gap-2 text-[13px] max-w-md">
            <span className="font-semibold text-red-700">{title}</span>
            <span>
              {found.length > 0
                ? `Issue found in ${found.map(f => f.label).join(', ')}.`
                : 'One or more sections have flagged citations or unresolved gaps.'}
            </span>
            <div className="flex flex-wrap gap-2 mt-1 items-center">
              {found.length > 0 && (
                <button
                  onClick={() => {
                    toast.dismiss(t.id)
                    handleDownloadAnyway(found)
                  }}
                  className="px-2.5 py-1 rounded bg-amber-600 text-white font-medium text-[11px] hover:bg-amber-700 transition-colors"
                >
                  Download Anyway
                </button>
              )}
              {found.length > 0 ? (
                found.map(f => (
                  <button
                    key={f.code}
                    onClick={() => {
                      toast.dismiss(t.id)
                      setSearchParams({ step: String(f.stepIdx) })
                    }}
                    className="px-2.5 py-1 rounded bg-slate-100 text-slate-700 font-medium text-[11px] hover:bg-slate-200 transition-colors"
                  >
                    Jump to {f.code}
                  </button>
                ))
              ) : (
                <button
                  onClick={() => {
                    toast.dismiss(t.id)
                    const firstChapterIdx = STEPS.findIndex(s => s.type === 'chapter')
                    if (firstChapterIdx !== -1) setSearchParams({ step: String(firstChapterIdx) })
                  }}
                  className="font-semibold text-[#7c3aed] hover:text-[#6d28d9]"
                >
                  Review Sections
                </button>
              )}
              <button onClick={() => toast.dismiss(t.id)} className="text-slate-500 hover:text-slate-700 text-[11px] ml-auto">
                Dismiss
              </button>
            </div>
          </div>
        ), { duration: 12000 })
      } else if (errorCode === 'METHODOLOGY_VIOLATION') {
        // Export has no override for this: the flagged text has to change. Say which passage and where.
        const violations = ((err as ApiError)?.details as { violations?: MethodologyViolation[] } | undefined)?.violations ?? []
        toast((t) => (
          <div className="flex max-h-[70vh] w-[420px] max-w-full flex-col gap-2 overflow-y-auto text-[13px]">
            <span className="font-semibold text-red-700">Export blocked: text contradicts the confirmed methodology</span>
            {violations.map((v, i) => {
              const stepIdx = STEPS.findIndex(s => s.id === v.sectionCode)
              return (
                <div key={i} className="flex flex-col gap-1 rounded border border-slate-200 p-2">
                  <span className="text-slate-500">Section {v.sectionCode}</span>
                  {v.quote && <span className="italic">“{v.quote}”</span>}
                  {v.suggestedCorrection && <span>{v.suggestedCorrection}</span>}
                  {stepIdx !== -1 && (
                    <button
                      onClick={() => { toast.dismiss(t.id); setSearchParams({ step: String(stepIdx) }) }}
                      className="self-start px-2.5 py-1 rounded bg-slate-100 text-slate-700 font-medium text-[11px] hover:bg-slate-200"
                    >
                      Jump to {v.sectionCode}
                    </button>
                  )}
                </div>
              )
            })}
            <button onClick={() => toast.dismiss(t.id)} className="self-end text-slate-500 hover:text-slate-700 text-[11px]">
              Dismiss
            </button>
          </div>
        ), { duration: 20000 })
      } else {
        const message = (err as ApiError | undefined)?.message
        toast.error(message || 'Export failed — check the server is running.')
      }
    } finally {
      setDownloading(null)
    }
  }

  const handleTxt = () => {
    setDownloading('txt')
    try {
      const lines: string[] = [
        project.title || 'Research Proposal',
        '='.repeat(60),
        '',
      ]
      for (const step of docSteps) {
        const content = getContent(step)
        if (content?.trim()) {
          lines.push(labelOf(step).toUpperCase())
          lines.push('-'.repeat(40))
          lines.push(content.trim())
          lines.push('')
        }
      }
      const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
      const url  = URL.createObjectURL(blob)
      const a    = document.createElement('a')
      a.href     = url
      a.download = `research-proposal-${new Date().toISOString().slice(0, 10)}.txt`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      toast.success('Text file downloaded.')
    } catch {
      toast.error('Could not create text file.')
    } finally {
      setDownloading(null)
    }
  }

  return (
    <StepCard>
      <div className="p-8">
        <div className="flex items-start gap-4 mb-6">
          <div>
            <h2 className="text-[16px] font-bold text-slate-800 mb-1">Download Your Document</h2>
            <p className="text-[13px] text-slate-500">
              Export your completed research proposal.
              {draftedCount > 0 && (
                <span className="ml-2 font-medium text-slate-700">{draftedCount} section{draftedCount !== 1 ? 's' : ''} drafted.</span>
              )}
            </p>
          </div>
        </div>

        {!isThesisProject && (
          <StudyDecisionsPanel projectId={project.id} refreshKey={qualityTick}
            onChanged={() => { void useResearchStore.getState().loadSections(project.id); setQualityTick(t => t + 1) }} />
        )}
        {showIssues && !isThesisProject && <QualityReportCard projectId={project.id} refreshKey={qualityTick} />}

        {showIssues && !issuePanelFailed && (
          <FixIssuesPanel
            projectId={project.id}
            canJump={key => stepIndexFor(key) >= 0}
            onJump={key => setSearchParams({ step: String(stepIndexFor(key)) })}
            prepare={() => syncProject(project.id)}
            download={() => downloadDocument(true)}
            downloadDraft={isThesisProject ? undefined : () => exportDocx(project.id, true, true, includeCitationAudit)}
            title={project.title}
            onRepaired={async () => {
              const store = useResearchStore.getState()
              await Promise.all([store.loadSections(project.id), store.loadProject(project.id)])
              setQualityTick(t => t + 1)
            }}
            onUnavailable={() => setIssuePanelFailed(true)}
            onBusyChange={setIssuePanelBusy}
          />
        )}

        {showIssues && issuePanelFailed && blockedSections && blockedSections.length > 0 && (
          <div className="mb-6 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[13px] flex flex-col gap-3">
            <div className="flex items-center gap-2 font-semibold text-amber-900">
              <AlertTriangle size={18} className="text-amber-600 shrink-0" />
              <span>Citation Warnings Found ({blockedSections.length})</span>
            </div>
            <p className="text-amber-800 leading-relaxed">
              The reference integrity check found citation issues in the following section{blockedSections.length > 1 ? 's' : ''}. You can still download the document, but these issues may need review before submission:
            </p>
            <div className="flex flex-col gap-2 bg-white/80 p-3 rounded-lg border border-amber-200/80">
              {blockedSections.map((sec) => (
                <div key={sec.code} className="flex items-center justify-between gap-3 text-[12.5px]">
                  <div>
                    {/* sec.label already carries the section code prefix (see proposalOutline.ts's
                        STEPS) for every chapter step scanBlockedSections can produce — prepending
                        sec.code again duplicated it, e.g. "3.1 3.1 Problem Statement". */}
                    <span className="font-semibold text-slate-800">{sec.label}</span>
                    <span className="text-amber-700 block text-[11px] font-medium">{sec.reason}</span>
                  </div>
                  <button
                    onClick={() => setSearchParams({ step: String(sec.stepIdx) })}
                    className="px-3 py-1 rounded bg-[#7c3aed] hover:bg-[#6d28d9] text-white font-medium text-[11px] shrink-0 transition-colors shadow-sm"
                  >
                    Jump to {sec.code}
                  </button>
                </div>
              ))}
            </div>
            <p className="text-[11.5px] text-slate-600">
              <span className="font-semibold">Optional review:</span> Click <span className="font-medium text-[#7c3aed]">Jump to section</span> to fix or dismiss the citation warning. These warnings do not prevent download.
            </p>
          </div>
        )}

        {!isThesisProject && (
          <label className="mb-4 flex items-start gap-2 text-[12.5px] text-slate-700">
            <input type="checkbox" className="mt-0.5" checked={includeCitationAudit} onChange={e => setIncludeCitationAudit(e.target.checked)} />
            <span>
              Include a citation audit appendix
              <span className="block text-[11.5px] text-slate-500">Lists each cited source with its metadata check, claim check and quality flags, after the References.</span>
            </span>
          </label>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

          {/* .docx */}
          <button
            onClick={handleDocx}
            disabled={!!downloading || issuePanelBusy}
            className="flex flex-col items-center gap-3 p-6 rounded-xl border-2 border-blue-200 hover:border-blue-400 hover:bg-blue-50 transition-all disabled:opacity-60 disabled:cursor-not-allowed bg-white"
          >
            {downloading === 'docx'
              ? <Loader2 size={32} className="animate-spin text-blue-400" />
              : <span className="text-3xl">📄</span>}
            <span className="text-[12px] text-slate-700 font-semibold text-center">Microsoft Word</span>
            <span className="text-[11px] text-slate-400">.docx</span>
            <span className="flex items-center gap-1 text-[11px] text-blue-500 font-medium">
              <Download size={11} /> {downloading === 'docx' ? 'Building…' : 'Download'}
            </span>
          </button>

          {/* PDF — not yet available */}
          <div
            title="PDF export is not yet available — download .docx and save as PDF in Word"
            className="flex flex-col items-center gap-3 p-6 rounded-xl border-2 border-slate-100 bg-slate-50 opacity-50 cursor-not-allowed select-none"
          >
            <span className="text-3xl">📕</span>
            <span className="text-[12px] text-slate-500 font-semibold text-center">PDF Document</span>
            <span className="text-[11px] text-slate-400">.pdf</span>
            <span className="flex items-center gap-1 text-[11px] text-slate-400">
              Coming soon
            </span>
          </div>

          {/* .txt */}
          <button
            onClick={handleTxt}
            disabled={!!downloading}
            className="flex flex-col items-center gap-3 p-6 rounded-xl border-2 border-slate-200 hover:border-slate-400 hover:bg-slate-50 transition-all disabled:opacity-60 disabled:cursor-not-allowed bg-white"
          >
            {downloading === 'txt'
              ? <Loader2 size={32} className="animate-spin text-slate-400" />
              : <span className="text-3xl">📝</span>}
            <span className="text-[12px] text-slate-700 font-semibold text-center">Plain Text</span>
            <span className="text-[11px] text-slate-400">.txt</span>
            <span className="flex items-center gap-1 text-[11px] text-slate-500 font-medium">
              <Download size={11} /> {downloading === 'txt' ? 'Building…' : 'Download'}
            </span>
          </button>

        </div>

        {filledCount === 0 && (
          <div className="mt-5 p-4 bg-amber-50 border border-amber-200 rounded-xl">
            <p className="text-[12px] text-amber-700 font-medium">
              No sections have been written yet. Go back through the steps and generate or write each section before downloading.
            </p>
          </div>
        )}
      </div>
    </StepCard>
  )
}

// ── Step router ───────────────────────────────────────────────────────────────

function StepContent({ project, isLoaded, stepIdx, onNext, onStartWriting, onLiterature }: {
  project:        ResearchProject
  isLoaded:       boolean
  stepIdx:        number
  onNext:         () => void
  onStartWriting?: () => void
  onLiterature?:  (literature: FetchedLiterature[]) => void
}) {
  const step = STEPS[stepIdx]
  if (!step) return null

  switch (step.id) {
    case 'research-topic': return <ResearchTopicStep project={project} isLoaded={isLoaded} onNext={onNext} />
    case 'research-title': return <ResearchTitleStep project={project} />
    case 'location':       return <LocationStep project={project} />
    case 'methodology-type': return <MethodologyTypeStep project={project} />
    case 'literature':     return <LiteratureStep project={project} onStartWriting={onStartWriting} onLiterature={onLiterature} />
    case 'references':     return <ReferencesStep project={project} />
    case 'full-document':  return <FullDocumentStep project={project} />
    case 'download':       return <DownloadStep project={project} />
    default:               return <SectionStep project={project} stepId={step.id} />
  }
}

// ── Status chip helper ────────────────────────────────────────────────────────

const STATUS_STYLES: Record<SectionStatus, string> = {
  NotStarted: 'bg-slate-100 text-slate-400',
  Generating: 'bg-amber-100 text-amber-600',
  Draft:      'bg-sky-100 text-sky-600',
  Edited:     'bg-violet-100 text-violet-600',
  Approved:   'bg-emerald-100 text-emerald-600',
}

const STATUS_LABELS: Record<SectionStatus, string> = {
  NotStarted: 'Not started',
  Generating: 'Generating…',
  Draft:      'Draft',
  Edited:     'Edited',
  Approved:   'Approved',
}

// ── Sprint 3: Hypothesis Editor ───────────────────────────────────────────────

function HypothesisEditor({
  projectId,
  section,
  methodologyType,
}: {
  projectId: string
  section:   ProjectSection | undefined
  methodologyType?: string
}) {
  const navigate = useNavigate()
  const {
    hypotheses: allHypotheses,
    loadHypotheses,
    generateHypotheses,
    updateHypothesis,
    generateHypothesisProse,
    approveSection,
    isGeneratingHypotheses,
  } = useResearchStore()

  const hypotheses = allHypotheses[projectId] ?? []
  const [editing,            setEditing]           = useState<string | null>(null)
  const [editForm,           setEditForm]          = useState<Partial<UpdateHypothesisPayload>>({})
  const [isGeneratingProse,  setIsGeneratingProse] = useState(false)
  const [isApproving,        setIsApproving]       = useState(false)
  const [loadingAI,          setLoadingAI]         = useState(false)
  const isQualitative = methodologyType?.trim().toLowerCase() === 'qualitative'

  useEffect(() => {
    if (isQualitative) return
    loadHypotheses(projectId).catch(() => {})
  }, [projectId, isQualitative])

  const handleGenerateAI = async (force = false) => {
    setLoadingAI(true)
    try {
      await generateHypotheses(projectId, force)
      toast.success('Hypotheses drafted — review and edit, then generate prose.')
    } catch (err) {
      // HYPOTHESIS_OUTCOME_DATA_LOSS (409) — regenerating always replaces every hypothesis, and
      // one or more here already carry a real, manually-recorded analysis outcome that would be
      // silently destroyed (hypotheses have no version history the way sections do). Same
      // override pattern as FACT_CONFLICT/UNRESOLVED_CITATION_GAP elsewhere in this file.
      const errorCode = (err as ApiError | undefined)?.code
      if (errorCode === 'HYPOTHESIS_OUTCOME_DATA_LOSS') {
        const affectedCount = ((err as ApiError)?.details as { affectedCount?: number } | undefined)?.affectedCount
        toast((t) => (
          <div className="flex flex-col gap-2 text-[13px]">
            <span>
              {affectedCount ? `${affectedCount} existing hypothesis${affectedCount === 1 ? '' : 'es'}` : 'One or more existing hypotheses'} already
              {' '}{affectedCount === 1 ? 'has' : 'have'} a recorded outcome from real analysis. Regenerating replaces all
              hypotheses and would discard that data — record it elsewhere first, or regenerate anyway.
            </span>
            <div className="flex gap-3">
              <button
                onClick={() => { toast.dismiss(t.id); handleGenerateAI(true) }}
                className="font-semibold text-amber-700 hover:text-amber-900"
              >
                Regenerate anyway
              </button>
              <button onClick={() => toast.dismiss(t.id)} className="text-slate-500 hover:text-slate-700">
                Cancel
              </button>
            </div>
          </div>
        ), { duration: 15000 })
        return
      }
      const message = (err as { message?: string } | undefined)?.message
      toast.error(message || 'Failed to generate hypotheses. Ensure sections 4.1 and 4.3 are complete.')
    } finally {
      setLoadingAI(false)
    }
  }

  const handleStartEdit = (h: ProjectHypothesis) => {
    setEditing(h.id)
    setEditForm({
      nullHypothesis:         h.nullHypothesis,
      alternativeHypothesis:  h.alternativeHypothesis,
      dependentVariable:      h.dependentVariable,
      independentVariable:    h.independentVariable,
      plannedStatisticalTest: h.plannedStatisticalTest,
      significanceLevel:      h.significanceLevel,
    })
  }

  const handleSaveEdit = async (h: ProjectHypothesis) => {
    try {
      await updateHypothesis(projectId, h.id, editForm)
      setEditing(null)
      toast.success(`H${h.number} saved.`)
    } catch {
      toast.error('Failed to save hypothesis.')
    }
  }

  const handleGenerateProse = async () => {
    setIsGeneratingProse(true)
    try {
      await generateHypothesisProse(projectId)
      toast.success('Section 4.4 prose generated.')
    } catch {
      toast.error('Failed to generate prose — ensure at least one hypothesis exists.')
    } finally {
      setIsGeneratingProse(false)
    }
  }

  const sectionStatus = section?.status ?? 'NotStarted'
  const hasProse = (section?.content ?? '').trim().length > 0
  const improving = hasProse && isImprovementActive(section?.improvementState)
  const busy = isGeneratingHypotheses || loadingAI

  const handleApprove = async () => {
    if (!hasProse || sectionStatus === 'Approved') return
    setIsApproving(true)
    try {
      await approveSection(projectId, '4.4', !CONFIRM_APPROVAL_ISSUES)
      toast.success('Section 4.4 approved.')
    } catch (err) {
      const message = (err as { message?: string } | undefined)?.message
      toast.error(message || 'Could not approve Section 4.4. Please try again.')
    } finally {
      setIsApproving(false)
    }
  }

  if (isQualitative) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-10">
        <div className="rounded-2xl border border-violet-200 bg-violet-50/60 p-6">
          <div className="flex items-start gap-3">
            <AlertCircle size={20} className="mt-0.5 shrink-0 text-violet-600" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[18px] font-bold text-slate-900">4.4 — Hypotheses</h2>
                <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-violet-700 ring-1 ring-violet-200">
                  Not applicable
                </span>
              </div>
              <p className="mt-3 text-[13px] leading-6 text-slate-600">
                This project uses a qualitative design. Statistical hypotheses require measurable
                variables and a planned statistical test, so Section 4.4 is intentionally skipped.
                The study is guided by its research questions and Specific Objectives in Section 4.3.
              </p>
              {hasProse && (
                <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
                  Earlier 4.4 prose exists, but it is not applicable to this qualitative design and
                  should not be used as a statistical-hypotheses section.
                </p>
              )}
              <button
                type="button"
                onClick={() => navigate(`/app/research-agent/${projectId}?section=5.1`)}
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-[12px] font-semibold text-white hover:bg-violet-700"
              >
                Continue to Section 5.1 <ChevronRight size={13} />
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto px-6 py-6">
      {/* Header */}
      <div className="flex items-start justify-between mb-4 gap-4">
        <div>
          <h2 className="text-[18px] font-bold text-slate-900">4.4 — Hypotheses</h2>
          <p className="text-[12px] text-slate-500 mt-1">
            Generate AI drafts from sections 4.1 + 4.3, edit each hypothesis, then click "Generate Prose" to produce the academic section.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            onClick={() => handleGenerateAI()}
            disabled={busy}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-[12px] font-medium transition-colors disabled:opacity-50"
          >
            {busy ? <Loader2 size={12} className="animate-spin" /> : null}
            AI Draft
          </button>
          <button
            onClick={handleGenerateProse}
            disabled={hypotheses.length === 0 || isGeneratingProse || sectionStatus === 'Generating'}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-[12px] font-semibold transition-colors disabled:opacity-50 shadow-sm"
          >
            {isGeneratingProse || sectionStatus === 'Generating'
              ? <Loader2 size={12} className="animate-spin" />
              : <FileText size={12} />}
            Generate 4.4 Prose
          </button>
          <button
            onClick={handleApprove}
            disabled={!hasProse || isGeneratingProse || sectionStatus === 'Generating' || sectionStatus === 'Approved' || isApproving || improving}
            title={!hasProse ? 'Generate the Section 4.4 prose before approving it' : improving ? IMPROVING_DETAIL : undefined}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-semibold transition-colors disabled:opacity-50 shadow-sm"
          >
            {isApproving || improving
              ? <Loader2 size={12} className="animate-spin" />
              : <CheckCircle2 size={12} />}
            {sectionStatus === 'Approved' ? 'Approved' : improving ? APPROVE_IMPROVING_LABEL : isApproving ? 'Approving…' : 'Approve'}
          </button>
        </div>
      </div>

      {/* Prose status */}
      {hasProse && (
        <div className="mb-4 flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
          <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
          <span className="text-[12px] text-emerald-700 font-medium flex-1">
            Section 4.4 prose generated
          </span>
          <span className={cn('text-[11px] font-medium px-2 py-0.5 rounded-full', STATUS_STYLES[sectionStatus])}>
            {STATUS_LABELS[sectionStatus]}
          </span>
        </div>
      )}

      {/* When 4.4 is needed — it depends on the analysis plan, which comes later */}
      {sectionStatus !== 'Approved' && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <AlertCircle size={13} className="mt-0.5 shrink-0 text-slate-400" />
          <p className="text-[12px] leading-5 text-slate-600">
            Hypotheses are only needed if your analysis plan (5.7) uses a statistical test, such as a
            t-test, chi-square or regression. A descriptive study does not need them. You can write the
            analysis plan first: if it is descriptive only, this section is marked not needed;
            otherwise come back here before you export.
          </p>
        </div>
      )}

      {/* Empty state */}
      {hypotheses.length === 0 && !busy && (
        <div className="text-center py-16 border-2 border-dashed border-slate-200 rounded-xl">
          <FileText size={32} className="text-slate-300 mx-auto mb-3" />
          <p className="text-[13px] font-medium text-slate-600 mb-1">No hypotheses yet</p>
          <p className="text-[12px] text-slate-400">
            Click <strong>AI Draft</strong> to generate H0/H1 pairs from your research questions and specific objectives.
          </p>
        </div>
      )}

      {/* Loading */}
      {busy && (
        <div className="flex flex-col items-center justify-center py-16 gap-3">
          <Loader2 size={24} className="animate-spin text-orange-400" />
          <p className="text-[13px] text-slate-600">Drafting hypotheses from sections 4.1 and 4.3…</p>
        </div>
      )}

      {/* Hypothesis cards */}
      {hypotheses.length > 0 && !busy && (
        <div className="space-y-4">
          {hypotheses.map(h => (
            <div key={h.id} className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="flex items-center justify-between bg-slate-50 px-4 py-2.5 border-b border-slate-200">
                <span className="text-[13px] font-bold text-slate-800">H{h.number}</span>
                {editing !== h.id && (
                  <button
                    onClick={() => handleStartEdit(h)}
                    className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 transition-colors"
                  >
                    <Edit2 size={11} /> Edit
                  </button>
                )}
              </div>

              {editing === h.id ? (
                <div className="p-4 space-y-3">
                  {[
                    { key: 'nullHypothesis',        label: 'H0 — Null Hypothesis',        rows: 2 },
                    { key: 'alternativeHypothesis', label: 'H1 — Alternative Hypothesis', rows: 2 },
                  ].map(({ key, label, rows }) => (
                    <div key={key}>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">{label}</label>
                      <textarea
                        rows={rows}
                        value={(editForm as Record<string, string>)[key] ?? ''}
                        onChange={e => setEditForm(f => ({ ...f, [key]: e.target.value }))}
                        className="w-full bg-white border border-slate-200 rounded-lg p-3 text-[12px] text-slate-800 outline-none focus:border-orange-400 resize-none"
                      />
                    </div>
                  ))}
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { key: 'dependentVariable',     label: 'Dependent Variable' },
                      { key: 'independentVariable',   label: 'Independent Variable' },
                      { key: 'plannedStatisticalTest', label: 'Statistical Test' },
                      { key: 'significanceLevel',     label: 'Significance Level (α)' },
                    ].map(({ key, label }) => (
                      <div key={key}>
                        <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">{label}</label>
                        <input
                          value={(editForm as Record<string, string>)[key] ?? ''}
                          onChange={e => setEditForm(f => ({ ...f, [key]: e.target.value }))}
                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-[12px] text-slate-800 outline-none focus:border-orange-400"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button onClick={() => handleSaveEdit(h)}
                      className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-[12px] font-medium">
                      <Check size={12} /> Save
                    </button>
                    <button onClick={() => setEditing(null)}
                      className="px-4 py-1.5 rounded-lg border border-slate-200 text-slate-500 text-[12px] hover:bg-slate-50">
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 space-y-2">
                  <div className="bg-red-50 rounded-lg p-3">
                    <p className="text-[10px] font-bold text-red-400 uppercase tracking-wider mb-0.5">H0 — Null</p>
                    <p className="text-[12px] text-slate-700">{h.nullHypothesis}</p>
                  </div>
                  <div className="bg-emerald-50 rounded-lg p-3">
                    <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider mb-0.5">H1 — Alternative</p>
                    <p className="text-[12px] text-slate-700">{h.alternativeHypothesis}</p>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-slate-50 rounded-lg p-2.5">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">Dependent Var.</p>
                      <p className="text-[12px] text-slate-700">{h.dependentVariable || '—'}</p>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-2.5">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">Independent Var.</p>
                      <p className="text-[12px] text-slate-700">{h.independentVariable || '—'}</p>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-2.5">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">Test · α</p>
                      <p className="text-[12px] text-slate-700">{h.plannedStatisticalTest || '—'}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">α = {h.significanceLevel}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Sprint 5: Thesis transition banner ───────────────────────────────────────

// ── Thesis Studio: methodology-aware audit gating the transition to thesis ───

const RUBRIC_PILLAR_LABELS: Record<keyof RubricScores, string> = {
  scope:                    'Scope',
  methodologicalAlignment:  'Methodological Alignment',
  writingClarity:           'Writing Clarity',
  citationRigor:            'Citation Rigor',
  limitationsMaturity:      'Limitations Maturity',
}

const RUBRIC_SCORE_STYLES: Record<string, string> = {
  weak:       'bg-red-100 text-red-700',
  developing: 'bg-amber-100 text-amber-700',
  strong:     'bg-emerald-100 text-emerald-700',
}

function ThesisAuditPanel({
  project,
  audit,
  isLoadingAudit,
  isTransitioning,
  onRunAudit,
  onAnswer,
  onTransition,
}: {
  project:         ResearchProject
  audit:           ThesisAuditResult | undefined
  isLoadingAudit:  boolean
  isTransitioning: boolean
  onRunAudit:      () => void
  onAnswer:        (questionKey: string, answer: string) => void
  onTransition:    () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [answers, setAnswers]   = useState<Record<number, string>>({})

  const handleOpen = () => {
    setExpanded(true)
    if (!audit) onRunAudit()
  }

  const methodologyUnresolved = !project.methodologyType
  const blockingQuestions = audit?.unlockCondition.blockingQuestions ?? []
  const readyToTransition = !!audit && blockingQuestions.length === 0

  const submitAnswer = (index: number) => {
    const answer = (answers[index] ?? '').trim()
    if (!answer) return
    const questionKey = methodologyUnresolved && index === 0 ? 'methodology_type' : `question_${index}`
    onAnswer(questionKey, answer)
    setAnswers(prev => ({ ...prev, [index]: '' }))
  }

  return (
    <div className="mx-6 mt-4 rounded-xl border border-violet-200 bg-violet-50">
      <button
        onClick={() => (expanded ? setExpanded(false) : handleOpen())}
        className="w-full flex items-start gap-3 px-4 py-3 text-left"
      >
        <GraduationCap size={18} className="text-violet-600 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-violet-800">
            {readyToTransition ? 'Audit complete — ready to transition to thesis.' : 'Ready for thesis? Run the readiness audit.'}
          </p>
          <p className="text-[11px] text-violet-700 mt-0.5">
            Methodology-aware audit of your chapters, facts, and pinned literature before Results/Discussion/Conclusion unlock.
          </p>
        </div>
        <ChevronDown size={16} className={cn('shrink-0 text-violet-500 transition-transform', expanded && 'rotate-180')} />
      </button>

      {expanded && (
        <div className="border-t border-violet-200 px-4 py-3 space-y-3">
          {isLoadingAudit && (
            <div className="flex items-center gap-2 text-[12px] text-violet-700">
              <Loader2 size={14} className="animate-spin" /> Running audit…
            </div>
          )}

          {audit && !isLoadingAudit && (
            <>
              <p className="text-[12px] text-slate-700 whitespace-pre-wrap">{audit.narrative}</p>

              <div className="space-y-1.5">
                {(Object.keys(RUBRIC_PILLAR_LABELS) as (keyof RubricScores)[]).map(key => {
                  const pillar = audit.rubricScores[key]
                  if (!pillar) return null
                  return (
                    <div key={key} className="flex items-start gap-2 text-[11px]">
                      <span className={cn('shrink-0 px-1.5 py-0.5 rounded font-semibold', RUBRIC_SCORE_STYLES[pillar.score] ?? RUBRIC_SCORE_STYLES.weak)}>
                        {pillar.score}
                      </span>
                      <span className="shrink-0 font-semibold text-violet-700">
                        {RUBRIC_PILLAR_LABELS[key]}:
                      </span>
                      <span className="text-slate-600">{pillar.evidence}</span>
                    </div>
                  )
                })}
              </div>

              {audit.unresolvedFlags.length > 0 && (
                <div className="space-y-1">
                  {audit.unresolvedFlags.map((flag, i) => (
                    <div key={i} className="flex items-start gap-2 text-[11px] text-amber-700">
                      <AlertCircle size={12} className="shrink-0 mt-0.5" />
                      <span>{flag}</span>
                    </div>
                  ))}
                </div>
              )}

              {blockingQuestions.length > 0 && (
                <div className="rounded-lg bg-white border border-violet-200 p-3 space-y-2">
                  <p className="text-[11px] font-semibold text-violet-800 flex items-center gap-1.5">
                    <AlertCircle size={12} /> Supervisor's Challenge — answer to unlock thesis writing
                  </p>
                  {blockingQuestions.map((q, i) => (
                    <div key={i} className="space-y-1">
                      <p className="text-[12px] text-slate-700">{q}</p>
                      {methodologyUnresolved && i === 0 ? (
                        <div className="flex gap-2">
                          <select
                            value={answers[i] ?? ''}
                            onChange={e => setAnswers(prev => ({ ...prev, [i]: e.target.value }))}
                            className="flex-1 text-[12px] rounded-md border border-slate-300 px-2 py-1.5"
                          >
                            <option value="">Select methodology type…</option>
                            {METHODOLOGY_TIER1.map(m => (
                              <option key={m.value} value={m.value}>{m.value}</option>
                            ))}
                          </select>
                          <button
                            onClick={() => submitAnswer(i)}
                            disabled={!answers[i]}
                            className="shrink-0 px-3 py-1.5 rounded-md bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold disabled:opacity-50"
                          >
                            Confirm
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <input
                            value={answers[i] ?? ''}
                            onChange={e => setAnswers(prev => ({ ...prev, [i]: e.target.value }))}
                            placeholder="Your answer…"
                            className="flex-1 text-[12px] rounded-md border border-slate-300 px-2 py-1.5"
                          />
                          <button
                            onClick={() => submitAnswer(i)}
                            disabled={!answers[i]?.trim()}
                            className="shrink-0 px-3 py-1.5 rounded-md bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold disabled:opacity-50"
                          >
                            Answer
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <button
                  onClick={onRunAudit}
                  className="text-[11px] text-violet-600 hover:text-violet-800 font-medium flex items-center gap-1"
                >
                  <RefreshCw size={11} /> Re-run audit
                </button>
                <button
                  onClick={onTransition}
                  disabled={!readyToTransition || isTransitioning}
                  className="shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-semibold transition-colors disabled:opacity-50"
                >
                  {isTransitioning
                    ? <><Loader2 size={12} className="animate-spin" /> Transitioning…</>
                    : <><GraduationCap size={12} /> Begin thesis writing</>}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

// ── Sprint 5: Defence preparation view ───────────────────────────────────────

function DefencePrepView({ project }: { project: ResearchProject }) {
  const {
    defence: allDefence,
    loadDefence,
    generateDefence,
    toggleChecklistItem,
    isGeneratingDefence,
  } = useResearchStore()

  const defence: DefencePreparation | undefined = allDefence[project.id]
  const [activeTab, setActiveTab] = useState<'questions' | 'viva' | 'checklist'>('questions')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!defence) {
      setLoading(true)
      loadDefence(project.id).finally(() => setLoading(false))
    }
  }, [project.id])

  const DIFFICULTY_STYLES: Record<string, string> = {
    basic:       'bg-sky-100 text-sky-700',
    moderate:    'bg-amber-100 text-amber-700',
    challenging: 'bg-red-100 text-red-700',
  }

  const CATEGORY_STYLES: Record<string, string> = {
    Methodology: 'bg-violet-100 text-violet-700',
    Results:     'bg-emerald-100 text-emerald-700',
    Discussion:  'bg-blue-100 text-blue-700',
    Literature:  'bg-orange-100 text-orange-700',
    Theory:      'bg-pink-100 text-pink-700',
    General:     'bg-slate-100 text-slate-700',
  }

  const tabs = [
    { id: 'questions' as const, label: 'Examiner Questions', icon: HelpCircle },
    { id: 'viva'      as const, label: 'Viva Statement',     icon: Mic },
    { id: 'checklist' as const, label: 'Pre-Viva Checklist', icon: ClipboardList },
  ]

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="shrink-0 border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[18px] font-bold text-slate-900">Defence Preparation</h2>
          <p className="text-[12px] text-slate-500 mt-0.5">Examiner questions, opening statement, and pre-viva checklist.</p>
        </div>
        <button
          onClick={() => {
            generateDefence(project.id).catch(() => toast.error('Failed to generate defence materials.'))
          }}
          disabled={isGeneratingDefence}
          className="shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-[12px] font-semibold transition-colors disabled:opacity-50"
        >
          {isGeneratingDefence
            ? <><Loader2 size={12} className="animate-spin" /> Generating…</>
            : <>{defence ? 'Regenerate' : 'Generate'}</>}
        </button>
      </div>

      {/* Tabs */}
      <div className="shrink-0 border-b border-slate-200 px-6">
        <div className="flex gap-0">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex items-center gap-1.5 px-4 py-3 text-[12px] font-medium border-b-2 transition-colors',
                activeTab === tab.id
                  ? 'border-orange-500 text-orange-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700',
              )}
            >
              <tab.icon size={13} /> {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        {loading || isGeneratingDefence ? (
          <div className="flex flex-col items-center justify-center py-24 gap-4">
            <Loader2 size={24} className="animate-spin text-orange-400" />
            <p className="text-[13px] text-slate-600">
              {isGeneratingDefence ? 'Claude is preparing your defence materials…' : 'Loading…'}
            </p>
          </div>
        ) : !defence ? (
          <div className="text-center py-24 border-2 border-dashed border-slate-200 rounded-xl">
            <GraduationCap size={32} className="text-slate-300 mx-auto mb-3" />
            <p className="text-[13px] font-medium text-slate-600 mb-1">No defence preparation yet</p>
            <p className="text-[12px] text-slate-400 mb-4">
              Generate after Results (6.0) and Discussion (7.0) are drafted.
            </p>
          </div>
        ) : activeTab === 'questions' ? (
          <div className="space-y-3">
            {defence.examinerQuestions.map((q, i) => (
              <details key={i} className="group border border-slate-200 rounded-xl">
                <summary className="flex items-start gap-3 px-4 py-3 cursor-pointer list-none">
                  <span className="text-[11px] font-bold text-slate-400 mt-0.5 w-5 shrink-0">{i + 1}.</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full', CATEGORY_STYLES[q.category] ?? 'bg-slate-100 text-slate-600')}>
                        {q.category}
                      </span>
                      <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full', DIFFICULTY_STYLES[q.difficulty])}>
                        {q.difficulty}
                      </span>
                    </div>
                    <p className="text-[13px] font-medium text-slate-800">{q.question}</p>
                  </div>
                  <ChevronDown size={14} className="text-slate-400 shrink-0 group-open:rotate-180 transition-transform mt-0.5" />
                </summary>
                <div className="px-4 pb-4 border-t border-slate-100 mt-0 space-y-3 pt-3">
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Why asked</p>
                    <p className="text-[12px] text-slate-600">{q.whyAsked}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Suggested response</p>
                    <p className="text-[12px] text-slate-700">{q.suggestedResponse}</p>
                  </div>
                </div>
              </details>
            ))}
          </div>
        ) : activeTab === 'viva' ? (
          <div className="max-w-2xl">
            <div className="flex items-center justify-between mb-3">
              <p className="text-[13px] font-semibold text-slate-700">Your 2-minute opening statement</p>
              <button
                onClick={() => navigator.clipboard.writeText(defence.vivaOpeningStatement).then(() => toast.success('Copied!'))}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-[11px] font-medium transition-colors"
              >
                <Copy size={11} /> Copy
              </button>
            </div>
            <div className="border border-slate-200 rounded-xl p-5 text-[14px] text-slate-800 leading-relaxed whitespace-pre-wrap font-[Georgia,serif]">
              {defence.vivaOpeningStatement}
            </div>
          </div>
        ) : (
          // Checklist tab — group by category
          <div className="space-y-4">
            {Array.from(new Set(defence.checklist.map(c => c.category))).map(category => (
              <div key={category}>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">{category}</p>
                <div className="space-y-1">
                  {defence.checklist.map((item, i) => item.category !== category ? null : (
                    <label key={i} className={cn(
                      'flex items-start gap-3 px-3 py-2.5 rounded-lg cursor-pointer transition-colors',
                      item.checked ? 'bg-emerald-50' : 'hover:bg-slate-50',
                    )}>
                      <input
                        type="checkbox"
                        checked={item.checked ?? false}
                        onChange={() => toggleChecklistItem(project.id, i)}
                        className="mt-0.5 accent-emerald-500"
                      />
                      <div className="flex-1 min-w-0">
                        <p className={cn('text-[13px] font-medium', item.checked ? 'line-through text-slate-400' : 'text-slate-800')}>
                          {item.item}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{item.detail}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Step Rail ─────────────────────────────────────────────────────────────────

type StepStatus = 'done' | 'approved' | 'active' | 'draft' | 'generating' | 'todo' | 'locked' | 'required'

type StepGroup = 'setup' | 'chapters' | 'output'
const STEP_GROUPS: StepGroup[] = ['setup', 'chapters', 'output']
const STEP_GROUP_LABELS: Record<StepGroup, string> = {
  setup: 'Setup',
  chapters: 'Chapters',
  output: 'References & Output',
}

// Chapter-number grouping for the StepRail tree — distinct from the coarse STEP_GROUPS
// phase grouping above. Only used to nest e.g. "3.1"/"3.2"/"3.3" under a "Chapter 3"
// parent row within the existing 'chapters' STEP_GROUP; setup/output stay flat.
function getChapterNumber(stepId: string): string | null {
  const match = /^(\d+)\./.exec(stepId)
  return match ? match[1] : null
}

interface ChapterNode { chapterNum: string; label: string; indices: number[] }

// stepNum is only passed for the numbered setup steps; every other row shows a plain marker.
function StepStatusDot({ status, stepNum }: { status: StepStatus; stepNum?: number }) {
  const base: React.CSSProperties = {
    width: 18, height: 18, borderRadius: '50%', flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  }
  switch (status) {
    case 'done':
      return (
        <span style={{ ...base, background: 'var(--color-green)' }}>
          <Check size={9} color="white" strokeWidth={3} />
        </span>
      )
    case 'approved':
      return (
        <span style={{ ...base, background: 'var(--color-green)' }}>
          <Check size={9} color="white" strokeWidth={3} />
        </span>
      )
    case 'draft':
      return (
        <span style={{ ...base, background: 'var(--color-amber)', color: 'white', fontSize: 12, fontWeight: 700, lineHeight: 1 }}>
          ~
        </span>
      )
    case 'generating':
      return (
        <span style={{ ...base, background: 'var(--color-amber)' }}>
          <Loader2 size={9} color="white" className="animate-spin" />
        </span>
      )
    case 'active':
      return (
        <span style={{ ...base, background: 'var(--color-purple)', color: 'white', fontSize: 9, fontWeight: 700 }}>
          {stepNum}
        </span>
      )
    case 'locked':
      return (
        <span style={{ ...base, background: 'var(--surface-rail)', border: '0.5px solid var(--border-strong)' }}>
          <Lock size={8} color="var(--text-disabled)" />
        </span>
      )
    case 'required':
      return (
        <span style={{ ...base, background: 'var(--color-amber)', color: 'white', fontSize: 11, fontWeight: 700, lineHeight: 1 }}>
          !
        </span>
      )
    case 'todo':
    default:
      return (
        <span style={{ ...base, background: 'white', border: '1.5px solid var(--border-strong)', color: 'var(--text-muted)', fontSize: 9, fontWeight: 500 }}>
          {stepNum}
        </span>
      )
  }
}

function StepBadge({ status, wordCount }: { status: 'done' | 'approved' | 'draft' | 'required' | 'edited'; wordCount: number }) {
  const wc = wordCount > 0 ? ` · ${wordCount}w` : ''
  const base: React.CSSProperties = { fontSize: 10, padding: '1px 5px', borderRadius: 3, fontWeight: 500, whiteSpace: 'nowrap' as const }
  if (status === 'edited')   return <span style={{ ...base, background: 'var(--color-amber-tint)', color: 'var(--color-amber-text)' }}>Edited{wc}</span>
  if (status === 'approved') return <span style={{ ...base, background: 'var(--color-green-tint)', color: 'var(--color-green-text)' }}>Approved{wc}</span>
  if (status === 'draft')    return <span style={{ ...base, background: 'var(--color-amber-tint)', color: 'var(--color-amber-text)' }}>Draft{wc}</span>
  if (status === 'required') return <span style={{ ...base, background: 'var(--color-amber-tint)', color: 'var(--color-amber-text)' }}>Required</span>
  return <span style={{ ...base, background: 'var(--color-green-tint)', color: 'var(--color-green-text)' }}>Done</span>
}

function StepRail({
  currentStepIdx,
  onSelectStep,
  onSelectSectionCode,
  activeSectionCode,
  project,
  confirmedSteps,
  hasChosenPapers,
  isOpen,
  onClose,
}: {
  currentStepIdx: number
  onSelectStep:   (idx: number) => void
  onSelectSectionCode: (code: string) => void
  activeSectionCode?: string | null
  project:        ResearchProject
  confirmedSteps: ReadonlySet<string>
  hasChosenPapers: boolean
  // Mobile drawer state — ignored by the desktop static-column rendering.
  isOpen?:        boolean
  onClose?:       () => void
}) {
  const { sections: allSections } = useResearchStore()
  // Same dedupeSections used by ChapterWriterView — the open editor and this sidebar badge
  // must always resolve "the section for code X" identically, or they can silently disagree.
  const sections = dedupeSections(allSections[project.id] ?? [])
  // Backend seeds/generates the Abstract (0.0) for a Proposal-stage project too now — it
  // summarizes the intended study instead of completed findings; see abstractStepStatus's own
  // doc comment for the document-type fork.
  const showAbstract = true
  const abstractLocked = isAbstractStepLocked(sections, project.documentType)
  // Mirrors isAbstractStepLocked's own real unlock rule — shown as a caption instead of
  // leaving the lock icon unexplained (Research Agent UX audit, 2026-10-03).
  const abstractLockedReason = abstractLockedReasonFor(sections, project.documentType)
  const abstractSection = sections.find(section => section.code === '0.0')
  const abstractEdited = sidebarStatusText(abstractSection?.status, isMarkedEdited(project.sectionContent, '0.0')) === 'Edited since approval'
  const abstractStatus: StepStatus = abstractLocked
    ? 'locked'
    : abstractSection?.status === 'Approved' ? 'approved'
    : abstractSection?.status === 'Generating' ? 'generating'
    : abstractSection?.status === 'Draft' || abstractSection?.status === 'Edited' ? 'draft'
    : activeSectionCode === '0.0' ? 'active'
    : 'todo'

  // 'active' (the current-step highlight) is only returned when there's nothing more
  // specific to show for that step — an approved/drafted/generating step keeps its real
  // status (and icon) even while it's the one currently open. Row highlighting for "this
  // is the open step" is a separate concern — see isActive in renderStepButton below.
  const currentStepId = STEPS[currentStepIdx]?.id ?? ''
  const isOpenStep = (idx: number) => STEPS[idx]?.id === openViewId({ activeSectionCode, currentStepId })

  function getStepStatus(idx: number): StepStatus {
    const step = STEPS[idx]
    if (step.type === 'wizard') {
      // Methodology Type is the one setup step that's actually content-gated (see
      // MethodologyTypeStep) rather than the generic "have you passed this index" rule every
      // other wizard step uses — so its status reflects whether a value is set, not just visited.
      // 'required' (the amber warning treatment) only fires once the student has actually moved
      // past it incomplete — while still approaching it, it reads as a plain upcoming step, not a
      // standing warning (Research Agent UX audit, 2026-10-03).
      if (step.id === 'methodology-type' && idx !== currentStepIdx) {
        if (project.methodologyType) return 'done'
        return idx < currentStepIdx ? 'required' : 'todo'
      }
      // research-topic shows Done only once a topic is actually confirmed — previously this
      // fell through to the generic "have you passed this index" rule below, so it could read
      // Done purely from having moved on, even with nothing ever selected.
      if (step.id === 'research-topic' && idx !== currentStepIdx) {
        return project.selectedTopic ? 'done' : 'todo'
      }
      return idx < currentStepIdx ? 'done' : idx === currentStepIdx ? 'active' : 'todo'
    }
    if (step.type === 'chapter') {
      const sec = sections.find(s => s.code === step.id)
      if (sec?.status === 'Approved') return 'approved'
      if (sec?.status === 'Generating') return 'generating'
      if (sec?.status === 'Draft' || sec?.status === 'Edited') return 'draft'
      return isOpenStep(idx) ? 'active' : 'todo'
    }
    // 'output' steps (References / Full Document / Download) are views, not work: opening one does not finish it (PS-18).
    // Progress counts sections (deriveProposalProgress), not these.
    return idx === currentStepIdx ? 'active' : 'todo'
  }

  const setupStatuses = deriveStepStatuses(project, sections, confirmedSteps, hasChosenPapers)
  const proposalProgress = deriveProposalProgress(sections)

  const stepsByGroup = STEP_GROUPS.reduce<Record<string, number[]>>((acc, g) => {
    acc[g] = STEPS.map((s, i) => ({ s, i })).filter(({ s }) => s.group === g).map(({ i }) => i)
    return acc
  }, {})

  // Chapter-number tree, built only from the 'chapters' STEP_GROUP — setup/output
  // keep the flat stepsByGroup rendering below, untouched.
  const chapterNodes: ChapterNode[] = (() => {
    const byNum = new Map<string, number[]>()
    STEPS.forEach((s, i) => {
      if (s.group !== 'chapters' || sections.find(x => x.code === s.id)?.isHidden) return
      const num = getChapterNumber(s.id) ?? s.id
      if (!byNum.has(num)) byNum.set(num, [])
      byNum.get(num)!.push(i)
    })
    return Array.from(byNum.entries())
      .map(([chapterNum, indices]) => ({ chapterNum, label: `Chapter ${chapterNum}`, indices }))
      .sort((a, b) => parseFloat(a.chapterNum) - parseFloat(b.chapterNum))
  })()

  const activeChapterNum = getChapterNumber(STEPS[currentStepIdx]?.id ?? '')

  const [expandedChapters, setExpandedChapters] = useState<Set<string>>(
    () => new Set(activeChapterNum ? [activeChapterNum] : []),
  )

  // Auto-reveal the active chapter on Previous/Next navigation without collapsing
  // anything the user manually expanded.
  useEffect(() => {
    if (!activeChapterNum) return
    setExpandedChapters(prev => (prev.has(activeChapterNum) ? prev : new Set(prev).add(activeChapterNum)))
  }, [activeChapterNum])

  const toggleChapter = (num: string) => {
    setExpandedChapters(prev => {
      const next = new Set(prev)
      if (next.has(num)) next.delete(num)
      else next.add(num)
      return next
    })
  }

  // Shared row renderer for both the flat setup/output lists and the nested chapter
  // children — keeps a single definition of the active/locked/hover treatment.
  const renderStepButton = (idx: number, indent = 0) => {
    const step = STEPS[idx]
    const status = getStepStatus(idx)
    const setupStatus = step.group === 'setup' ? setupStatuses[step.id as SetupStepId] : undefined
    // One active highlight: the open view. An unfinished setup step the step pointer still sits on is only tagged "Next up".
    const rowKind = railRowKind({
      stepId: step.id, group: step.group, confirmed: setupStatus === 'confirmed', activeSectionCode, currentStepId,
    })
    const isActive = rowKind === 'active'
    const isNextUp = rowKind === 'next-up'
    const isLocked = status === 'locked'
    const writtenLast = step.id === '1.0' && introductionWaits(sections)
    // References / Full Document / Download that haven't been reached: say so, rather than an empty circle.
    const notGenerated = step.type === 'output' && status === 'todo'
    const sec = sections.find(s => s.code === step.id)
    // The one word count (lib/wordCount) over the section's text: the same number the editor shows.
    const wordCount = sec ? countBodyWords(sec.content ?? '') : 0
    const statusText = step.group === 'chapters' ? sidebarStatusText(sec?.status, isMarkedEdited(project.sectionContent, step.id)) : null
    const showEdited = statusText === 'Edited since approval'
    // Why a setup step needs attention, derived from the same data as its status.
    const reason = setupStatus ? setupStatusReason(step.id as SetupStepId, setupStatus, project) : null
    const label = getStepLabel(step, project.methodologyType, sec)
    const rowTitle = reason ? `${label} — ${reason}` : label
    const basePad = 14 + indent

    return (
      <button
        key={idx}
        onClick={() => !isLocked && onSelectStep(idx)}
        title={rowTitle}
        aria-current={isActive ? 'step' : undefined}
        aria-disabled={isLocked ? true : undefined}
        tabIndex={isLocked ? -1 : 0}
        className={cn(
          'w-full flex items-center gap-2 py-1.5 text-left transition-colors',
          isActive  ? 'bg-purple-tint'
          : isLocked ? 'cursor-default pointer-events-none'
          : 'hover:bg-[#eff6ff] cursor-pointer',
        )}
        style={{
          borderLeft: isActive ? '3px solid var(--color-purple)' : '3px solid transparent',
          paddingLeft: isActive ? basePad - 3 : basePad,
          paddingRight: 14,
        }}
      >
        {notGenerated ? (
          <span
            aria-hidden="true"
            style={{ width: 18, height: 18, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--surface-rail)', border: '1px solid var(--border-strong)' }}
          >
            <Minus size={10} color="var(--text-muted)" />
          </span>
        ) : (
          <StepStatusDot
            status={step.group === 'setup'
              ? (setupStatus === 'confirmed' ? 'done' : isActive ? 'active' : 'todo')
              : showEdited ? 'draft' : status}
            stepNum={step.group === 'setup' ? idx + 1 : undefined}
          />
        )}
        <span className="flex-1 min-w-0 flex flex-col">
        <span
          className="truncate"
          style={{
            fontSize: 12,
            lineHeight: 1.3,
            color: isActive ? 'var(--color-purple-text)' : isNextUp ? 'var(--color-amber-text)' : isLocked ? 'var(--text-disabled)' : 'var(--text-secondary)',
            fontWeight: isActive || isNextUp ? 500 : 400,
          }}
        >
          {label}
          {/* docs/OPEN_ITEMS.md #81 — not a substitute for the backend gate, just a visible signal
              a student can act on before hitting it. */}
          {sec?.isApplicableForMethodology === false && (
            <span className="ml-1.5 text-[10px] font-normal" style={{ color: 'var(--text-muted)' }} title={sec.notApplicableReason ?? 'Not applicable for the confirmed methodology'}>
              (N/A)
            </span>
          )}
        </span>
        {step.group === 'setup' && setupStatus && (
          <StepStatusLabel status={setupStatus} />
        )}
        {reason && <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>{reason}</span>}
        {writtenLast && <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>Written last</span>}
        {isNextUp && <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--color-amber-text)' }}>Next up</span>}
        {showEdited && <span style={{ fontSize: 10, color: 'var(--color-amber-text)' }}>Edited since approval</span>}
        {notGenerated && (
          <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>Not generated</span>
        )}
        </span>
        {sec?.isMethodologyStale && (
          <span
            className="shrink-0"
            title={sec.methodologyStaleReason ?? 'Needs review — methodology changed since this was drafted'}
          >
            <AlertTriangle size={12} className="text-amber-500" aria-label="Needs review — methodology changed since this was drafted" />
          </span>
        )}
        {step.group !== 'setup' && (status === 'done' || status === 'approved' || status === 'draft' || status === 'required') && (
          <StepBadge status={showEdited ? 'edited' : status} wordCount={wordCount} />
        )}
      </button>
    )
  }

  return (
    <>
      {/* Mobile backdrop — closes the drawer on outside click; desktop never shows it */}
      {isOpen && (
        <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={onClose} />
      )}

      <aside
        className={cn(
          'shrink-0 flex flex-col overflow-hidden transition-transform duration-300 ease-in-out',
          'fixed inset-y-0 left-0 z-50 md:relative md:z-auto md:translate-x-0',
          isOpen ? 'translate-x-0' : '-translate-x-full',
        )}
        style={{ width: 220, background: 'var(--surface-rail)', borderRight: '0.5px solid var(--border-hairline)' }}
      >
      {/* Pinned header */}
      <div className="shrink-0 px-3.5 pt-3.5 pb-2.5" style={{ borderBottom: '0.5px solid var(--border-hairline)' }}>
        <p style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 8 }}>
          Research Agent
        </p>
        <ProgressMeters
          confirmed={countConfirmed(setupStatuses)}
          setupTotal={SETUP_STEP_IDS.length}
          {...proposalProgress}
        />
      </div>

      {/* Scrollable step list */}
      <div className="flex-1 overflow-y-auto">
        {STEP_GROUPS.map(group => {
          if (group === 'chapters') {
            if (!chapterNodes.length) return null

            return (
              <div key={group}>
                <p
                  className="px-3.5"
                  style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)', paddingTop: 10, paddingBottom: 4 }}
                >
                  {STEP_GROUP_LABELS[group]}
                </p>

                {showAbstract && (
                  <button
                    type="button"
                    onClick={() => !abstractLocked && onSelectSectionCode('0.0')}
                    aria-current={activeSectionCode === '0.0' ? 'step' : undefined}
                    aria-disabled={abstractLocked || undefined}
                    title={abstractLocked ? abstractLockedReason : undefined}
                    tabIndex={abstractLocked ? -1 : 0}
                    className={cn(
                      'w-full flex items-center gap-2 py-1.5 px-3.5 text-left transition-colors',
                      activeSectionCode === '0.0' ? 'bg-purple-tint'
                        : abstractLocked ? 'cursor-default pointer-events-none'
                        : 'hover:bg-[#eff6ff] cursor-pointer',
                    )}
                  >
                    <StepStatusDot status={abstractStatus} />
                    <span className="flex-1 min-w-0 flex flex-col">
                      <span className="truncate" style={{
                        fontSize: 12,
                        color: activeSectionCode === '0.0'
                          ? 'var(--color-purple-text)'
                          : abstractLocked ? 'var(--text-disabled)' : 'var(--text-secondary)',
                        fontWeight: activeSectionCode === '0.0' ? 500 : 400,
                      }}>
                        0.0 Abstract
                      </span>
                      {abstractEdited && <span style={{ fontSize: 10, color: 'var(--color-amber-text)' }}>Edited since approval</span>}
                    </span>
                    {(abstractStatus === 'approved' || abstractStatus === 'draft') && (
                      <StepBadge status={abstractEdited ? 'edited' : abstractStatus} wordCount={abstractSection ? countBodyWords(abstractSection.content ?? '') : 0} />
                    )}
                  </button>
                )}

                {chapterNodes.map(node => {
                  const isExpanded = expandedChapters.has(node.chapterNum)
                  // Counted as Document view does: an approval that something it was written from has since changed is waiting for a review.
                  const approvedSections = node.indices.filter(idx => getStepStatus(idx) === 'approved').map(idx => sections.find(s => s.code === STEPS[idx].id))
                  const alignCount = approvedSections.filter(s => s && needsAlignment(s)).length
                  const approvedCount = approvedSections.length - alignCount

                  return (
                    <div key={node.chapterNum}>
                      <button
                        onClick={() => toggleChapter(node.chapterNum)}
                        aria-expanded={isExpanded}
                        className={cn(
                          'w-full flex items-center gap-1.5 px-3.5 py-1.5 text-left transition-colors',
                          'hover:bg-[#eff6ff]',
                        )}
                      >
                        {isExpanded
                          ? <ChevronDown size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                          : <ChevronRight size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />}
                        <span className="flex-1 min-w-0 truncate" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                          {node.label}
                        </span>
                        <span style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 500, whiteSpace: 'nowrap' }}>
                          {`${approvedCount}/${node.indices.length} approved${alignCount > 0 ? ` · ${alignCount} ${alignCount === 1 ? 'needs' : 'need'} alignment` : ''}`}
                        </span>
                      </button>

                      {isExpanded && node.indices.map(idx => renderStepButton(idx, 14))}
                    </div>
                  )
                })}
              </div>
            )
          }

          const indices = stepsByGroup[group] ?? []
          if (!indices.length) return null

          return (
            <div key={group}>
              <p
                className="px-3.5"
                style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)', paddingTop: 10, paddingBottom: 4 }}
              >
                {STEP_GROUP_LABELS[group]}
              </p>

              {indices.map(idx => renderStepButton(idx))}
            </div>
          )
        })}
      </div>
      </aside>
    </>
  )
}

// ToolSidebar + TOOL_NAV live in src/components/layout/ToolSidebar.tsx — shared
// with ResearchDashboardPage's 3-pane workspace shell.

// ── Chapter Writer ────────────────────────────────────────────────────────────

// Imperative handle exposing ChapterWriterView's Check Alignment / Export actions to
// the page-level topbar, which owns those buttons but not the per-section state they
// depend on (isDirty, handleSave, project.id already closed over inside the handlers).
// The callable functions live on a ref (no need to be reactive — always called fresh);
// the flags that drive button appearance are pushed up via onActionsStateChange instead,
// since a ref mutation alone would not trigger a re-render of the parent's buttons.
export interface ChapterActions {
  validate:       () => void
  export:         () => void
  openReferences: () => void
}

export interface ChapterActionsState {
  isValidating:           boolean
  isExporting:            boolean
  isThesisOrDissertation: boolean
}

export function ChapterWriterView({
  project,
  externalCode,
  actionsRef,
  onActionsStateChange,
  onActiveSectionChange,
  onLiterature,
}: {
  project:                ResearchProject
  externalCode?:          string
  actionsRef?:            React.MutableRefObject<ChapterActions | null>
  onActionsStateChange?:  (state: ChapterActionsState) => void
  onActiveSectionChange?: (section: ProjectSection | null) => void
  onLiterature?: (literature: FetchedLiterature[]) => void
}) {
  const navigateToWorkflow = useNavigate()
  const [stepParams, setStepParams] = useSearchParams()
  const thesisAuditRequested = stepParams.get('thesisAudit') === '1'
  const {
    sections: allSections,
    initSections,
    loadSections,
    generateSection,
    saveSection,
    approveSection,
    regenerateSection,
    applySectionFix,
    confirmSectionFix,
    discardSectionFix,
    validateAlignment,
    validateQuality,
    exportDocx,
    transitionToThesis,
    isTransitioning,
    exportThesisDocx,
    thesisAudit: allThesisAudits,
    isLoadingThesisAudit,
    loadThesisAudit,
    answerThesisAuditQuestion,
    sectionVersions: allSectionVersions,
    isLoadingSectionVersions,
    loadSectionVersions,
    restoreSectionVersion,
    evidenceCoverageAudit: allEvidenceCoverageAudits,
    loadEvidenceCoverageAudit,
    updateSectionContent,
    setContent,
    syncProject,
  } = useResearchStore()

  const user = useAuthStore((s) => s.user)
  const sectionGenerationCost = CREDIT_COSTS.proposalSectionGeneration
  const hasEnoughCreditsForSection = () => {
    if (!user) return true
    if (hasUnlimitedCredits(user.creditsLimit)) return true
    if (user.creditsLimit + (user.bonusCredits ?? 0) - user.creditsUsed >= sectionGenerationCost) return true
    useUiStore.getState().openCreditLimitModal({
      used: user.creditsUsed,
      limit: user.creditsLimit,
      resetDate: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).toISOString(),
    })
    return false
  }

  const rawSections: ProjectSection[]  = allSections[project.id]    ?? []
  const uniqueSections: ProjectSection[] = dedupeSections(rawSections)

  const [selectedCode,          setSelectedCode]          = useState(externalCode ?? '1.0')
  // Lazy-initialize so DocumentSurface receives the real stored content on its very
  // first render — avoids the intermediate empty state where hasContent=true but the
  // editor is blank because the useEffect hasn't fired yet.
  const [localContent,          setLocalContent]          = useState(() => {
    const code    = externalCode ?? '1.0'
    const section = uniqueSections.find(s => s.code === code)
    return (section?.content ?? '').replace(/\r\n/g, '\n')
  })
  const [isDirty,               setIsDirty]               = useState(false)
  const [isSaving,              setIsSaving]              = useState(false)
  const [saveFailed,            setSaveFailed]            = useState(false)
  const [isExporting,           setIsExporting]           = useState(false)
  const [alignment,             setAlignment]             = useState<AlignmentValidationResult | null>(null)
  const [isValidating,          setIsValidating]          = useState(false)
  const [showRegenConfirm,      setShowRegenConfirm]      = useState(false)
  // "Apply fix" — pre-flight cost confirm (applyFixTarget set) -> preview call -> diff review
  // (sectionFixPreview set) -> Apply (confirmSectionFix) or Cancel (discardSectionFix). See
  // handleApplyFixClick/confirmApplyFix/handleAcceptSectionFix/handleCancelSectionFix below.
  const [applyFixTarget,   setApplyFixTarget]   = useState<{ sectionCode: string; issues: AlignmentIssue[] } | null>(null)
  const [sectionFixPreview, setSectionFixPreview] = useState<SectionFixPreview | null>(null)
  const [isApplyingFix,    setIsApplyingFix]    = useState(false)
  const [isConfirmingFix,  setIsConfirmingFix]  = useState(false)
  const [isInitializingSections, setIsInitializingSections] = useState(false)
  const [showReferencesDrawer,  setShowReferencesDrawer]  = useState(false)
  const [showVersionHistory,    setShowVersionHistory]    = useState(false)
  const [restoringVersion,      setRestoringVersion]      = useState<number | null>(null)
  const [showEvidenceCoverage,  setShowEvidenceCoverage]  = useState(false)
  const [loadingEvidenceCoverage, setLoadingEvidenceCoverage] = useState(false)
  // Explicit idle/loading/ready/error — "not asked yet", "asking", "zero references" and "failed"
  // are different conditions and the panel must say which one it is.
  const [bibliographyState,     setBibliographyState]     = useState<BibliographyState>({ status: 'idle' })
  // Full per-source metadata (title/abstract/DOI) for the in-editor citation popover —
  // cheap DB read (unlike compileBibliography, which is LLM-backed), so fetched eagerly.
  const [literature,             setLiterature]            = useState<FetchedLiterature[] | null>(null)
  const [citationFlags,          setCitationFlags]         = useState<CitationFlag[]>([])
  const [citationFix, setCitationFix] = useState<{ flagId: string; action: CitationFixAction; preview: SectionFixPreview } | null>(null)
  const [busyCitationFlagId, setBusyCitationFlagId] = useState<string | null>(null)
  const [isConfirmingCitationFix, setIsConfirmingCitationFix] = useState(false)
  const [factConflicts,          setFactConflicts]         = useState<FactConflict[]>([])
  const saveTimerRef  = useRef<ReturnType<typeof setTimeout> | null>(null)
  // DocumentSurface's own 1s save debounce and this page's 4s fallback debounce
  // (see handleContentChange) can both land on handleSave for the same section.
  // Without serializing, a slow save (e.g. one carrying an embedded image) can
  // resolve *after* a faster, newer save (e.g. that image being deleted) and
  // overwrite the store with its stale content — reintroducing deleted content.
  // These two refs force at most one saveSection request in flight per section,
  // always chasing the latest content rather than racing.
  const isSavingRef      = useRef(false)
  const pendingContentRef = useRef<{ sectionCode: string; content: string } | null>(null)
  // The newest text typed on this page. A finished save compares itself with this: state read inside
  // handleSave is from the render that started the save, so it cannot tell that typing went on (PS-01).
  const latestEditRef     = useRef<{ sectionCode: string; content: string } | null>(null)
  // Guards against a double mousedown/click on Approve firing two concurrent
  // approveSection requests — the button has no in-flight disabled state of its own
  // (DocumentSurface's onApprove is a plain () => void), so each overlapping call would
  // otherwise reach the same 409 and stack a duplicate "unresolved citation issue" toast.
  const isApprovingRef = useRef(false)
  const [approvingCode, setApprovingCode] = useState<string | null>(null)
  const initCalledRef = useRef(false)
  // Guards initSections against concurrent double-fire between the two effects below.
  // A ref (not isInitializingSections state) because both effects can run in the same
  // commit, before a setState from the first effect has actually applied.
  const sectionsInFlightRef = useRef(false)
  const documentSurfaceRef = useRef<DocumentSurfaceHandle>(null)

  // Structured bibliography (deterministic, no LLM). Each request gets an id; only the newest
  // request may write state, so a slow older response can never overwrite a newer result.
  const bibliographyRequestRef = useRef(0)
  // The cache identity the current state was fetched for; null = nothing valid cached.
  const bibliographyKeyRef = useRef<string | null>(null)

  // Everything the result depends on. Content is only trusted once persisted (see the effect
  // below), because the server compiles from SAVED text, not what is currently in the editor.
  const bibliographyKey = useMemo(() => buildBibliographyKey({
    projectId:     project.id,
    citationStyle: project.citationStyle,
    sections:      rawSections,
    literature,
  }), [project.id, project.citationStyle, rawSections, literature])

  const fetchBibliography = () => {
    const requestId = ++bibliographyRequestRef.current
    bibliographyKeyRef.current = bibliographyKey
    setBibliographyState({ status: 'loading' })
    researchApi.getBibliography(project.id)
      .then(data => {
        if (requestId !== bibliographyRequestRef.current) return
        setBibliographyState({ status: 'ready', data })
      })
      .catch(err => {
        if (requestId !== bibliographyRequestRef.current) return
        // A failed request must not be remembered as a valid (empty) result.
        bibliographyKeyRef.current = null
        setBibliographyState({
          status: 'error',
          message: extractErrorMessage(err) ?? 'References couldn’t load.',
        })
      })
  }

  const contentPersisted = !isDirty && !isSaving

  // Keep the cache honest. When saved content, the source registry, section statuses or the
  // citation style change, the old result is stale: refetch if the panel is open, otherwise drop
  // it so the next open fetches fresh data. This also covers the banner's "Open references"
  // button, which used to open the panel without ever requesting anything.
  useEffect(() => {
    if (!contentPersisted) return
    if (bibliographyKeyRef.current === bibliographyKey) return
    if (showReferencesDrawer) {
      fetchBibliography()
    } else {
      bibliographyRequestRef.current++            // abandon anything still in flight
      bibliographyKeyRef.current = null
      setBibliographyState(prev => (prev.status === 'idle' ? prev : { status: 'idle' }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bibliographyKey, contentPersisted, showReferencesDrawer])

  const bibliography: ParsedReference[] | null = useMemo(
    () => bibliographyReferences(bibliographyState), [bibliographyState])

  const handleOpenReferences = () => {
    setShowReferencesDrawer(true)
    if (activeSection) {
      researchApi.getCitationFlags(project.id, selectedCode)
        .then(setCitationFlags)
        .catch(() => {})
    }
  }

  // Triggered when the citation popover needs to resolve an IEEE "[N]" click and nothing has been
  // compiled yet.
  const handleRequestBibliography = () => {
    if (bibliographyState.status === 'idle' || bibliographyState.status === 'error') fetchBibliography()
  }

  // ── Thesis Foundation (Phase 2): version history ────────────────────────────

  const handleOpenVersionHistory = () => {
    setShowVersionHistory(true)
    loadSectionVersions(project.id, selectedCode).catch(() => toast.error('Could not load version history.'))
  }

  const handleRestoreVersion = async (versionNumber: number) => {
    setRestoringVersion(versionNumber)
    try {
      await restoreSectionVersion(project.id, selectedCode, versionNumber)
      toast.success(`Restored version ${versionNumber}.`)
      setShowVersionHistory(false)
    } catch {
      toast.error('Could not restore this version. Please try again.')
    } finally {
      setRestoringVersion(null)
    }
  }

  // Stage C: refinement as a proposal (1.0 Introduction, 2.0 Literature Review final pass), saved as a version.
  const [proposingRefinement, setProposingRefinement] = useState(false)
  const handleProposeRefinement = async () => {
    setProposingRefinement(true)
    try {
      const result = await researchApi.proposeSectionRefinement(project.id, selectedCode)
      if (result.created) {
        toast.success(`Proposed refinement saved as version ${result.versionNumber}.`)
        await loadSectionVersions(project.id, selectedCode)
      } else {
        toast(result.reason ?? 'No refinement was proposed.')
      }
    } catch {
      toast.error('Could not propose a refinement. Please try again.')
    } finally {
      setProposingRefinement(false)
    }
  }

  // ── Thesis Foundation (Phase 2): evidence coverage audit (2.0 only) ─────────

  const handleOpenEvidenceCoverage = () => {
    setShowEvidenceCoverage(true)
    setLoadingEvidenceCoverage(true)
    loadEvidenceCoverageAudit(project.id, selectedCode)
      .catch(() => toast.error('Could not load evidence coverage.'))
      .finally(() => setLoadingEvidenceCoverage(false))
  }

  const handleInsertCitation = (ref: ParsedReference, index: number) => {
    documentSurfaceRef.current?.insertCitationAtCursor(formatInTextCitation(ref, project.citationStyle, index))
  }

  // Cheap DB read (no LLM) — used both on initial mount and after a section finishes
  // generating (see the wasGeneratingRef effect below), since generation can add new
  // sources to the project's literature pool mid-session. Without the second call site, a
  // citation drafted from literature fetched during THIS visit stayed "Unmatched" in
  // CitationPopover until the page reloaded, even though the server had already resolved it.
  const refetchLiterature = () => {
    researchApi.getLiterature(project.id)
      .then(l => { setLiterature(l); onLiterature?.(l) })
      .catch(() => setLiterature([]))
  }

  useEffect(() => {
    refetchLiterature()
  }, [project.id])

  const handleManageFullReferences = () => {
    setShowReferencesDrawer(false)
    const refIdx = STEPS.findIndex(s => s.id === 'references')
    if (refIdx !== -1) setStepParams({ step: String(refIdx) })
  }

  // Sync selected section when driven by external step rail navigation
  useEffect(() => {
    if (externalCode && externalCode !== selectedCode) {
      selectSection(externalCode)
      recoveryCalledRef.current = false  // allow recovery to retry for the new section
    }
  }, [externalCode])

  // Reset scroll to top whenever section changes.
  // rAF fires after TipTap's content sync so it wins the race.
  const rightPanelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (rightPanelRef.current) rightPanelRef.current.scrollTop = 0
    })
    return () => cancelAnimationFrame(id)
  }, [selectedCode])

  const activeSection = uniqueSections.find(s => s.code === selectedCode)

  // Citation-integrity flags for the active section, from the post-generation verification
  // pass that runs automatically inside GenerateSectionAsync. Re-fetched whenever the section
  // changes, its status flips (e.g. Generating -> Draft after a (re)generate completes), or its
  // claim-support check finishes in the background (see the polling effect below) — that's the
  // pass that can find journal/author/claim mismatches, so flags found there wouldn't otherwise
  // show up until something else happened to re-trigger this fetch.
  useEffect(() => {
    if (!activeSection) { setCitationFlags([]); return }
    researchApi.getCitationFlags(project.id, activeSection.code)
      .then(setCitationFlags)
      .catch(() => setCitationFlags([]))
  }, [project.id, activeSection?.code, activeSection?.status, activeSection?.citationsPendingVerification])

  // Claim-support citation verification (OpenAlex + Claude comparison) now runs in the
  // background for chapter sections (CitationClaimSupportVerificationJob) instead of blocking
  // GenerateSectionAsync's response — poll until it lands so the word count strip's "Verifying
  // citations…" indicator clears and any resulting flags (handled above) actually appear without
  // the student having to navigate away and back.
  useEffect(() => {
    if (!activeSection?.citationsPendingVerification) return
    const intervalId = setInterval(() => {
      loadSections(project.id).catch(() => {})
    }, 4000)
    return () => clearInterval(intervalId)
  }, [project.id, activeSection?.code, activeSection?.citationsPendingVerification])

  const handleDismissCitationFlag = async (flagId: string, reason?: string) => {
    setBusyCitationFlagId(flagId)
    try {
      await researchApi.dismissCitationFlag(project.id, flagId, reason)
      setCitationFlags(prev => prev.filter(f => f.id !== flagId))
    } catch (err) {
      const message = err instanceof Error || (typeof err === 'object' && err !== null && 'message' in err)
        ? String((err as { message?: unknown }).message)
        : undefined
      toast.error(message || 'Failed to dismiss flag. Please try again.')
    } finally {
      setBusyCitationFlagId(null)
    }
  }

  const handleRepairCitationFlag = async (
    flagId: string, action: CitationFixAction, replacementLiteratureId?: string,
  ) => {
    if (!hasEnoughCreditsForSection()) return
    setBusyCitationFlagId(flagId)
    try {
      const preview = await researchApi.previewCitationFix(project.id, flagId, action, replacementLiteratureId)
      setCitationFix({ flagId, action, preview })
    } catch {
      toast.error('Could not generate this citation repair.')
    } finally {
      setBusyCitationFlagId(null)
    }
  }

  const handleConfirmCitationFix = async () => {
    if (!citationFix) return
    setIsConfirmingCitationFix(true)
    try {
      const updated = await researchApi.confirmCitationFix(
        project.id, citationFix.flagId, citationFix.action, citationFix.preview.proposedContent,
      )
      setLocalContent(updated.content.replace(/\r\n/g, '\n'))
      setCitationFlags(prev => prev.filter(flag => flag.id !== citationFix.flagId))
      setCitationFix(null)
      await loadSections(project.id)
      toast.success('Citation issue repaired.')
    } catch (err) {
      // ConfirmCitationFixAsync throws several distinct, specific reasons (stale content since
      // preview, fix didn't actually change the flagged sentence/marker, re-verification still
      // finds the citation doesn't support the claim) — surface whichever one it was instead of
      // a single generic message that gives the student no idea what to do differently.
      toast.error(extractErrorMessage(err) ?? 'The proposed repair could not be verified, so it was not saved.')
    } finally {
      setIsConfirmingCitationFix(false)
    }
  }

  const handleCancelCitationFix = async () => {
    setCitationFix(null)
    try { await researchApi.discardSectionFix(project.id) } catch { /* stale reservations are reconciled */ }
  }

  const handleChooseCitationSource = async (flagId: string, literatureId: string) => {
    setBusyCitationFlagId(flagId)
    try {
      const updated = await researchApi.chooseCitationSource(project.id, flagId, literatureId)
      setLocalContent(updated.content.replace(/\r\n/g, '\n'))
      setCitationFlags(prev => prev.filter(flag => flag.id !== flagId))
      await loadSections(project.id)
      toast.success('Citation source saved to the reference list.')
    } catch (err) {
      // The server explains why a choice could not be recorded (text edited since, paper no longer
      // shares the author and year, reference list could not be updated) — show that, not a generic line.
      toast.error(extractErrorMessage(err) ?? 'Could not save this choice; the section may have changed.')
    } finally {
      setBusyCitationFlagId(null)
    }
  }

  const handleRemoveCitationClaim = async (flagId: string) => {
    setBusyCitationFlagId(flagId)
    try {
      const updated = await researchApi.removeCitationClaim(project.id, flagId)
      setLocalContent(updated.content.replace(/\r\n/g, '\n'))
      setCitationFlags(prev => prev.filter(flag => flag.id !== flagId))
      await loadSections(project.id)
      toast.success('Claim removed.')
    } catch {
      toast.error('Could not remove this claim; the section may have changed.')
    } finally {
      setBusyCitationFlagId(null)
    }
  }

  // Fact conflicts are project-wide (not per-section) — refetched whenever the active
  // section's status changes (e.g. Generating -> Draft after a (re)generate completes,
  // which is when CheckFactsConsistencyAsync could have raised a new one).
  useEffect(() => {
    researchApi.getFactConflicts(project.id)
      .then(setFactConflicts)
      .catch(() => setFactConflicts([]))
  }, [project.id, activeSection?.status])

  const handleDismissFactConflict = (conflictId: string) => {
    setFactConflicts(prev => prev.filter(c => c.id !== conflictId))
    researchApi.dismissFactConflict(project.id, conflictId)
      .catch(() => toast.error('Failed to dismiss conflict. Please try again.'))
  }

  const handleAcceptNewFactValue = (conflictId: string) => {
    setFactConflicts(prev => prev.filter(c => c.id !== conflictId))
    researchApi.acceptNewFactValue(project.id, conflictId)
      .catch(() => toast.error('Failed to update the registry. Please try again.'))
  }

  // Derive content that the editor should show.
  // When the user is actively editing, use their in-progress text so keystrokes
  // are not overwritten by store updates. When the state is clean (just navigated
  // to a section, or AI just finished generating), pull straight from the store so
  // the editor gets the new content in the SAME render — no extra round-trip through
  // setLocalContent/useEffect which would leave the editor blank for one frame.
  const storeContent  = (activeSection?.content ?? '').replace(/\r\n/g, '\n')
  const editorContent = isDirty ? localContent : storeContent

  // ── Approval state. The approved text's fingerprint is kept in memory (taken from the text this page loaded or
  // approved); the "edited after approval" mark is persisted on the project's synced sectionContent, shared with the
  // Document view. See lib/approvalState. ──
  const approvedSnapshotRef = useRef<Record<string, string>>({})
  useEffect(() => {
    if (!activeSection) return
    const code = activeSection.code
    if (activeSection.status === 'Approved') {
      if (!(code in approvedSnapshotRef.current)) approvedSnapshotRef.current[code] = approvalFingerprint(activeSection.content ?? '')
    } else {
      delete approvedSnapshotRef.current[code]
    }
  }, [activeSection?.code, activeSection?.status])

  const freshSectionContent = () =>
    useResearchStore.getState().projects.find(p => p.id === project.id)?.sectionContent ?? project.sectionContent
  const writeProjectContent = (entries: Record<string, string> | null) => {
    if (!entries) return
    for (const [key, value] of Object.entries(entries)) setContent(project.id, key, value)
    syncProject(project.id).catch(() => { /* kept locally; saved with the next change */ })
  }
  const markEditedAfterApproval = (code: string) => writeProjectContent(markEditedEntries(freshSectionContent(), code))
  const clearEditedAfterApproval = (code: string) => writeProjectContent(clearEditedEntries(freshSectionContent(), code))

  const approvalState = activeSection
    ? deriveApprovalState({
        status: activeSection.status,
        approvedFingerprint: approvedSnapshotRef.current[activeSection.code] ?? null,
        content: editorContent,
        markedEdited: isMarkedEdited(project.sectionContent, activeSection.code),
      })
    : 'not_approved'

  // Batches selectedCode + localContent together so DocumentSurface always
  // mounts with the correct content on its first render (not the previous section's).
  const selectSection = (code: string) => {
    const sec = uniqueSections.find(s => s.code === code)
    setSelectedCode(code)
    setLocalContent((sec?.content ?? '').replace(/\r\n/g, '\n'))
    setIsDirty(false)
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
  }

  const isThesisOrDissertation =
    project.documentType === 'Thesis' || project.documentType === 'Dissertation'
  // The audit itself is the readiness gate now (methodology-aware, not a hypothesis-only
  // heuristic that could never fire for a qualitative thesis) — the panel is always available
  // once the project isn't already a thesis, and the user triggers the audit on demand.
  // `?thesisAudit=1` (linked from the dashboard Validation tab's "Answer audit questions") opens the panel even
  // with the banner flag off, so the audit's blocking questions are always answerable.
  const thesisStudioOn = useIsToolEnabled()('thesis-studio')
  const showThesisAuditPanel = thesisStudioOn && (SHOW_THESIS_AUDIT_BANNER || thesisAuditRequested) && !isThesisOrDissertation

  // Special section codes that use their own UI instead of the textarea editor
  const isSpecialSection = selectedCode === '4.4' || selectedCode === 'defence'

  // Init sections once — guard against React StrictMode double-fire.
  // Always call initSections (idempotent POST) rather than branching to loadSections (GET).
  // The GET can return a stale DB snapshot taken before initSections creates the new rows,
  // which would overwrite valid store state and silently break the generate handler.
  useEffect(() => {
    if (initCalledRef.current) return
    initCalledRef.current = true
    if (sectionsInFlightRef.current) return
    sectionsInFlightRef.current = true
    setIsInitializingSections(true)
    initSections(project.id)
      .catch(() => toast.error('Could not initialise sections.'))
      .finally(() => {
        sectionsInFlightRef.current = false
        setIsInitializingSections(false)
      })
  }, [project.id])

  // Recovery: if we navigate to a chapter section that isn't in the store yet
  // (project initialised before this section template existed), re-run initSections
  // to create the missing rows. Guard with a ref so we only do it once per mount.
  const recoveryCalledRef = useRef(false)
  useEffect(() => {
    if (sectionsInFlightRef.current) return                // already in flight elsewhere
    if (isSpecialSection) return                           // no DB row needed
    if (activeSection) return                              // already exists
    if (recoveryCalledRef.current) return                  // tried once, don't loop
    recoveryCalledRef.current = true
    sectionsInFlightRef.current = true
    setIsInitializingSections(true)
    initSections(project.id)
      .catch(() => toast.error('Could not create missing sections.'))
      .finally(() => {
        sectionsInFlightRef.current = false
        setIsInitializingSections(false)
      })
  }, [selectedCode, activeSection, isInitializingSections, isSpecialSection, project.id])

  // Reset dirty state and pending save timers whenever the user switches sections.
  // Content sync is no longer needed here — editorContent derives from the store
  // directly so the editor is never one render behind.
  useEffect(() => {
    setIsDirty(false)
    setSaveFailed(false)
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
  }, [selectedCode])

  // Leaving the page: the last edit is saved now, not when its timer runs. Opened again before that, the project loaded
  // the server's older text, so a section just cleared came back (PS-29).
  const leftRef = useRef(false)
  useEffect(() => { leftRef.current = false; return () => {
    leftRef.current = true   // the editor's own save timer still runs after this; what it would send is sent here
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    const edit = latestEditRef.current
    if (!edit) return
    latestEditRef.current = null
    // Only while it is still the section's text: a rewrite or a newer copy loaded since must not be written over.
    const current = useResearchStore.getState().sections[project.id]?.find(s => s.code === edit.sectionCode)
    if (!current || current.status === 'Generating' || current.content !== edit.content) return
    if (isSavingRef.current) { pendingContentRef.current = edit; return }
    useResearchStore.getState().saveSection(project.id, edit.sectionCode, edit.content)
      .catch(() => toast.error('Your last edit could not be saved.'))
  } }, [project.id])

  const handleContentChange = (val: string) => {
    setLocalContent(val)
    setIsDirty(true)
    if (activeSection) latestEditRef.current = { sectionCode: activeSection.code, content: val }
    // Updates the sidebar's word-count badge and status immediately, ahead of the
    // debounced save below — a pure local store write (no request), so the badge
    // no longer lags typing until the next save/approve/generate round-trip.
    if (activeSection) updateSectionContent(project.id, activeSection.code, val)
    // Compare with the approved text now, not after the server has demoted the section: the status says so at the first change.
    if (activeSection?.status === 'Approved') {
      const approved = approvedSnapshotRef.current[activeSection.code]
      if (approved !== undefined && approvalFingerprint(val) !== approved) markEditedAfterApproval(activeSection.code)
    }
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    // DocumentSurface's onSave fires with its own 1s debounce; keep a 4s
    // fallback here so tab-switching without triggering onSave still saves.
    saveTimerRef.current = setTimeout(() => handleSave(val, true), 4000)
  }

  // `fromEdit`: called by a typing timer with the text it is for. That timer belongs to the render before the
  // key was typed, whose `isDirty` is still false for a first or single edit, so it is not consulted.
  const handleSave = async (content = localContent, fromEdit = false) => {
    if (leftRef.current || !activeSection || (!fromEdit && !isDirty)) return
    const sectionCode = activeSection.code
    // A save is already in flight — don't fire a second, overlapping request.
    // Stash this (newer) content and the in-flight save will pick it up next.
    if (isSavingRef.current) {
      pendingContentRef.current = { sectionCode, content }
      return
    }
    isSavingRef.current = true
    setIsSaving(true)
    setSaveFailed(false)
    let toSave: { sectionCode: string; content: string } | null = { sectionCode, content }
    let saved = toSave
    try {
      while (toSave !== null) {
        await saveSection(project.id, toSave.sectionCode, toSave.content)
        saved = toSave
        if (pendingContentRef.current !== null
            && (pendingContentRef.current.sectionCode !== toSave.sectionCode
                || pendingContentRef.current.content !== toSave.content)) {
          toSave = pendingContentRef.current
          pendingContentRef.current = null
        } else {
          toSave = null
        }
      }
      // Text typed while the request was running is newer than what was saved: stay dirty, so the saved
      // copy is not shown over it. Its own timer saves it.
      const latest = latestEditRef.current
      if (!latest || (latest.sectionCode === saved.sectionCode && latest.content === saved.content)) {
        setIsDirty(false)
        latestEditRef.current = null
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current) // the 4s fallback has nothing left to save
      }
      setSaveFailed(false)
    } catch (err) {
      // SECTION_EDIT_CONFLICT (409) — this section's ContentVersion moved since it was loaded
      // (another tab, a background verification pass, a regenerate already won). Retrying would
      // just fail again with the same stale version, and silently discarding either side would
      // defeat the whole point of the guard — reload the section's current content instead, same
      // "never silently overwrite" posture as FACT_CONFLICT elsewhere in this file.
      if ((err as ApiError | undefined)?.code === 'SECTION_GENERATING') {
        // The section is held by a run (lockedBy): its draft will replace the text, so the edit
        // cannot be kept. Drop the local copy and show the run's state instead of retrying.
        toast.error('This section is being written, so your edit was not saved. You can edit it when the draft is finished.')
        setIsDirty(false)
        loadSections(project.id).catch(() => {})
      } else if ((err as ApiError | undefined)?.code === 'SECTION_EDIT_CONFLICT') {
        setSaveFailed(true)
        toast((t) => (
          <div className="flex flex-col gap-2 text-[13px]">
            <span>This section changed elsewhere while you were editing — your last change wasn't saved. Reload to see the current version.</span>
            <div className="flex gap-3">
              <button
                onClick={() => { toast.dismiss(t.id); setIsDirty(false); setSaveFailed(false); loadSections(project.id).catch(() => toast.error('Reload failed.')) }}
                className="font-semibold text-amber-700 hover:text-amber-900"
              >
                Reload section
              </button>
              <button onClick={() => toast.dismiss(t.id)} className="text-slate-500 hover:text-slate-700">
                Dismiss
              </button>
            </div>
          </div>
        ), { duration: 30000 })
      } else {
        setSaveFailed(true)
        toast.error('Save failed.')
      }
    } finally {
      isSavingRef.current = false
      pendingContentRef.current = null
      setIsSaving(false)
    }
  }

  // A proposal has a fixed length (at most 10,000 words over 1.0-6.3), so each section's length is its share of that
  // cap and the student is not asked for one. A thesis keeps the per-section share its creation modal stored as
  // `targetSectionWordCount` (500 when a project has none).
  const isThesisDocument = project.documentType === 'Thesis' || project.documentType === 'Dissertation'
  const defaultTargetWordCount = isThesisDocument
    ? Number(project.sectionContent['targetSectionWordCount']) || 500
    : sectionWordLimit(selectedCode)

  // The section's word target, when it has one: a proposal section's share of the length budget, or the thesis per-section
  // target the creation modal stored. The Abstract sits outside the budget, so it has none.
  const wordTarget = isThesisDocument
    ? (Number(project.sectionContent['targetSectionWordCount']) || undefined)
    : PROPOSAL_SECTION_WORD_LIMITS[activeSection?.code ?? '']

  // After a successful generate/regenerate, the store's section.content is the fresh
  // truth — but editorContent only reads it when isDirty is false (see editorContent
  // above). Without resetting here, any lingering dirty state (a stale local edit that
  // never got cleanly resolved) hides the newly generated content behind the old
  // localContent, showing an empty/stale body even though generation succeeded.
  const syncAfterGeneration = () => {
    setIsDirty(false)
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
  }

  // Shared by the client-side pre-check below and the catch-block fallback (in case
  // project.methodologyType is stale locally) — mirrors the message
  // ResearchService.GenerateSectionAsync throws for MethodologySensitiveSectionCodes.
  const showMethodologyRequiredToast = () => {
    const methodologyIdx = STEPS.findIndex(s => s.id === 'methodology-type')
    toast((t) => (
      <div className="flex flex-col gap-2 text-[13px]">
        <span>Methodology Type must be set before generating this section.</span>
        <div className="flex gap-3">
          <button
            onClick={() => { toast.dismiss(t.id); setStepParams({ step: String(methodologyIdx) }) }}
            className="font-semibold text-amber-700 hover:text-amber-900"
          >
            Go to Setup
          </button>
          <button onClick={() => toast.dismiss(t.id)} className="text-slate-500 hover:text-slate-700">
            Dismiss
          </button>
        </div>
      </div>
    ), { duration: 10000 })
  }

  const ensureProposalDesignReady = async () => {
    if (project.documentMode !== 'PROPOSAL') return true
    const view = await proposalJourneyApi.current(project.id)
    if (view.summary.designRequired && (!view.summary.acceptedRevisionId || view.readiness?.canGenerate !== true)) {
      if (isDirty) {
        toast.error('Save your changes, then open Design study in your proposal workspace before generating.')
        return false
      }
      toast('Complete your study design before writing. Opening your proposal workspace.')
      navigateToWorkflow(`/app/research-agent/${project.id}/proposal-workflow?tab=design`)
      return false
    }
    return true
  }

  // Shared drafting gate (lib/sectionWorkflow) — the Document view asks the same question, so
  // both views offer drafting under identical rules. The server still enforces its own locks.
  const draftDecision = (): DraftDecision | null => activeSection
    ? canDraft(activeSection, {
        sections:             uniqueSections,
        documentType:         project.documentType,
        researchState:        project.researchState,
        methodologyConfirmed: !!project.confirmedMethodology,
        draftAhead:           isDraftAheadOn(project.sectionContent),
        chapterOrder:         REQUIRE_CHAPTER_ORDER,
      })
    : null

  // Returns true when drafting may proceed; otherwise explains why and returns false.
  const passesDraftGate = () => {
    if (selectedCode === '1.0' && introductionWaits(uniqueSections)) {
      toast.error('The Introduction is written last, from the sections it introduces. Write those first.')
      return false
    }
    const decision = draftDecision()
    if (!decision || decision.allowed) return true
    if (decision.blocker === 'methodology') showMethodologyRequiredToast()
    else toast.error(decision.reason ?? 'This section cannot be drafted yet.')
    return false
  }

  const handleGenerate = async (targetWordCount = defaultTargetWordCount) => {
    if (!activeSection) return
    // Client-side pre-check — avoids a wasted round-trip (and credit reservation attempt) for
    // the common case; the server-side guard is still authoritative if this is stale.
    // docs/OPEN_ITEMS.md #81 — checks the real confirmed methodology, not just whether
    // methodologyType is a non-empty (possibly unconfirmed, e.g. AI-pre-filled) string.
    if (!passesDraftGate()) return
    if (!hasEnoughCreditsForSection()) return
    try {
      if (!await ensureProposalDesignReady()) return
      await generateSection(project.id, selectedCode, targetWordCount)
      syncAfterGeneration()
      toast.success(`Generation started for section ${selectedCode}.`)
    } catch (err) {
      // client.ts rejects with the unwrapped ApiError; the response shape is kept as a fallback.
      const code = (err as ApiError | undefined)?.code
        ?? (err as { response?: { data?: { error?: { code?: string } } } } | undefined)?.response?.data?.error?.code
      if (code === 'METHODOLOGY_NOT_CONFIRMED') {
        showMethodologyRequiredToast()
        return
      }
      const errObj = err as { message?: string; error?: string; response?: { data?: { error?: string | { message?: string }; message?: string } } } | undefined
      const responseErr = typeof errObj?.response?.data?.error === 'string'
        ? errObj.response.data.error
        : errObj?.response?.data?.error?.message
      const message = errObj?.message || errObj?.error || responseErr || errObj?.response?.data?.message || ''
      toast.error(message || 'Generation failed — check the server is running.')
    }
  }

  const handleRegenerate = async () => {
    if (!activeSection) return
    // Only confirm when the user has personally edited or approved the section —
    // draft/not-started sections contain only AI output, so no confirmation needed.
    if (!passesDraftGate()) return
    const needsConfirm = activeSection.status === 'Edited' || activeSection.status === 'Approved' || approvalState !== 'not_approved'
    if (needsConfirm) {
      setShowRegenConfirm(true)
      return
    }
    if (!hasEnoughCreditsForSection()) return
    try {
      if (!await ensureProposalDesignReady()) return
      await regenerateSection(project.id, selectedCode)
      syncAfterGeneration()
    } catch {
      toast.error('Regeneration failed.')
    }
  }

  // The text a rewrite is about to replace, kept so Undo can put it back once the rewrite lands (see settleRewrite).
  const pendingRewriteRef = useRef<{ code: string; before: string; wasApproved: boolean } | null>(null)

  const confirmRegenerate = async () => {
    if (!passesDraftGate() || !hasEnoughCreditsForSection()) { setShowRegenConfirm(false); return }
    try {
      if (!await ensureProposalDesignReady()) return
      pendingRewriteRef.current = { code: selectedCode, before: activeSection?.content ?? '', wasApproved: approvalState !== 'not_approved' }
      await regenerateSection(project.id, selectedCode)
      syncAfterGeneration()
    } catch {
      pendingRewriteRef.current = null
      toast.error('Regeneration failed.')
    } finally {
      setShowRegenConfirm(false)
    }
  }

  const undoRewrite = async (pending: { code: string; before: string }) => {
    try {
      await saveSection(project.id, pending.code, pending.before)
      syncAfterGeneration()
      toast.success('Restored your previous text.')
      loadSectionVersions(project.id, pending.code).catch(() => {})
    } catch {
      toast.error('Could not restore your previous text. It is still saved in History.')
    }
  }

  // Called when a rewrite this page started has landed (the section left Generating). A rewrite of approved text ends
  // that approval, so the section is marked "Edited since approval". History is refreshed (the server snapshots the
  // replaced draft) and an Undo is offered.
  const settleRewrite = () => {
    const pending = pendingRewriteRef.current
    if (!pending || !activeSection || pending.code !== activeSection.code) return
    pendingRewriteRef.current = null
    const unchanged = approvalFingerprint(activeSection.content ?? '') === approvalFingerprint(pending.before)
    if (activeSection.generationError || unchanged) return
    if (pending.wasApproved) markEditedAfterApproval(pending.code)
    loadSectionVersions(project.id, pending.code).catch(() => {})
    const label = `${activeSection.code} ${activeSection.title}`
    toast((t) => (
      <RewriteUndoToast
        sectionLabel={label}
        onUndo={() => undoRewrite(pending)}
        onOpenHistory={handleOpenVersionHistory}
        onDismiss={() => toast.dismiss(t.id)}
      />
    ), { duration: 20000 })
  }

  // ── "Apply fix" — see the pre-flight cost modal and SectionFixDiffModal rendered near the
  // regenerate-confirm modal below. Opens the cost-confirm step for one section's grouped
  // LlmJudged issues (see groupIssuesBySection).
  const handleApplyFixClick = (sectionCode: string, issues: AlignmentIssue[]) => {
    setApplyFixTarget({ sectionCode, issues })
  }

  // Cost-confirm step's Confirm button: fires the actual preview (Claude) call and opens the
  // diff modal on success. Credits are only reserved by this call, not committed — Cancel on
  // the diff modal releases the reservation via discardSectionFix.
  const confirmApplyFix = async () => {
    if (!applyFixTarget) return
    const { sectionCode, issues } = applyFixTarget
    setApplyFixTarget(null)
    if (!hasEnoughCreditsForSection()) return
    setIsApplyingFix(true)
    try {
      const preview = await applySectionFix(project.id, sectionCode, issues)
      setSectionFixPreview(preview)
    } catch {
      toast.error('Could not generate a fix for this section.')
    } finally {
      setIsApplyingFix(false)
    }
  }

  const handleAcceptSectionFix = async () => {
    if (!sectionFixPreview) return
    setIsConfirmingFix(true)
    try {
      await confirmSectionFix(project.id, sectionFixPreview.sectionCode, sectionFixPreview.proposedContent)
      toast.success(`Section ${sectionFixPreview.sectionCode} updated.`)
      setSectionFixPreview(null)
      // Re-run the merged alignment+quality check so the banner reflects the correction —
      // mirrors what the student would otherwise do manually by re-clicking "Check".
      if (alignment) handleValidate()
    } catch (err) {
      toast.error(extractErrorMessage(err) ?? 'Could not save the fix.')
    } finally {
      setIsConfirmingFix(false)
    }
  }

  const handleCancelSectionFix = async () => {
    if (!sectionFixPreview) return
    const { sectionCode } = sectionFixPreview
    setSectionFixPreview(null)
    try {
      await discardSectionFix(project.id)
    } catch {
      // Best-effort — the stale-reservation reconciler is the safety net if this fails.
      console.warn(`discardSectionFix failed for section ${sectionCode}`)
    }
  }

  // With CONFIRM_APPROVAL_ISSUES off (default) Approve is already the "Approve anyway" call: no issues popup.
  const handleApprove = async (acknowledgeConflicts: unknown = !CONFIRM_APPROVAL_ISSUES) => {
    const ack = typeof acknowledgeConflicts === 'boolean' ? acknowledgeConflicts : !CONFIRM_APPROVAL_ISSUES
    // A double mousedown/click on the Approve button (DocumentSurface.tsx) has no button-level
    // guard of its own — each overlapping call would otherwise reach the same 409 and stack a
    // duplicate "unresolved citation issue" toast. Only blocks concurrent invocations; a
    // sequential retry from a toast's own "Approve anyway" button runs after this has already
    // settled and released the lock in `finally`, so it is never blocked by this guard.
    if (isApprovingRef.current) return
    isApprovingRef.current = true
    setApprovingCode(selectedCode)
    try {
    if (isDirty) await handleSave()
    try {
      // Autonomous Agent projects are explicitly hands-off: generated sections must not pause
      // for the same citation/fact acknowledgement that protects the interactive Generator flow.
      // The server still runs every integrity check and records/dismisses its flags through the
      // normal acknowledged-approval path; this only removes the redundant human confirmation.
      const acknowledgeAgentIssues = project.generatorMode === 'AGENT' || ack
      await approveSection(project.id, selectedCode, acknowledgeAgentIssues)
      // The approved text is what the store holds now; compare future edits with it, and drop the "edited" mark.
      const approvedNow = useResearchStore.getState().sections[project.id]?.find(x => x.code === selectedCode)
      if (approvedNow) approvedSnapshotRef.current[selectedCode] = approvalFingerprint(approvedNow.content ?? '')
      clearEditedAfterApproval(selectedCode)
      toast.success(`Section ${selectedCode} approved.`)
      // A whole-proposal run that stopped for this review carries on once nothing else waits on the student
      // (the server leaves restarting an AGENT run to the page; same rule as the Document view).
      resumeRunIfReviewCleared(project.id, wordsForSection(project, ''))
        .then(resumed => { if (resumed) toast.success('The agent carries on drafting the next sections.') })
        .catch((err: ApiError | undefined) => toast.error(err?.message ?? 'The run could not carry on. Resume it from the Document view.'))
    } catch (err) {
      // client.ts's response interceptor already unwraps any structured `{ error: {...} }`
      // response body and rejects with that plain ApiError object directly (see its "Surface
      // structured ApiError" block) — by the time it gets here, `err` is no longer an
      // AxiosError at all, so `axios.isAxiosError(err)` is always false and this never matched
      // anything (FACT_CONFLICT included — same dormant bug, not something new).
      const errorCode = (err as ApiError | undefined)?.code

      // APPROVAL_HARD_BLOCKED (409) — a defect "Approve anyway" cannot override: a "[CITATION NEEDED]" marker, a citation
      // that points to no source, or a claim its source contradicts. No override button: the text has to change.
      if (errorCode === 'APPROVAL_HARD_BLOCKED') {
        const reasons = ((err as ApiError)?.details as { reasons?: string[] } | undefined)?.reasons ?? []
        toast((t) => (
          <div className="flex max-w-[430px] flex-col gap-2 text-[13px]">
            <span className="font-semibold text-red-800">Fix these before approving this section:</span>
            {reasons.length > 0
              ? <ul className="list-disc pl-5 text-slate-700">{reasons.map(r => <li key={r}>{r}</li>)}</ul>
              : <span className="text-slate-700">{(err as ApiError)?.message}</span>}
            <div className="flex gap-3 mt-1">
              <button
                onClick={() => { toast.dismiss(t.id); handleOpenReferences() }}
                className="font-semibold text-[#7c3aed] hover:text-[#6d28d9]"
              >
                Review issues
              </button>
              <button onClick={() => toast.dismiss(t.id)} className="text-slate-500 hover:text-slate-700">
                Close
              </button>
            </div>
          </div>
        ), { duration: 30000 })
        return
      }

      // FACT_CONFLICT (409) — this section's own stated facts contradict an earlier chapter
      // (see CheckFactsConsistencyAsync). Show the competing values here: a generic warning made
      // it impossible to make an informed choice and encouraged blindly approving bad results.
      if (errorCode === 'FACT_CONFLICT') {
        const responseConflicts = ((err as ApiError)?.details as { conflicts?: FactConflict[] } | undefined)?.conflicts
        const latestConflicts = (responseConflicts?.length ? responseConflicts : await researchApi.getFactConflicts(project.id)
          .catch(() => factConflicts))
          .filter(conflict => conflict.conflictingSectionCode === selectedCode)
        if (latestConflicts.length > 0) {
          setFactConflicts(prev => {
            const retained = prev.filter(existing =>
              !latestConflicts.some(conflict => conflict.id === existing.id))
            return [...latestConflicts, ...retained]
          })
        }

        toast((t) => (
          <div className="flex max-w-[430px] flex-col gap-2 text-[13px]">
            <span className="font-semibold text-amber-800">
              Review {latestConflicts.length || 'the'} fact conflict{latestConflicts.length === 1 ? '' : 's'} before approval.
            </span>
            {latestConflicts.slice(0, 3).map(conflict => (
              <div key={conflict.id} className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[12px] leading-snug">
                <div className="font-medium text-slate-800">{factLabel(conflict.factKey)}</div>
                <div className="mt-1 text-slate-600">
                  Section {conflict.conflictingSectionCode}: <strong>“{conflict.conflictingValue}”</strong>
                </div>
                <div className="text-slate-600">
                  Section {conflict.canonicalSourceSectionCode}: <strong>“{conflict.canonicalValue}”</strong>
                </div>
                {conflict.conflictingExcerpt && (
                  <div className="mt-1 line-clamp-2 italic text-slate-500">“{conflict.conflictingExcerpt}”</div>
                )}
              </div>
            ))}
            {latestConflicts.length > 3 && (
              <span className="text-[12px] text-slate-500">And {latestConflicts.length - 3} more conflict(s).</span>
            )}
            <span className="text-[12px] text-slate-600">
              Correct or regenerate the section when the new value is wrong. Only override when you have verified the new value.
            </span>
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => { toast.dismiss(t.id); handleApprove(true) }}
                className="font-semibold text-amber-700 hover:text-amber-900"
              >
                I verified it — approve
              </button>
              <button onClick={() => toast.dismiss(t.id)} className="text-slate-500 hover:text-slate-700">
                Cancel
              </button>
            </div>
          </div>
        ), { duration: 30000 })
        return
      }

      // UNRESOLVED_CITATION_GAP (409) — the model wrote "[CITATION NEEDED]" rather than force a
      // citation that didn't fit (see VerifyCitationIntegrityAsync). Same override pattern as
      // FACT_CONFLICT: let the student add a real source first, or explicitly approve as-is.
      if (errorCode === 'UNRESOLVED_CITATION_GAP') {
        toast((t) => (
          <div className="flex flex-col gap-2 text-[13px]">
            <span>This section still has an unresolved "[CITATION NEEDED]" gap — search the text for it and add a real source, or approve anyway.</span>
            <div className="flex gap-3">
              <button
                onClick={() => { toast.dismiss(t.id); handleApprove(true) }}
                className="font-semibold text-amber-700 hover:text-amber-900"
              >
                Approve anyway
              </button>
              <button onClick={() => toast.dismiss(t.id)} className="text-slate-500 hover:text-slate-700">
                Cancel
              </button>
            </div>
          </div>
        ), { duration: 10000 })
        return
      }

      // CITATION_INTEGRITY_BLOCKED (409) — an open citation flag on this section is a claim the
      // real source doesn't support (ClaimContentMismatch) or an implausible publication year.
      if (errorCode === 'CITATION_INTEGRITY_BLOCKED') {
        const latestFlags = await researchApi.getCitationFlags(project.id, selectedCode)
          .catch(() => citationFlags)
        const blockingFlags = (latestFlags ?? []).filter(flag =>
          flag.status === 'Open'
          && flag.mismatchTypes.some(type =>
            type === 'ClaimContentMismatch' || type === 'ImplausibleYear' || type === 'UnresolvedCitation'
            || type === 'GeographicMismatch' || type === 'GeneralizationBeyondSample'
            || type === 'PopulationScopeViolation'))

        toast((t) => (
          <div className="flex flex-col gap-2 text-[13px]">
            <span>
              This section has {blockingFlags.length > 0
                ? `${blockingFlags.length} unresolved citation issue${blockingFlags.length === 1 ? '' : 's'}`
                : 'an unresolved citation issue'}. Review the flagged claim and verified source, or approve anyway.
            </span>
            <div className="flex gap-3 mt-1">
              <button
                onClick={() => { toast.dismiss(t.id); handleOpenReferences() }}
                className="font-semibold text-[#7c3aed] hover:text-[#6d28d9]"
              >
                Review issues
              </button>
              <button
                onClick={() => { toast.dismiss(t.id); handleApprove(true) }}
                className="font-semibold text-amber-700 hover:text-amber-900"
              >
                Approve anyway
              </button>
              <button onClick={() => toast.dismiss(t.id)} className="text-slate-500 hover:text-slate-700">
                Cancel
              </button>
            </div>
          </div>
        ), { duration: 12000 })
        return
      }

      // PROSE_BODY_MISSING (409) — every non-empty line in this section's body is reference-list-
      // shaped (Author (Year) 'Title'...) with no prose sentence anywhere. Regenerating is the
      // right fix (the model didn't follow the "continuous prose" instruction), so offer that
      // directly rather than the "approve anyway" pattern used for citation-content flags.
      // METHODOLOGY_VIOLATION (409) — this section contradicts the project's confirmed methodology
      // (the deterministic rules plus the AI check in MethodologyConsistencyVerifier). This used to
      // fall through to a generic toast that gave a count but not the passages, and offered no way to
      // act on "fix the flagged passage(s), or explicitly approve anyway". Show what was flagged.
      if (errorCode === 'METHODOLOGY_VIOLATION') {
        const violations = ((err as ApiError)?.details as { violations?: MethodologyViolation[] } | undefined)?.violations ?? []
        const ordered = [...violations].sort((a, b) => (a.severity === 'Blocking' ? 0 : 1) - (b.severity === 'Blocking' ? 0 : 1))
        // The explanations are long, so this panel can be taller than the screen: it scrolls, the title row
        // carries a close button, and the actions sit directly under the title instead of at the bottom,
        // where they used to be pushed off-screen with no way to dismiss the panel.
        toast((t) => (
          <div className="flex max-h-[80vh] w-[440px] max-w-full flex-col gap-2 overflow-y-auto text-[13px]">
            <div className="flex items-start justify-between gap-3">
              <span className="font-semibold text-amber-800">
                {violations.length || 'Some'} passage{violations.length === 1 ? '' : 's'} in {selectedCode} contradict{violations.length === 1 ? 's' : ''} this project's confirmed methodology.
              </span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => toast.dismiss(t.id)}
                className="shrink-0 rounded px-1.5 text-[16px] leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                ×
              </button>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => { toast.dismiss(t.id); handleRegenerate() }}
                className="font-semibold text-[#7c3aed] hover:text-[#6d28d9]"
              >
                Regenerate section
              </button>
              <button
                onClick={() => { toast.dismiss(t.id); handleApprove(true) }}
                className="font-semibold text-amber-700 hover:text-amber-900"
              >
                Approve anyway
              </button>
              <button onClick={() => toast.dismiss(t.id)} className="text-slate-500 hover:text-slate-700">
                Dismiss
              </button>
            </div>
            {ordered.slice(0, 3).map((v, i) => (
              <div key={i} className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[12px] leading-snug">
                <div className="line-clamp-3 italic text-slate-700">“{v.quote}”</div>
                <div className="mt-1 text-slate-600">{v.explanation}</div>
                {v.suggestedCorrection && (
                  <div className="mt-1 text-slate-600"><strong>Suggested: </strong>{v.suggestedCorrection}</div>
                )}
              </div>
            ))}
            {violations.length > 3 && (
              <span className="text-[12px] text-slate-500">And {violations.length - 3} more.</span>
            )}
            <span className="text-[12px] text-slate-600">
              If the confirmed methodology itself is incomplete or wrong (for example no data-collection method is set), correct it on the Methodology Type step rather than editing the text.
            </span>
          </div>
        ), { duration: 30000 })
        return
      }

      if (errorCode === 'PROSE_BODY_MISSING') {
        toast((t) => (
          <div className="flex flex-col gap-2 text-[13px]">
            <span>This section has no prose paragraph — its content is only reference-list lines. Regenerate it, or approve anyway.</span>
            <div className="flex gap-3">
              <button
                onClick={() => { toast.dismiss(t.id); handleRegenerate() }}
                className="font-semibold text-[#7c3aed] hover:text-[#6d28d9]"
              >
                Regenerate section
              </button>
              <button
                onClick={() => { toast.dismiss(t.id); handleApprove(true) }}
                className="font-semibold text-amber-700 hover:text-amber-900"
              >
                Approve anyway
              </button>
              <button onClick={() => toast.dismiss(t.id)} className="text-slate-500 hover:text-slate-700">
                Cancel
              </button>
            </div>
          </div>
        ), { duration: 12000 })
        return
      }

      // CITATION_TARGET_SHORTFALL (409) — approval validates the live editor content,
      // not stale generation metadata. A citation-required section with no resolvable
      // source must be regenerated/revised before it can be approved.
      if (errorCode === 'CITATION_TARGET_SHORTFALL') {
        toast((t) => (
          <div className="flex flex-col gap-2 text-[13px]">
            <span>
              Section {selectedCode} does not contain enough verified in-text citations. Regenerate it with project literature, or review the available sources.
            </span>
            <div className="flex gap-3 mt-1">
              <button
                onClick={() => { toast.dismiss(t.id); handleRegenerate() }}
                className="font-semibold text-[#7c3aed] hover:text-[#6d28d9]"
              >
                Regenerate with sources
              </button>
              <button
                onClick={() => { toast.dismiss(t.id); handleOpenReferences() }}
                className="font-semibold text-slate-700 hover:text-slate-900"
              >
                Review references
              </button>
              <button
                onClick={() => { toast.dismiss(t.id); handleApprove(true) }}
                className="font-semibold text-amber-700 hover:text-amber-900"
              >
                Approve anyway
              </button>
              <button onClick={() => toast.dismiss(t.id)} className="text-slate-500 hover:text-slate-700">
                Cancel
              </button>
            </div>
          </div>
        ), { duration: 12000 })
        return
      }

      toast.error(extractErrorMessage(err) ?? 'Could not approve section.')
    }
    } finally {
      isApprovingRef.current = false
      setApprovingCode(null)
    }
  }

  const handleValidate = async () => {
    setIsValidating(true)
    try {
      // Alignment checks cross-section coherence; quality checks content-quality rules
      // (gap explicitness, methodology justification, limitations honesty, proportionality,
      // style) — run both and merge into one banner since they share the same result shape.
      const [alignmentResult, qualityResult] = await Promise.all([
        validateAlignment(project.id),
        validateQuality(project.id),
      ])
      const issues = [...alignmentResult.issues, ...qualityResult.issues]
      const messages = [alignmentResult.message, qualityResult.message].filter(Boolean)
      setAlignment({
        assessmentStatus: alignmentResult.assessmentStatus === 'Unknown' || qualityResult.assessmentStatus === 'Unknown' ? 'Unknown' : 'Completed',
        isValid: alignmentResult.isValid && qualityResult.isValid,
        issues,
        message: messages.join(' '),
      })
    } catch {
      toast.error('Alignment check failed.')
    } finally {
      setIsValidating(false)
    }
  }

  const handleExport = async () => {
    if (isDirty) await handleSave()
    setIsExporting(true)
    const toastId = toast.loading(isThesisOrDissertation ? 'Building thesis .docx…' : 'Building .docx — this may take a moment…')
    try {
      if (isThesisOrDissertation) await exportThesisDocx(project.id)
      else await exportDocx(project.id)
      toast.success(isThesisOrDissertation ? 'Thesis downloaded.' : 'Document downloaded.', { id: toastId })
    } catch (err) {
      toast.error((err as ApiError | undefined)?.message ?? 'Thesis export was blocked.', { id: toastId })
    } finally {
      setIsExporting(false)
    }
  }

  const isGenerating = activeSection?.status === 'Generating'
  const hasContent   = (activeSection?.content ?? '').trim().length > 0
  const wordCount    = countBodyWords(editorContent)

  // Live token stream (see ResearchController.StreamSectionDraft) — purely additive to the poll
  // below, which remains the sole source of truth for the Generating -> Draft transition. If the
  // stream never connects or drops, streamingContent just stays empty/stale and the poll's own
  // refetch is what actually ends the "Generating" UI state.
  const { streamingContent, startStream, stopStream } = useSectionDraftStream()

  // A section can flip Generating -> Draft server-side without this page's own
  // generateSection/regenerateSection call ever resolving here — the autonomous
  // whole-document flow (ProposalGenerationJob, started from Proposal Studio) drives
  // that transition entirely server-side. Without this poll, a section that was
  // already "Generating" when this page mounted stays stuck showing that status
  // forever once the background job actually finishes it, since nothing else
  // re-fetches sections for this page. Mirrors the 2.5s poll AutonomousProposalTools
  // already uses to track the same job's overall progress.
  //
  // Background tabs get their setInterval throttled by the browser (Chrome can back
  // this off to roughly once a minute, longer if the tab stays hidden a while) — a
  // student who alt-tabs away mid-generation can otherwise sit on a stale "Generating"
  // screen for minutes after the backend actually finished. The visibility/focus
  // listeners force an immediate refetch the moment the tab is looked at again, so the
  // interval is only the belt to that listener's suspenders.
  useEffect(() => {
    if (!isGenerating || !activeSection) return

    startStream(project.id, activeSection.code)

    const poll = () => { loadSections(project.id).catch(err => console.error('Section status poll failed:', err)) }
    const onVisible = () => { if (document.visibilityState === 'visible') poll() }

    const timer = window.setInterval(poll, 3000)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', poll)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', poll)
      stopStream()
    }
  }, [isGenerating, activeSection?.code, project.id, loadSections, startStream, stopStream])

  // Stall detection — a single section has no incremental progress signal (it's atomic
  // generate-or-not), so "stuck" here just means "Generating for longer than any real Claude
  // call + retries should ever take". A dead ProposalGenerationJob (e.g. the server process
  // restarted mid-chapter) otherwise leaves this spinning with zero feedback until the backend's
  // own stale-generation reconciliation job catches up (runs every 5 min, 10 min staleness
  // threshold — see HangfireJobs.ReconcileStaleProposalGenerationsAsync) — this just tells the
  // student sooner that it's probably fine to keep waiting rather than assume the page is frozen.
  const generatingSinceRef = useRef<number | null>(null)
  const [isSectionStalled, setIsSectionStalled] = useState(false)

  useEffect(() => {
    generatingSinceRef.current = isGenerating ? Date.now() : null
    setIsSectionStalled(false)
  }, [activeSection?.code])

  useEffect(() => {
    if (!isGenerating) {
      generatingSinceRef.current = null
      setIsSectionStalled(false)
      return
    }
    if (generatingSinceRef.current === null) generatingSinceRef.current = Date.now()

    const STALL_MS = 3 * 60_000
    const check = () => {
      setIsSectionStalled(!!generatingSinceRef.current && Date.now() - generatingSinceRef.current > STALL_MS)
    }
    check()
    const timer = window.setInterval(check, 15_000)
    return () => window.clearInterval(timer)
  }, [isGenerating])

  // Background-failure toast — generate/regenerate now return as soon as the run is enqueued
  // (see api/research.ts's generateSection/regenerateSection comments), long before
  // SectionGenerationJob could actually fail, so handleGenerate/handleRegenerate's own try/catch
  // never sees that failure. This is the other half: catch the Generating -> NotStarted
  // transition this same poll already drives and surface activeSection.generationError once,
  // the same way a synchronous failure would have. wasGeneratingRef is reset on every section
  // switch so an OLD error already sitting on a section you just navigated to (not a transition
  // you actually watched happen) never re-fires this.
  const wasGeneratingRef = useRef(false)

  useEffect(() => {
    wasGeneratingRef.current = isGenerating
  }, [activeSection?.code])

  useEffect(() => {
    if (wasGeneratingRef.current && !isGenerating) {
      if (activeSection?.generationError) toast.error(activeSection.generationError)
      settleRewrite()
      // Generation can add new sources to the project's literature pool (OpenAlex fetch/
      // enrichment) — refetch so citations drafted from them resolve immediately instead of
      // showing "Unmatched" in CitationPopover until the page is reloaded. Cheap DB read, no LLM.
      refetchLiterature()
    }
    wasGeneratingRef.current = isGenerating
  }, [isGenerating, activeSection?.generationError])

  // Expose Check Alignment / Export to the page-level topbar via ref (it owns those
  // buttons but not the per-section state/handlers they depend on).
  useEffect(() => {
    if (!actionsRef) return
    actionsRef.current = { validate: handleValidate, export: handleExport, openReferences: handleOpenReferences }
    return () => { actionsRef.current = null }
  })

  // Push the reactive bits (button labels/disabled state) up via state, not the ref —
  // a ref mutation alone would not re-render the parent's topbar buttons.
  useEffect(() => {
    onActionsStateChange?.({ isValidating, isExporting, isThesisOrDissertation })
  }, [isValidating, isExporting, isThesisOrDissertation, onActionsStateChange])

  // Let the parent know the active section's approval status, so the bottom-bar Next
  // button can gate on it.
  useEffect(() => {
    onActiveSectionChange?.(activeSection ?? null)
  }, [activeSection, onActiveSectionChange])

  return (
    <div className="flex flex-col h-full bg-[#f8f9fb] overflow-hidden">

      {/* ── Alignment result banner (compact) ────────────────────────────────── */}
      {alignment && (
        <div className={cn(
          'shrink-0 border-b px-4 py-2 flex items-center gap-3',
          alignment.isValid ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200',
        )}>
          {alignment.isValid
            ? <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
            : <AlertCircle size={14} className="text-amber-500 shrink-0" />}

          <p className={cn('text-[12px] font-medium flex-1 truncate',
            alignment.isValid ? 'text-emerald-700' : 'text-amber-700')}>
            {alignment.assessmentStatus === 'Unknown' ? `Review incomplete. ${alignment.message}` : alignment.message}
          </p>

          {alignment.issues.length > 0 && (
            <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-200 text-amber-700">
              {alignment.issues.length} issue{alignment.issues.length > 1 ? 's' : ''}
            </span>
          )}

          <button
            onClick={() => setAlignment(null)}
            className="shrink-0 text-slate-400 hover:text-slate-600 ml-1"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Alignment issues detail (expandable list below banner) — grouped by section so a
          section with multiple eligible issues gets one "Apply fix" action, not one per issue. */}
      {alignment && !alignment.isValid && alignment.issues.length > 0 && (
        <div className="shrink-0 bg-amber-50 border-b border-amber-100 px-4 pb-2 max-h-[45vh] overflow-y-auto">
          <div className="space-y-2">
            {groupIssuesBySection(alignment.issues).map(group => (
              <div key={group.sectionCode} className="space-y-1">
                {group.issues.map((issue, i) => (
                  <div key={i} className="flex gap-2 text-[11px]">
                    <span className="shrink-0 font-bold text-amber-600 w-8">{issue.sectionCode}</span>
                    <span className="text-amber-700">
                      {issue.issue}
                      {issue.relatedSectionCodes && issue.relatedSectionCodes.length > 0 && (
                        <span className="text-amber-500 not-italic">
                          {' '}(also relates to: {issue.relatedSectionCodes.join(', ')})
                        </span>
                      )}
                    </span>
                    <span className="text-slate-400 shrink-0">→</span>
                    <span className="text-slate-600 italic">{issue.suggestion}</span>
                  </div>
                ))}
                {group.eligibleIssues.length > 0 && (
                  <div className="pl-10">
                    <button
                      onClick={() => handleApplyFixClick(group.sectionCode, group.eligibleIssues)}
                      disabled={isApplyingFix}
                      className="flex items-center gap-1 text-[11px] font-medium text-[#7c3aed] hover:text-[#6d28d9] transition-colors disabled:opacity-50"
                    >
                      Apply fix{group.eligibleIssues.length > 1 ? ` (${group.eligibleIssues.length})` : ''}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Apply-fix: pre-flight cost confirm ───────────────────────────────── */}
      {applyFixTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden">
            <div className="flex flex-col items-center px-8 pt-8 pb-4 text-center">
              <div className="w-12 h-12 rounded-full bg-violet-50 flex items-center justify-center mb-4">
                <Sparkles size={22} className="text-[#7c3aed]" />
              </div>
              <h3 className="text-[16px] font-bold text-slate-800 mb-1">
                Apply fix to section {applyFixTarget.sectionCode}?
              </h3>
              <p className="text-[13px] text-slate-500 leading-relaxed">
                Claude will propose a correction addressing{' '}
                {applyFixTarget.issues.length > 1 ? `these ${applyFixTarget.issues.length} issues` : 'this issue'}{' '}
                for your review — nothing is saved until you accept it.
              </p>
            </div>

            <p className="px-6 pb-2 text-[12px] text-slate-500 text-center">
              This will use {sectionGenerationCost} credits.
            </p>

            <div className="flex gap-2 px-6 pb-6 pt-2">
              <button
                onClick={() => setApplyFixTarget(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-[13px] font-medium text-slate-600 hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmApplyFix}
                className="flex-1 py-2.5 rounded-xl bg-[#7c3aed] hover:bg-[#6d28d9] text-white text-[13px] font-semibold transition-colors shadow-md shadow-[#7c3aed]/20 flex items-center justify-center gap-1.5"
              >
                Apply fix
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Apply-fix: waiting on the preview call ───────────────────────────── */}
      {isApplyingFix && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl px-8 py-6 flex items-center gap-3">
            <Loader2 size={18} className="animate-spin text-[#7c3aed]" />
            <span className="text-[13px] font-medium text-slate-600">Generating a fix…</span>
          </div>
        </div>
      )}

      {/* ── Apply-fix: diff preview (Apply persists, Cancel releases credits) ────── */}
      {sectionFixPreview && (
        <SectionFixDiffModal
          preview={sectionFixPreview}
          isConfirming={isConfirmingFix}
          onAccept={handleAcceptSectionFix}
          onCancel={handleCancelSectionFix}
        />
      )}

      {citationFix && (
        <SectionFixDiffModal
          preview={citationFix.preview}
          isConfirming={isConfirmingCitationFix}
          onAccept={handleConfirmCitationFix}
          onCancel={handleCancelCitationFix}
        />
      )}

      {/* ── Facts registry conflicts (actionable — dismiss/accept-new) ──────────── */}
      <FactConflictsPanel
        conflicts={factConflicts}
        onDismiss={handleDismissFactConflict}
        onAcceptNew={handleAcceptNewFactValue}
      />

      {/* ── Thesis Studio: audit-gated transition to thesis ──────────────────── */}
      {showThesisAuditPanel && (
        <ThesisAuditPanel
          project={project}
          audit={allThesisAudits[project.id]}
          isLoadingAudit={isLoadingThesisAudit}
          isTransitioning={isTransitioning}
          onRunAudit={() => loadThesisAudit(project.id).catch(() => toast.error('Audit failed — please try again.'))}
          onAnswer={(questionKey, answer) =>
            answerThesisAuditQuestion(project.id, questionKey, answer)
              .catch(() => toast.error('Could not save your answer — please try again.'))
          }
          onTransition={() =>
            transitionToThesis(project.id).catch(() =>
              toast.error('Transition failed — resolve the audit\'s blocking questions first.'),
            )
          }
        />
      )}

      {/* ── Two-panel body ────────────────────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden min-h-0">

        {/* Right: section editor — viewport-locked, internal scroll per-component */}
        <div ref={rightPanelRef} className="flex-1 flex flex-col min-h-0 overflow-y-auto">

          {!activeSection && !isSpecialSection
            ? (
              <div className="flex flex-col items-center justify-center h-full gap-3 text-center px-6">
                <Loader2 size={24} className="animate-spin text-[#7c3aed]" />
                <p className="text-[13px] font-medium text-slate-700">
                  {isInitializingSections ? 'Setting up sections…' : 'Loading section…'}
                </p>
                {!isInitializingSections && (
                  <button
                    onClick={() => {
                      recoveryCalledRef.current = false
                      setIsInitializingSections(true)
                      initSections(project.id)
                        .catch(() => toast.error('Could not create missing sections.'))
                        .finally(() => setIsInitializingSections(false))
                    }}
                    className="text-[12px] text-[#7c3aed] underline underline-offset-2 hover:text-[#6d28d9]"
                  >
                    Retry
                  </button>
                )}
              </div>
            )
            : selectedCode === 'defence'
            ? <div className="flex-1 overflow-y-auto"><DefencePrepView project={project} /></div>
            : selectedCode === '4.4'
            ? <div className="flex-1 overflow-y-auto"><HypothesisEditor projectId={project.id} section={activeSection} methodologyType={project.methodologyType} /></div>
            : activeSection && (
              <>
                {/* ── Regenerate confirmation modal ───────────────────────── */}
                {/* "A copy is saved to History" is accurate, not reassurance copy — confirmed via
                    discovery: SectionVersionHistoryDrawer snapshots a version the first time a
                    Draft is regenerated or hand-edited, which is exactly the Edited/Approved case
                    this confirmation gates on (Research Agent UX audit, 2026-10-03). */}
                {showRegenConfirm && (
                  <RewriteConfirm
                    sectionLabel={`${activeSection.code}: ${activeSection.title}`}
                    text={activeSection.content ?? ''}
                    wordCount={countBodyWords(activeSection.content ?? '')}
                    approved={approvalState !== 'not_approved'}
                    credits={sectionGenerationCost}
                    onCancel={() => setShowRegenConfirm(false)}
                    onConfirm={confirmRegenerate}
                  />
                )}

                {SHOW_REVIEW_NOTES && (
                  <ReviewNotesPanel
                    projectId={project.id}
                    sectionCode={activeSection.code}
                    refreshKey={`${activeSection.status}:${activeSection.citationsPendingVerification}`}
                  />
                )}
                {SHOW_LIT_REVIEW_EVIDENCE_TABLES && activeSection.code === '2.0' && (
                  <LiteratureReviewEvidenceTablesPanel
                    projectId={project.id}
                    refreshKey={`${activeSection.status}:${activeSection.citationsPendingVerification}`}
                  />
                )}

                <DocumentSurface
                  ref={documentSurfaceRef}
                  key={activeSection.code}
                  isThesis={isThesisDocument}
                  sectionCode={activeSection.code}
                  agentProjectId={project.id}
                  sectionTitle={activeSection.title}
                  sectionDescription={getSectionDescription(activeSection.code, !isThesisDocument)}
                  content={editorContent}
                  status={activeSection.status}
                  wordCount={wordCount}
                  isGenerating={isGenerating}
                  streamingContent={streamingContent}
                  isStalled={isSectionStalled}
                  isSaving={isSaving}
                  saveStatus={deriveSaveStatus({ isSaving, isDirty, failed: saveFailed })}
                  onRetrySave={() => handleSave(localContent, true)}
                  approvalState={approvalState}
                  wordTarget={wordTarget}
                  onOpenHistory={handleOpenVersionHistory}
                  onOpenEvidence={selectedCode === '2.0' ? handleOpenEvidenceCoverage : undefined}
                  hasContent={hasContent}
                  citationStyle={project.citationStyle}
                  literature={literature}
                  bibliography={bibliography}
                  citationFlags={citationFlags}
                  citationsPendingVerification={activeSection.citationsPendingVerification}
                  improvementState={activeSection.improvementState}
                  methodologyReviewAdvisory={activeSection.methodologyReviewAdvisory}
                  onContentChange={handleContentChange}
                  onSave={content => handleSave(content, true)}
                  onGenerate={(wc) => handleGenerate(wc)}
                  sectionWordLimit={defaultTargetWordCount}
                  onRegenerate={handleRegenerate}
                  onApprove={() => { void handleApprove() }}
                  isApproving={approvingCode === activeSection.code}
                  onRequestBibliography={handleRequestBibliography}
                  onRequestLiteratureRefresh={refetchLiterature}
                  onResolveCitationGap={handleOpenReferences}
                  onOpenReferences={handleOpenReferences}
                  busyCitationFlagId={busyCitationFlagId}
                  onRepairCitationFlag={handleRepairCitationFlag}
                  onRemoveCitationClaim={handleRemoveCitationClaim}
                  onDismissCitationFlag={handleDismissCitationFlag}
                  onChooseCitationSource={handleChooseCitationSource}
                />

                <ReferencesDrawer
                  open={showReferencesDrawer}
                  onClose={() => setShowReferencesDrawer(false)}
                  bibliography={bibliographyState}
                  entries={bibliography ?? []}
                  citationStyle={project.citationStyle}
                  onInsert={handleInsertCitation}
                  onRefresh={fetchBibliography}
                  onManageFull={handleManageFullReferences}
                  flags={citationFlags}
                  literature={literature ?? []}
                  busyFlagId={busyCitationFlagId}
                  onRepairFlag={handleRepairCitationFlag}
                  onRemoveClaim={handleRemoveCitationClaim}
                  onDismissFlag={handleDismissCitationFlag}
                  onChooseSource={handleChooseCitationSource}
                />

                <SectionVersionHistoryDrawer
                  open={showVersionHistory}
                  onClose={() => setShowVersionHistory(false)}
                  loading={isLoadingSectionVersions}
                  versions={allSectionVersions[`${project.id}:${selectedCode}`] ?? []}
                  restoringVersion={restoringVersion}
                  onRestore={handleRestoreVersion}
                  onRefresh={() => loadSectionVersions(project.id, selectedCode).catch(() => toast.error('Could not refresh version history.'))}
                  onProposeRefinement={
                    project.documentType === 'Proposal' && (selectedCode === '1.0' || selectedCode === '2.0')
                      && activeSection?.status === 'Approved'
                      ? handleProposeRefinement
                      : undefined
                  }
                  proposingRefinement={proposingRefinement}
                />

                {selectedCode === '2.0' && (
                  <EvidenceCoverageDrawer
                    open={showEvidenceCoverage}
                    onClose={() => setShowEvidenceCoverage(false)}
                    loading={loadingEvidenceCoverage}
                    audit={allEvidenceCoverageAudits[`${project.id}:${selectedCode}`] ?? null}
                    onRefresh={handleOpenEvidenceCoverage}
                  />
                )}
              </>
            )}
        </div>
      </div>

    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────

// Module-level flag: survives React 18 StrictMode unmount/remount cycles.
// A useRef(false) resets to false on remount, causing double-creation in development.
let _projectCreationInFlight = false

export default function ResearchAgentPage() {
  const { projectId } = useParams<{ projectId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { projects, createProject, loadProject, syncProject, setStep, updateProject } = useResearchStore()

  const [citeMenuOpen, setCiteMenuOpen] = useState(false)
  const [loadError,    setLoadError]    = useState(false)
  const [loadedId,     setLoadedId]     = useState<string | null>(null)
  // StepRail becomes a mobile slide-in drawer below the md breakpoint; desktop ignores this.
  const [railOpen,     setRailOpen]     = useState(false)

  // Check Alignment / Export live in this topbar, but the handlers + isDirty/isSaving
  // state they depend on belong to ChapterWriterView — chapterActionsRef exposes the
  // callables, chapterActionsState carries the reactive flags that drive button UI.
  const chapterActionsRef = useRef<ChapterActions | null>(null)
  const [chapterActionsState, setChapterActionsState] = useState<ChapterActionsState>({
    isValidating: false, isExporting: false, isThesisOrDissertation: false,
  })
  const [activeChapterSection, setActiveChapterSection] = useState<ProjectSection | null>(null)
  // Real save-state signal — driven by the actual syncProject promise this page already
  // calls on every step change, not a decorative "Progress automatically saved" label with
  // nothing behind it (Research Agent UX audit, 2026-10-03). Resets to idle a couple of
  // seconds after a successful save so it doesn't sit there permanently.
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const saveStateResetRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Guided | Document. Both views read and write the same section records in researchStore;
  // Guided stays mounted (hidden) under Document so an edit still waiting for its autosave is
  // never lost by switching. ?view= wins over the per-user stored choice.
  const userId = useAuthStore(s => s.user?.id)
  const [storedView, setStoredView] = useState<ResearchAgentView>(() => readStoredView(userId))
  useEffect(() => { setStoredView(readStoredView(userId)) }, [userId])
  const view: ResearchAgentView = parseView(searchParams.get('view')) ?? storedView
  const documentActionsRef = useRef<DocumentModeActions | null>(null)
  const [documentActionsState, setDocumentActionsState] = useState<DocumentModeActionsState>({
    isValidating: false, isExporting: false, isThesisOrDissertation: false,
  })
  const switchView = (next: ResearchAgentView) => {
    storeView(userId, next)
    setStoredView(next)
    setSearchParams(prev => {
      const params = new URLSearchParams(prev)
      params.set('view', next)
      return params
    }, { replace: true })
  }

  // Bootstrap: create project on backend then navigate to its real ID.
  // The module-level flag prevents double-creation from StrictMode remounts.
  useEffect(() => {
    if (projectId !== 'new') return
    if (_projectCreationInFlight) return
    _projectCreationInFlight = true
    const mode  = (searchParams.get('mode')  ?? 'GENERATOR') as GeneratorMode
    const doc   = (searchParams.get('doc')   ?? 'PROPOSAL')  as DocumentMode
    const title = searchParams.get('title') ?? ''
    createProject({ generatorMode: mode, documentMode: doc, title: title || undefined })
      .then(p => {
        _projectCreationInFlight = false
        navigate(`/app/research-agent/${p.id}`, { replace: true })
      })
      .catch(() => {
        _projectCreationInFlight = false
        navigate('/app/proposal-studio', { replace: true })
      })
  }, [projectId])

  useEffect(() => {
    if (!projectId || projectId === 'new') return
    loadProject(projectId).then(() => {
      setLoadedId(projectId)
      // Confirmations an earlier version kept in this browser: the server records the ones it can verify.
      const kept = legacyConfirmedSteps(projectId)
      if (kept.length > 0) return syncProject(projectId, kept).then(() => clearLegacyConfirmedSteps(projectId)).catch(console.error)
    }, () => {
      if (!projects.some(p => p.id === projectId)) setLoadError(true)
    })
  }, [projectId])

  const project = projects.find(p => p.id === projectId)
  const pageSections = useResearchStore(s => (project ? s.sections[project.id] : undefined) ?? EMPTY_SECTIONS)

  // Proposal sections use the legacy numeric step index. Thesis sections are
  // addressed directly because Results/Discussion/Conclusion are not members
  // of the fixed proposal outline.
  const rawRequestedSectionCode = searchParams.get('section')?.trim() || null
  const requestedSectionCode = rawRequestedSectionCode && /^\d+(?:\.\d+)?$/.test(rawRequestedSectionCode)
    ? rawRequestedSectionCode
    : null

  useEffect(() => {
    if (!rawRequestedSectionCode || requestedSectionCode) return
    const cleaned = new URLSearchParams(searchParams)
    cleaned.delete('section')
    setSearchParams(cleaned, { replace: true })
  }, [rawRequestedSectionCode, requestedSectionCode, searchParams, setSearchParams])
  const urlStepNum = parseInt(searchParams.get('step') ?? '', 10)
  const requestedStepIndex = requestedSectionCode
    ? STEPS.findIndex(step => step.id === requestedSectionCode)
    : -1
  // A direct ?section= route is authoritative for every navigation surface, not only the
  // editor. Previously the editor used 7.0 while the rail/footer kept project.currentStep=5.5.
  const currentStep = requestedStepIndex >= 0
    ? requestedStepIndex
    : !isNaN(urlStepNum) && urlStepNum >= 0 && urlStepNum < STEPS.length
      ? urlStepNum
      : (project?.currentStep ?? 0)

  const stepType = requestedSectionCode ? 'chapter' : (STEPS[currentStep]?.type ?? 'wizard')
  // PS-06: Next and Previous follow the order the sections are written in, which the server enforces, not reading order.
  const nextIdx = adjacentStep(currentStep, 1, pageSections, project?.documentType)
  const previousIdx = adjacentStep(currentStep, -1, pageSections, project?.documentType)
  const nextStep = nextIdx === null ? null : STEPS[nextIdx]
  const onWaitingIntroduction = STEPS[currentStep]?.id === '1.0' && introductionWaits(pageSections)

  /** `confirm` is a setup step the student confirms by moving on; it counts once the server has accepted the move. */
  const goToStep = (idx: number, confirm?: SetupStepId) => {
    if (idx < 0 || idx >= STEPS.length || !project) return
    setSearchParams({ step: String(idx) }, { replace: false })
    const fromIdx = currentStep
    setStep(project.id, idx)
    setSaveState('saving')
    if (saveStateResetRef.current) clearTimeout(saveStateResetRef.current)
    syncProject(project.id, confirm ? [confirm] : undefined)
      .then(() => {
        setSaveState('saved')
        saveStateResetRef.current = setTimeout(() => setSaveState('idle'), 2500)
      })
      .catch(err => {
        setSaveState('idle')
        const apiErr = err as ApiError | undefined
        if (apiErr?.code !== 'STEP_REQUIREMENTS_NOT_MET') { console.error(err); return }
        // The server refused to move past an incomplete setup step (R22.1): stay on it and say what is missing.
        const missing = Array.isArray(apiErr.details)
          ? (apiErr.details as { message?: string }[]).map(d => d.message).filter(Boolean).join(' ')
          : ''
        toast.error(missing || apiErr.message || 'This step is not complete yet.')
        setSearchParams({ step: String(fromIdx) }, { replace: true })
        setStep(project.id, fromIdx)
        syncProject(project.id).catch(console.error)
      })
  }

  // Steps the student has confirmed and the server has accepted (PS-07, PS-21).
  const confirmedList = project?.sectionContent?.[CONFIRMED_STEPS_KEY]
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // The project whose fetched literature holds papers the student chose, for the sidebar's literature step.
  const [chosenPapersIn, setChosenPapersIn] = useState<string | null>(null)
  // With design-first, papers that the agent gathered count as well (the server reads the step the same way).
  const [gatheredPapersIn, setGatheredPapersIn] = useState<string | null>(null)
  const designFirst = useDesignFirst()
  const noteLiterature = useCallback((literature: FetchedLiterature[]) => {
    setChosenPapersIn(literature.some(l => l.includedByStudent) ? projectId ?? null : null)
    setGatheredPapersIn(literature.length > 0 ? projectId ?? null : null)
  }, [projectId])
  // The sidebar shows the step on every page, also on one that does not load the papers itself.
  const needsPaperCount = designFirst && loadedId === projectId && project?.gatherMode === 'documents'
  useEffect(() => {
    if (!needsPaperCount || !projectId) return
    let live = true
    researchApi.getLiterature(projectId).then(l => { if (live) noteLiterature(l) }, () => { /* the step then reads as before */ })
    return () => { live = false }
  }, [needsPaperCount, projectId, noteLiterature])
  const confirmedSteps: ReadonlySet<string> = useMemo(() => confirmedStepsOf(project?.sectionContent), [confirmedList])

  const goNext = () => {
    const id = STEPS[currentStep]?.id as SetupStepId
    if (nextIdx !== null) goToStep(nextIdx, SETUP_STEP_IDS.includes(id) ? id : undefined)
  }
  const goBack = () => { if (previousIdx !== null) goToStep(previousIdx) }

  // From Document mode: open one section in Guided (drafting and flag-repair tools live there).
  const openGuidedAt = useCallback((code: string) => {
    storeView(userId, 'guided')
    setStoredView('guided')
    // Only the view changes. Asking the server to move the setup step as well was refused for a proposal the agent wrote
    // (its step is still 0), and the refusal put the page back on setup step 1.
    setSearchParams({ ...guidedParamsFor(code), view: 'guided' }, { replace: false })
  }, [userId, setSearchParams])

  // On the last step (Download) goNext's target index is out of bounds, so goToStep's own
  // bounds check silently no-ops — "Finish" looked clickable but genuinely did nothing. The
  // download itself already happens via the Download panel's own buttons on this page; Finish's
  // job is just to exit the wizard back to the project list.
  const handleFinish = () => navigate('/app/proposal-studio')

  // "Save and exit" — there's no dedicated save-and-exit action anywhere in the repo to reuse
  // (confirmed via discovery), so this just makes the already-real autosave explicit before
  // leaving, same as every other navigation away from a step already does.
  const handleSaveAndExit = () => {
    if (!project) return
    syncProject(project.id)
      .catch(console.error)
      .finally(() => navigate('/app/proposal-studio'))
  }

  const setCite = (style: CitationStyle) => {
    if (!project) return
    updateProject(project.id, { citationStyle: style })
    setCiteMenuOpen(false)
  }

  // Next button label and visual variant
  // A setup step already confirmed (e.g. the student is revisiting it) reads "Continue", not "Confirm and continue".
  const currentSetupId = STEPS[currentStep]?.group === 'setup' ? STEPS[currentStep].id as SetupStepId : null
  const currentStepConfirmed = !!project && !!currentSetupId
    && deriveStepStatuses(project, pageSections, confirmedSteps)[currentSetupId] === 'confirmed'
  const nextLabel = nextButtonLabel({
    isLast: currentStep >= STEPS.length - 1,
    isWizard: stepType === 'wizard',
    confirmed: currentStepConfirmed,
    nextLabel: nextStep ? readableStepLabel(nextStep.label) : undefined,
  })

  // Next must stay locked on a chapter step until the active section is Approved — except
  // Hypotheses (4.4), which can wait for the analysis plan (5.7) that decides whether it is needed.
  const onDeferrableSection = stepType === 'chapter' && !!activeChapterSection
    && DEFERRABLE_SECTIONS.has(activeChapterSection.code) && activeChapterSection.status !== 'Approved'
  const nextDisabledForChapter = stepType === 'chapter' && activeChapterSection?.status !== 'Approved' && !onDeferrableSection && !onWaitingIntroduction
  // Next must stay locked on Research Title until a title is actually chosen or written —
  // previously nothing blocked moving on with no title at all (Research Agent UX audit).
  const nextDisabledForTitle = STEPS[currentStep]?.id === 'research-title'
    && (!project?.title || project.title === 'Untitled Research Project')
  // One rule for the footer's Next: primary (purple) once this step is done and Next is ready (a chapter is approved, a
  // setup step is filled in); secondary while it is not. The last step stays green.
  const nextVariant: 'default' | 'purple' | 'green' = (() => {
    if (currentStep >= STEPS.length - 1) return 'green'
    if (stepType === 'chapter') return (activeChapterSection?.status === 'Approved' && !nextDisabledForChapter) || onWaitingIntroduction ? 'purple' : 'default'
    if (stepType === 'wizard') return nextDisabledForTitle ? 'default' : 'purple'
    return 'default'
  })()

  if (loadError) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 text-center px-6 bg-white">
        <AlertCircle size={32} className="text-slate-300" />
        <p className="text-[14px] font-semibold text-slate-700">Project not found</p>
        <p className="text-[12px] text-slate-400">This project may have been deleted or doesn't belong to your account.</p>
        <button
          onClick={() => navigate('/app/proposal-studio')}
          className="mt-2 px-4 py-2 rounded-lg bg-[#7c3aed] hover:bg-[#6d28d9] text-white text-[13px] font-medium transition-colors"
        >
          Back to Studio
        </button>
      </div>
    )
  }

  if (!project || projectId === 'new') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-white">
        <Loader2 size={24} className="animate-spin text-[#7c3aed]" />
      </div>
    )
  }

  const docTitle = (project.title || 'Untitled Project').slice(0, 28)
  const exportInfo = (thesis: boolean) => exportSummary({
    thesis,
    setupConfirmed:   countConfirmed(deriveStepStatuses(project, pageSections, confirmedSteps)),
    setupTotal:       SETUP_STEP_IDS.length,
    chaptersApproved: deriveProposalProgress(pageSections).approved,
    chaptersTotal:    deriveProposalProgress(pageSections).total,
  })
  const currentStepLabel = getStepLabel(STEPS[currentStep], project.methodologyType, pageSections.find(s => s.code === STEPS[currentStep]?.id))
  const breadcrumbLabel = view === 'document' ? 'Whole document' : requestedSectionCode
    ? activeChapterSection ? readableStepLabel(`${activeChapterSection.code} ${activeChapterSection.title}`) : requestedSectionCode
    : currentStepLabel

  return (
    <div className="fixed inset-0 z-50 flex" style={{ background: 'var(--surface-page)' }}>

      {/* ── 1. Tool Sidebar — 52px, all-light ───────────────────────────────── */}
      <ToolSidebar />

      {/* ── 2. Step Rail — 220px, mobile slide-in drawer below md ───────────── */}
      {view === 'guided' && <StepRail
        currentStepIdx={currentStep}
        activeSectionCode={requestedSectionCode}
        onSelectSectionCode={code => {
          setSearchParams({ section: code }, { replace: false })
          setRailOpen(false)
        }}
        onSelectStep={idx => {
          // While a chapter is active, opening References shouldn't navigate away and
          // unmount the editor — it opens the in-context drawer instead so citations can
          // be inserted at the live cursor. From any other step (no editor to insert
          // into) it falls through to the normal full-page Master Bibliography view.
          if (STEPS[idx].id === 'references' && stepType === 'chapter' && chapterActionsRef.current) {
            chapterActionsRef.current.openReferences()
            setRailOpen(false)
            return
          }
          goToStep(idx)
          setRailOpen(false)
        }}
        project={project}
        confirmedSteps={confirmedSteps}
        hasChosenPapers={chosenPapersIn === project.id || (designFirst && gatheredPapersIn === project.id)}
        isOpen={railOpen}
        onClose={() => setRailOpen(false)}
      />}

      {/* ── 3. Main Panel ───────────────────────────────────────────────────── */}
      <div className="flex flex-col flex-1 overflow-hidden">

        {/* Topbar — 44px */}
        <div
          className="shrink-0 h-11 flex items-center gap-2 px-4 bg-white"
          style={{ borderBottom: '0.5px solid var(--border-hairline)' }}
        >
          {/* Mobile-only rail toggle */}
          {view === 'guided' && <button
            onClick={() => setRailOpen(true)}
            className="shrink-0 md:hidden flex items-center justify-center rounded-lg hover:bg-slate-50 transition-colors"
            style={{ width: 28, height: 28, color: 'var(--text-secondary)' }}
            aria-label="Open chapter list"
          >
            <Menu size={16} />
          </button>}

          {/* Breadcrumb */}
          <span className="text-[12px] shrink-0 hidden sm:inline" style={{ color: 'var(--text-muted)' }}>Research Agent</span>
          <span className="text-[12px] shrink-0 hidden sm:inline" style={{ color: 'var(--border-strong)' }}>›</span>
          <span className="text-[12px] truncate max-w-[140px]" style={{ color: 'var(--text-secondary)' }} title={project.title}>{docTitle}</span>
          <span className="text-[12px] shrink-0" style={{ color: 'var(--border-strong)' }}>›</span>
          <span className="text-[12px] font-medium truncate max-w-[130px]" style={{ color: 'var(--text-primary)' }} title={breadcrumbLabel}>
            {view === 'document' ? 'Whole document' : requestedSectionCode
              ? activeChapterSection
                ? readableStepLabel(`${activeChapterSection.code} ${activeChapterSection.title}`)
                : requestedSectionCode === '0.0' ? '0.0 Abstract'
                : requestedSectionCode === '6.0' ? '6.0 Results'
                : requestedSectionCode === '7.0' ? '7.0 Discussion'
                : requestedSectionCode === '8.0' ? '8.0 Conclusion'
                : requestedSectionCode
              : currentStepLabel}
          </span>

          {/* Saved indicator — driven by the real syncProject state, not decorative copy. */}
          {saveState !== 'idle' && (
            <span className="text-[11px] shrink-0 flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              {saveState === 'saving'
                ? <><Loader2 size={11} className="animate-spin" /> Saving…</>
                : <><Check size={11} style={{ color: 'var(--color-green)' }} /> Saved</>}
            </span>
          )}

          <div className="flex-1" />

          {/* Step counter lives in the sidebar header ("Step N of M · X% complete") —
              not repeated here to avoid showing the same fact twice in one screen. */}

          {/* Guided | Document — two views of the same sections. */}
          <div role="group" aria-label="View" className="shrink-0 flex rounded-lg p-[3px]" style={{ background: 'var(--surface-rail)' }}>
            {(['guided', 'document'] as const).map(v => (
              <button
                key={v}
                type="button"
                onClick={() => { if (v !== view) switchView(v) }}
                aria-pressed={view === v}
                className="text-[12px] rounded-md px-3 transition-colors"
                style={view === v
                  ? { height: 22, background: 'white', color: 'var(--text-primary)', fontWeight: 600, boxShadow: '0 1px 2px rgba(28,26,43,.12)' }
                  : { height: 22, color: 'var(--text-secondary)' }}
              >
                {v === 'guided' ? 'Guided' : 'Document'}
              </button>
            ))}
          </div>

          {/* One primary action (Export); everything else is quiet or in the "More" menu. Autosave is
              shown by the Saved indicator, so leaving is just "Exit". */}
          <button
            onClick={handleSaveAndExit}
            className="shrink-0 hidden sm:flex items-center text-[12px] rounded-md hover:bg-slate-50 transition-colors"
            style={{ height: 28, padding: '0 8px', color: 'var(--text-secondary)' }}
          >
            Exit
          </button>

          {(view === 'document' || stepType === 'chapter') && (() => {
            const docView = view === 'document'
            const exporting = docView ? documentActionsState.isExporting : chapterActionsState.isExporting
            const thesis = docView ? documentActionsState.isThesisOrDissertation : chapterActionsState.isThesisOrDissertation
            return (
              <>
                <ExportButton
                  summary={exportInfo(thesis)}
                  exporting={exporting}
                  onExport={() => (docView ? documentActionsRef.current : chapterActionsRef.current)?.export()}
                />
                <ShareDocumentButton
                  kind={project.documentType === 'Thesis' || project.documentType === 'Dissertation' ? 'Thesis' : 'Proposal'}
                  documentId={project.id}
                  variant="ghost"
                />
              </>
            )
          })()}

          {/* More: alignment check and citation style */}
          <div className="relative shrink-0">
            <button
              onClick={() => setCiteMenuOpen(v => !v)}
              aria-haspopup="menu"
              aria-expanded={citeMenuOpen}
              aria-label="More actions"
              className="flex items-center justify-center rounded-md hover:bg-slate-50 transition-colors"
              style={{ width: 28, height: 28, border: '0.5px solid var(--border-strong)', color: 'var(--text-secondary)' }}
            >
              <MoreHorizontal size={14} />
            </button>
            {citeMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setCiteMenuOpen(false)} />
                <div role="menu" className="absolute right-0 top-full mt-1 w-56 bg-white rounded-xl shadow-xl z-20 py-1 overflow-hidden" style={{ border: '0.5px solid var(--border-hairline)' }}>
                  {(view === 'document' || stepType === 'chapter') && (() => {
                    const docView = view === 'document'
                    const validating = docView ? documentActionsState.isValidating : chapterActionsState.isValidating
                    return (
                      <>
                        <button role="menuitem" disabled={validating}
                          onClick={() => { setCiteMenuOpen(false); (docView ? documentActionsRef.current : chapterActionsRef.current)?.validate() }}
                          className="w-full flex items-center gap-2 text-left px-3 py-2 text-[12px] hover:bg-slate-50 disabled:opacity-50"
                          style={{ color: 'var(--text-primary)' }}>
                          {validating ? <Loader2 size={12} className="animate-spin" /> : <ShieldCheck size={12} />}
                          Check alignment
                        </button>
                        <div className="my-1" style={{ borderTop: '0.5px solid var(--border-hairline)' }} />
                      </>
                    )
                  })()}
                  <div className="px-3 pt-1 pb-1 text-[10px] font-semibold tracking-[0.08em]" style={{ color: 'var(--text-muted)' }}>CITATION STYLE</div>
                  {(Object.keys(CITATION_LABELS) as CitationStyle[]).map(s => (
                    <button key={s} role="menuitemradio" aria-checked={s === project.citationStyle}
                      onClick={() => setCite(s)}
                      className={cn('w-full flex items-center justify-between text-left px-3 py-1.5 text-[12px] transition-colors',
                        s === project.citationStyle
                          ? 'text-purple-accent bg-purple-tint font-medium'
                          : 'hover:bg-slate-50')}
                      style={s === project.citationStyle ? undefined : { color: 'var(--text-secondary)' }}>
                      {CITATION_LABELS[s]}
                      {s === project.citationStyle && <Check size={12} />}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Content area */}
        {/* overflow-clip, not hidden: a hidden box can still be scrolled by scrollIntoView/focus,
            which slid the whole Document view up and left a dead band at the bottom. */}
        <div className="flex-1 overflow-clip relative" style={{ background: 'var(--surface-page)' }}>

          {/* Wizard / output steps */}
          <AnimatePresence mode="wait">
            {(stepType === 'wizard' || stepType === 'output') && (
              <motion.div
                key={currentStep}
                className="absolute inset-0 overflow-y-auto py-6 px-7"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.15 }}
              >
                <>
                  {stepType === 'wizard' && (
                    <StepHeader
                      eyebrow={STEPS[currentStep].group === 'setup'
                        ? `Setup step ${currentStep + 1} of ${SETUP_STEP_IDS.length}`
                        : currentStepLabel}
                      title={currentStepLabel}
                      subtitle={STEPS[currentStep].description}
                    />
                  )}
                  <StepContent project={project} isLoaded={loadedId === project.id} stepIdx={currentStep} onNext={goNext} onLiterature={noteLiterature} />
                  <div className="h-20" />
                </>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Chapter writer — stays mounted to preserve TipTap editor state */}
          {/* Invisible, not only covered, in Document view: its sticky toolbar painted over that view and stayed reachable by keyboard (PS-17). */}
          <div data-guided-editor className={cn('absolute inset-0', stepType !== 'chapter' && 'hidden', view === 'document' && 'invisible')}>
            <ChapterWriterView
              project={project}
              externalCode={requestedSectionCode ?? (stepType === 'chapter' ? STEPS[currentStep].id : undefined)}
              actionsRef={chapterActionsRef}
              onActionsStateChange={setChapterActionsState}
              onActiveSectionChange={setActiveChapterSection}
              onLiterature={noteLiterature}
            />
          </div>

          {/* Document mode covers the Guided views, which stay mounted underneath. */}
          {view === 'document' && (
            <div className="absolute inset-0 z-10">
              <DocumentModeView
                project={project}
                actionsRef={documentActionsRef}
                onActionsStateChange={setDocumentActionsState}
                onOpenGuided={openGuidedAt}
              />
            </div>
          )}
        </div>

        {/* Bottom nav — 48px (Guided only; Document mode navigates by its outline) */}
        <div
          className={cn('shrink-0 h-12 flex items-center gap-3 px-4 bg-white', view === 'document' && 'hidden')}
          style={{ borderTop: '0.5px solid var(--border-hairline)' }}
        >
          {/* Previous */}
          <button
            onClick={goBack}
            disabled={previousIdx === null}
            aria-label="Go to previous step"
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-[13px] hover:bg-slate-50 disabled:bg-slate-100 disabled:border-dashed disabled:text-slate-500 disabled:cursor-not-allowed disabled:hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent focus-visible:ring-offset-2"
            style={{ border: '1px solid var(--border-strong)', color: 'var(--text-secondary)' }}
          >
            <ChevronLeft size={14} /> Previous
          </button>

          {/* Centre: a chapter-gating reason takes priority (real, actionable info); otherwise
              the save state — this used to repeat the page's own subtitle verbatim, which the
              Next button's "Next: {label}" text already conveyed (Research Agent UX audit). */}
          <p className="flex-1 text-center text-[12px]" style={{ color: 'var(--text-secondary)' }}>
            {stepType === 'chapter' && nextStep && nextDisabledForChapter
              ? `Approve this section to unlock ${readableStepLabel(nextStep.label)}`
              : onWaitingIntroduction
              ? 'The Introduction is written last, from the sections it introduces'
              : onDeferrableSection
              ? 'Hypotheses can wait until your analysis plan (5.7) is written'
              : nextDisabledForTitle ? 'Choose or write a title to continue'
              : saveState === 'saving' ? 'Saving…'
              : saveState === 'saved' ? 'Saved'
              : ''}
          </p>

          {/* Next / Finish */}
          <Tooltip label={nextDisabledForTitle ? 'Choose or write a title to continue' : nextLabel}>
            <button
              onClick={currentStep >= STEPS.length - 1 ? handleFinish : goNext}
              disabled={(currentStep >= STEPS.length - 1 && nextVariant !== 'green') || nextDisabledForChapter || nextDisabledForTitle}
              aria-label={nextLabel}
              className={cn(
                'flex items-center gap-2 px-5 py-1.5 rounded-lg text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent focus-visible:ring-offset-2',
                nextVariant === 'purple'
                  ? 'bg-purple-accent hover:bg-purple-deep text-white shadow-md shadow-violet-200'
                  : nextVariant === 'green'
                  ? 'bg-green-accent hover:bg-emerald-600 text-white'
                  : 'hover:bg-slate-50',
              )}
              style={nextVariant === 'default' ? { border: '0.5px solid var(--border-strong)', color: 'var(--text-secondary)' } : {}}
            >
              {nextLabel} <ChevronRight size={14} />
            </button>
          </Tooltip>
        </div>

      </div>
    </div>
  )
}
