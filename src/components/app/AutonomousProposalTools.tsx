import { resumeOnOpen } from '../../lib/proposalResume'
import { hasPointsToReview, isWrittenWithFaults } from '../../lib/proposalRun'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import toast from 'react-hot-toast'
import {
  Search, X, Loader2, ArrowLeft, ArrowRight,
  Globe, FolderOpen, ArrowLeftRight, Check, ExternalLink,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import { useResearchStore } from '../../store/researchStore'
import { useAuthStore } from '../../store/authStore'
import { useUiStore } from '../../store/uiStore'
import { CREDIT_COSTS } from '../../config/creditCosts'
import { confirmedMethodology, startAutonomousProposal } from '../../lib/startAutonomousProposal'
import { generationSignature, recoverProposalGeneration } from '../../lib/proposalGenerationRecovery'
import { findSimilarPapers, MIN_QUERY_LENGTH, type LiteratureCitation } from '../../api/semanticScholar'
import { CHAPTER_STEPS } from '../../data/proposalOutline'
import { PROPOSAL_LEVEL_TARGETS } from '../../data/proposalLengthBudget'
import type { AcademicLevel, CitationStyle, DocumentMode, GeneratorMode, GenerationPhase, ProjectSection } from '../../types/research'
import { GenerationProgressDialog } from './GenerationProgressDialog'
import { DATA_COLLECTION_OPTIONS } from '../../lib/methodologyOptions'
import { SuggestFromTopic, SuggestedMark } from './SuggestFromTopic'
import type { MethodologySuggestion } from '../../api/research'

// ── Autonomous Proposal + Similar Papers Finder ─────────────────────────────
// Hoisted out of the old "AI Thesis" page (now Thesis Studio, which no longer
// owns proposal creation) so Proposal Studio — the actual home for creating
// Proposal documents — can offer the one-shot autonomous generator and the
// Semantic Scholar lookup as creation-time options, verbatim.

export type SourceType = 'documents' | 'web' | 'hybrid'

export interface ProposalConfig {
  title:            string
  fieldInterest:    string
  academicLevel:    AcademicLevel
  sourceType:       SourceType
  citationStyle:    CitationStyle
  locationEnabled:  boolean
  geographicalArea: string
  studyPopulation:  string
  targetWords:      number
  methodologyType: 'Qualitative' | 'Quantitative' | 'Mixed Methods'
  // Confirmed with the approach. The methodology chapters are framed from it (participants or not), so the proposal
  // is not generated without it.
  dataCollectionApproach: string
  /** A design from "Suggest from my topic" (e.g. "Correlational"); empty when none was suggested or kept. */
  methodologySubType?: string
}

type SuggestedField = 'methodologyType' | 'dataCollection' | 'geographicalArea' | 'studyPopulation'

// The tool always produces a PROPOSAL document via the AGENT (autonomous)
// generator, so those two ResearchProject fields are fixed rather than
// exposed as a choice here.
const PROPOSAL_DOCUMENT_MODE: DocumentMode  = 'PROPOSAL'
const PROPOSAL_GENERATOR_MODE: GeneratorMode = 'AGENT'

// Real chapter count from the shared outline (1.0 through 6.3) — not derived
// from word count, since the proposal template always has this many chapters
// regardless of length.
const PROPOSAL_SECTION_COUNT = CHAPTER_STEPS.length
const WORDS_PER_PAGE = 250
const MINUTES_PER_WORD = 1 / 500

function labelForSectionCode(code: string | null): string {
  if (!code) return ''
  return CHAPTER_STEPS.find(s => s.sectionKey === code)?.label ?? code
}

type ModalTab = 'basic' | 'sources' | 'location' | 'options'
const MODAL_TABS: { key: ModalTab; label: string }[] = [
  { key: 'basic',    label: 'Basic Info' },
  { key: 'sources',  label: 'Sources' },
  { key: 'location', label: 'Location' },
  { key: 'options',  label: 'Options' },
]

const LEVEL_OPTIONS: { value: AcademicLevel; label: string; hint: string }[] = [
  { value: 'UNDERGRADUATE', label: "Undergraduate", hint: "Bachelor's level" },
  { value: 'MASTERS',       label: "Master's",      hint: 'Graduate level' },
  { value: 'PHD',           label: 'PhD',            hint: 'Doctoral level' },
]

const SOURCE_TYPE_OPTIONS: { value: SourceType; label: string; hint: string; icon: React.ElementType }[] = [
  { value: 'web',       label: 'Online Sources', hint: 'Search academic databases',   icon: Globe },
  { value: 'documents', label: 'My Documents',   hint: 'Use your uploaded library',   icon: FolderOpen },
  { value: 'hybrid',    label: 'Hybrid',         hint: 'Best of both sources',        icon: ArrowLeftRight },
]

const CITATION_SELECT_OPTIONS: { value: CitationStyle; label: string }[] = [
  { value: 'apa7',    label: 'APA 7th Edition — American Psychological Association' },
  { value: 'harvard', label: 'Harvard — Cite Them Right' },
  { value: 'mla',     label: 'MLA 9th Edition — Modern Language Association' },
  { value: 'ieee',    label: 'IEEE — Institute of Electrical and Electronics Engineers' },
]

export function AutonomousProposalModal({ onClose, onCreate, initialTitle = '', initialLevel = 'MASTERS', initialCitationStyle = 'apa7' }: {
  onClose:  () => void
  onCreate: (config: ProposalConfig) => Promise<void>
  /** Carried over from the "Start your proposal" dialog so the student does not type the topic twice. */
  initialTitle?: string
  initialLevel?: AcademicLevel
  /** The style shown in that dialog, so that choosing Automated does not change it. */
  initialCitationStyle?: CitationStyle
}) {
  const [tab,              setTab]              = useState<ModalTab>('basic')
  const [title,            setTitle]            = useState(initialTitle)
  const [fieldInterest,    setFieldInterest]    = useState('')
  const [academicLevel,    setAcademicLevel]    = useState<AcademicLevel>(initialLevel)
  const [sourceType,       setSourceType]       = useState<SourceType>('web')
  const [citationStyle,    setCitationStyle]    = useState<CitationStyle>(initialCitationStyle)
  const [locationEnabled,  setLocationEnabled]  = useState(true)
  const [geographicalArea, setGeographicalArea] = useState('')
  const [studyPopulation,  setStudyPopulation]  = useState('')
  // R25: the level's target, not the maximum.
  const targetWords = (PROPOSAL_LEVEL_TARGETS[academicLevel] ?? PROPOSAL_LEVEL_TARGETS.MASTERS).target
  const maxWords = (PROPOSAL_LEVEL_TARGETS[academicLevel] ?? PROPOSAL_LEVEL_TARGETS.MASTERS).max
  const [loading,          setLoading]          = useState(false)
  const [methodologyType, setMethodologyType] = useState<ProposalConfig['methodologyType'] | ''>('')
  const [dataCollectionApproach, setDataCollectionApproach] = useState('')
  const [methodologySubType, setMethodologySubType] = useState('')
  // Fields "Suggest from my topic" filled and the student has not changed since. Typing in one takes its mark off.
  const [suggested, setSuggested] = useState<ReadonlySet<SuggestedField>>(new Set())
  const unmark = (field: SuggestedField) => setSuggested(prev => {
    if (!prev.has(field)) return prev
    const next = new Set(prev); next.delete(field); return next
  })
  // Blank, or still only a suggestion: a field "Suggest again" may fill. What the student chose is never replaced.
  const fillable = (field: SuggestedField, value: string) => value.trim() === '' || suggested.has(field)
  const applySuggestion = (s: MethodologySuggestion) => {
    const marked = new Set<SuggestedField>()
    if (s.methodologyType && fillable('methodologyType', methodologyType)) { setMethodologyType(s.methodologyType); marked.add('methodologyType') }
    if (s.dataCollectionMethod && fillable('dataCollection', dataCollectionApproach)) { setDataCollectionApproach(s.dataCollectionMethod); marked.add('dataCollection') }
    const area = s.geographicalArea && fillable('geographicalArea', geographicalArea) ? s.geographicalArea : null
    const population = s.studyPopulation && fillable('studyPopulation', studyPopulation) ? s.studyPopulation : null
    if (area) { setGeographicalArea(area); marked.add('geographicalArea') }
    if (population) { setStudyPopulation(population); marked.add('studyPopulation') }
    if (area || population) setLocationEnabled(true)
    setMethodologySubType(s.methodologySubType ?? '')
    setSuggested(prev => new Set([...prev, ...marked]))
  }
  const blankUnlessSuggested = (field: SuggestedField, value: string) => (suggested.has(field) ? '' : value.trim())
  // Topic and level already entered in "Start your proposal" are shown as a confirmed summary, not asked for again.
  const [editingBasics,    setEditingBasics]    = useState(initialTitle.trim().length === 0)

  const tabIndex   = MODAL_TABS.findIndex(t => t.key === tab)
  const isLastTab  = tabIndex === MODAL_TABS.length - 1
  const canProceed = title.trim().length > 0 && (!isLastTab || (methodologyType !== '' && dataCollectionApproach !== ''))

  const goNext = () => {
    if (!canProceed || loading) return
    if (isLastTab) {
      handleCreate()
      return
    }
    setTab(MODAL_TABS[tabIndex + 1].key)
  }
  const goPrevious = () => {
    if (tabIndex === 0) return
    setTab(MODAL_TABS[tabIndex - 1].key)
  }

  const handleCreate = async () => {
    if (!canProceed || !methodologyType || !dataCollectionApproach || loading) return
    setLoading(true)
    try {
      await onCreate({
        title:            title.trim(),
        fieldInterest:    fieldInterest.trim(),
        academicLevel,
        sourceType,
        citationStyle,
        locationEnabled,
        geographicalArea: geographicalArea.trim(),
        studyPopulation:  studyPopulation.trim(),
        targetWords,
        methodologyType,
        dataCollectionApproach,
        methodologySubType,
      })
    } catch {
      toast.error('Could not create the research project. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        className="relative bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg p-6 max-h-[calc(100vh-2rem)] overflow-y-auto"
      >
        <button onClick={onClose} className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 transition-colors">
          <X size={16} />
        </button>

        <div className="mb-5">
          <h3 className="text-[17px] font-bold text-slate-900">Autonomous Proposal</h3>
          <p className="text-[13px] text-slate-500 mt-1">Configure your research proposal settings</p>
        </div>

        {/* Tab pills */}
        <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-1 mb-5">
          {MODAL_TABS.map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                'flex-1 px-3 py-1.5 rounded-md text-[12px] font-medium transition-all',
                tab === t.key ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="min-h-[240px]">
          {tab === 'basic' && !editingBasics && (
            <div className="flex flex-col gap-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3" data-testid="carried-over-basics">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Topic</p>
                    <p className="text-[14px] text-slate-800 break-words">{title}</p>
                    <p className="text-[12px] text-slate-600 mt-1">
                      Level: {LEVEL_OPTIONS.find(o => o.value === academicLevel)?.label ?? academicLevel}
                    </p>
                  </div>
                  <button type="button" onClick={() => setEditingBasics(true)} className="shrink-0 text-[12px] font-medium text-[#7c3aed] hover:underline">
                    Change
                  </button>
                </div>
              </div>
              <div>
                <label className="text-[12px] font-semibold text-slate-700 mb-1.5 block">Topic / Keywords (Optional)</label>
                <input
                  value={fieldInterest}
                  onChange={e => setFieldInterest(e.target.value)}
                  placeholder="e.g., healthcare, artificial intelligence, rural medicine"
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] text-slate-800 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition placeholder-slate-400"
                />
              </div>
            </div>
          )}

          {tab === 'basic' && editingBasics && (
            <div className="flex flex-col gap-4">
              <div>
                <label className="text-[12px] font-semibold text-slate-700 mb-1.5 block">Research Title *</label>
                <input
                  autoFocus
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="e.g., Impact of AI on Healthcare Delivery in Rural Areas"
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] text-slate-800 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition placeholder-slate-400"
                />
              </div>
              <div>
                <label className="text-[12px] font-semibold text-slate-700 mb-1.5 block">Topic / Keywords (Optional)</label>
                <input
                  value={fieldInterest}
                  onChange={e => setFieldInterest(e.target.value)}
                  placeholder="e.g., healthcare, artificial intelligence, rural medicine"
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] text-slate-800 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition placeholder-slate-400"
                />
              </div>
              <div>
                <label className="text-[12px] font-semibold text-slate-700 mb-1.5 block">Academic Level</label>
                <div className="grid grid-cols-3 gap-2">
                  {LEVEL_OPTIONS.map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => setAcademicLevel(opt.value)}
                      className={cn(
                        'text-left rounded-xl border px-3 py-2.5 transition-colors',
                        academicLevel === opt.value
                          ? 'border-[#7c3aed] ring-1 ring-[#7c3aed]'
                          : 'border-slate-200 hover:border-slate-300',
                      )}
                    >
                      <p className="text-[12px] font-semibold text-slate-800">{opt.label}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{opt.hint}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'sources' && (
            <div className="flex flex-col gap-5">
              <div>
                <label className="text-[12px] font-semibold text-slate-700 mb-1.5 block">Source Type</label>
                <div className="flex flex-col gap-2">
                  {SOURCE_TYPE_OPTIONS.map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={sourceType === opt.value}
                      onClick={() => setSourceType(opt.value)}
                      className={cn(
                        'flex items-center gap-3 text-left rounded-xl border px-3.5 py-3 transition-colors',
                        sourceType === opt.value
                          ? 'border-[#7c3aed] ring-1 ring-[#7c3aed]'
                          : 'border-slate-200 hover:border-slate-300',
                      )}
                    >
                      <span className="w-9 h-9 shrink-0 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 flex items-center justify-center">
                        <opt.icon size={16} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <p className="text-[12px] font-semibold text-slate-800">{opt.label}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{opt.hint}</p>
                      </span>
                      {sourceType === opt.value && (
                        <span className="w-5 h-5 shrink-0 rounded-full bg-[#7c3aed] text-white flex items-center justify-center">
                          <Check size={12} />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[12px] font-semibold text-slate-700 mb-1.5 block">Citation Style</label>
                <select
                  value={citationStyle}
                  onChange={e => setCitationStyle(e.target.value as CitationStyle)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[13px] text-slate-800 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition bg-white"
                >
                  {CITATION_SELECT_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {tab === 'location' && (
            <div className="flex flex-col gap-4">
              <button
                onClick={() => setLocationEnabled(v => !v)}
                className="w-full flex items-center justify-between gap-4 text-left rounded-xl border border-slate-200 px-3.5 py-3"
              >
                <span>
                  <p className="text-[13px] font-semibold text-slate-800">Location Context</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Include specific geographical area and study population</p>
                </span>
                <span className={cn(
                  'relative w-9 h-5 shrink-0 rounded-full transition-colors',
                  locationEnabled ? 'bg-[#7c3aed]' : 'bg-slate-200',
                )}>
                  <span className={cn(
                    'absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform',
                    locationEnabled && 'translate-x-4',
                  )} />
                </span>
              </button>

              {locationEnabled && (
                <>
                  <div>
                    <label className="text-[12px] font-semibold text-slate-700 mb-1.5 block">Geographical Area{suggested.has('geographicalArea') && <SuggestedMark />}</label>
                    <input
                      value={geographicalArea}
                      onChange={e => { setGeographicalArea(e.target.value); unmark('geographicalArea') }}
                      placeholder="e.g., Mulago Hospital, Kampala, Uganda"
                      className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] text-slate-800 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition placeholder-slate-400"
                    />
                  </div>
                  <div>
                    <label className="text-[12px] font-semibold text-slate-700 mb-1.5 block">Study Population{suggested.has('studyPopulation') && <SuggestedMark />}</label>
                    <input
                      value={studyPopulation}
                      onChange={e => { setStudyPopulation(e.target.value); unmark('studyPopulation') }}
                      placeholder="e.g., Healthcare workers, Patients aged 18-65"
                      className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] text-slate-800 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition placeholder-slate-400"
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'options' && (
            <div className="flex flex-col gap-5">
              <SuggestFromTopic
                request={{
                  title: title.trim(),
                  fieldInterest: fieldInterest.trim(),
                  academicLevel,
                  methodologyType: blankUnlessSuggested('methodologyType', methodologyType),
                  dataCollectionMethod: blankUnlessSuggested('dataCollection', dataCollectionApproach),
                  geographicalArea: locationEnabled ? blankUnlessSuggested('geographicalArea', geographicalArea) : '',
                  studyPopulation: locationEnabled ? blankUnlessSuggested('studyPopulation', studyPopulation) : '',
                }}
                onSuggestion={applySuggestion}
              />
              <div>
                <label htmlFor="autonomous-methodology" className="text-[12px] font-semibold text-slate-700 mb-1.5 block">Research approach *{suggested.has('methodologyType') && <SuggestedMark />}</label>
                <select id="autonomous-methodology" value={methodologyType}
                  onChange={e => { setMethodologyType(e.target.value as ProposalConfig['methodologyType'] | ''); unmark('methodologyType'); setMethodologySubType('') }}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[13px] text-slate-800 bg-white">
                  <option value="">Select your research approach</option>
                  <option value="Qualitative">Qualitative</option>
                  <option value="Quantitative">Quantitative</option>
                  <option value="Mixed Methods">Mixed Methods</option>
                </select>
                <p className="text-[12px] text-slate-500 mt-2">Generating confirms this approach for your proposal. You can refine the design in the research workspace.</p>
              </div>
              <div>
                <label htmlFor="autonomous-data-collection" className="text-[12px] font-semibold text-slate-700 mb-1.5 block">How data will be collected *{suggested.has('dataCollection') && <SuggestedMark />}</label>
                <select id="autonomous-data-collection" value={dataCollectionApproach}
                  onChange={e => { setDataCollectionApproach(e.target.value); unmark('dataCollection') }}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[13px] text-slate-800 bg-white">
                  <option value="">Select how data will be collected</option>
                  {DATA_COLLECTION_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                </select>
                <p className="text-[12px] text-slate-500 mt-2">The methodology chapters are written from this, including whether the study has participants.</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[12px] font-semibold text-slate-700 mb-1">Length</p>
                <p className="text-[12px] text-slate-500 mb-3">The proposal aims for about {targetWords.toLocaleString()} words at this level (never more than {maxWords.toLocaleString()}). The Literature Review and the methodology get the most; short sections such as the objectives and the timeline stay short.</p>
                <div className="grid grid-cols-2 gap-y-2 text-[12px]">
                  <p className="text-slate-500">Words: <span className="font-semibold text-slate-800">about {targetWords.toLocaleString()}</span></p>
                  <p className="text-slate-500">Pages: <span className="font-semibold text-slate-800">~{Math.round(targetWords / WORDS_PER_PAGE)}</span></p>
                  <p className="text-slate-500">Sections: <span className="font-semibold text-slate-800">{PROPOSAL_SECTION_COUNT}</span></p>
                  <p className="text-slate-500">Est. Time: <span className="font-semibold text-slate-800">~{Math.round(targetWords * MINUTES_PER_WORD)} min</span></p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer nav */}
        <div className="flex items-center justify-between pt-5 mt-1 border-t border-slate-100">
          <button
            onClick={goPrevious}
            disabled={tabIndex === 0}
            className="flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-slate-500 hover:text-slate-800 transition-colors disabled:opacity-0"
          >
            <ArrowLeft size={14} /> Previous
          </button>
          <button
            onClick={goNext}
            disabled={loading || !canProceed}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#4c1d95] text-white text-[13px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <ArrowRight size={14} />}
            {isLastTab ? 'Generate Proposal' : 'Next'}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ── Similar Papers Finder ───────────────────────────────────────────────────
// Real Semantic Scholar integration, proxied through HumaniseAI's own
// backend (POST /api/v1/workbench/validate-literature — see
// src/api/semanticScholar.ts) rather than called directly from the browser.

function PaperResultCard({ paper }: { paper: LiteratureCitation }) {
  const [expanded, setExpanded] = useState(false)
  const authorLine = paper.authors.slice(0, 6).join(', ') + (paper.authors.length > 6 ? ', et al.' : '')

  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <p className="text-[14px] font-semibold text-slate-800 leading-snug">{paper.title}</p>
      <p className="text-[12px] text-slate-600 mt-1">
        {authorLine}{paper.year ? ` (${paper.year})` : ''}
      </p>
      {paper.journal && <p className="text-[12px] text-slate-500 italic mt-0.5">{paper.journal}</p>}

      {paper.abstract && (
        <div className="mt-2">
          <p className={cn('text-[12px] text-slate-600 leading-relaxed', !expanded && 'line-clamp-2')}>
            {paper.abstract}
          </p>
          <button
            onClick={() => setExpanded(v => !v)}
            className="text-[12px] font-medium text-[#7c3aed] hover:text-[#4c1d95] transition-colors mt-1"
          >
            {expanded ? 'Show less' : 'Show more'}
          </button>
        </div>
      )}

      <div className="flex items-center flex-wrap gap-x-4 gap-y-1.5 mt-3 pt-3 border-t border-slate-100">
        {paper.doi && <span className="text-[11px] text-slate-400">DOI: {paper.doi}</span>}
        {paper.citationCount !== null && (
          <span className="text-[11px] text-slate-400">{paper.citationCount.toLocaleString()} citations</span>
        )}
        {paper.url && (
          <a
            href={paper.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-[12px] font-medium text-slate-500 hover:text-slate-800 transition-colors"
          >
            <ExternalLink size={12} /> View source
          </a>
        )}
      </div>
    </div>
  )
}

export function SimilarPapersModal({ onClose }: { onClose: () => void }) {
  const [query,   setQuery]   = useState('')
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState<string | null>(null)
  const [results, setResults] = useState<LiteratureCitation[] | null>(null)

  const handleSearch = async () => {
    if (query.trim().length < MIN_QUERY_LENGTH || loading) return
    setLoading(true)
    setError(null)
    try {
      const papers = await findSimilarPapers(query)
      setResults(papers)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed — please try again.')
      setResults(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        className="relative bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col"
      >
        <div className="flex items-start justify-between gap-4 p-6 pb-0">
          <div>
            <h3 className="text-[17px] font-bold text-slate-900">Similar Papers Finder</h3>
            <p className="text-[13px] text-slate-500 mt-1">Find related research using Semantic Scholar</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 transition-colors shrink-0">
            <X size={16} />
          </button>
        </div>

        <div className="p-6">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                autoFocus
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleSearch() }}
                placeholder="Search by title, topic, DOI, or paste a citation"
                className="w-full border border-slate-200 rounded-xl pl-4 pr-9 py-2.5 text-[14px] text-slate-800 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition placeholder-slate-400"
              />
              {query && (
                <button
                  onClick={() => { setQuery(''); setResults(null); setError(null) }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition-colors"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <button
              onClick={handleSearch}
              disabled={loading || query.trim().length < MIN_QUERY_LENGTH}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-[13px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
              Find Similar
            </button>
          </div>
          <p className="text-[11px] text-slate-400 mt-1.5">
            Example: "Malaria in Pregnancy" or "10.4084/MJHID.2013.010" or full citation text
          </p>
        </div>

        <div className="flex-1 overflow-y-auto px-6 pb-2">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-[12px] text-red-600 mb-4">
              {error}
            </div>
          )}
          {!error && results !== null && results.length === 0 && (
            <p className="text-[13px] text-slate-500 text-center py-8">No related papers found — try a different search.</p>
          )}
          <div className="flex flex-col gap-3">
            {results?.map(paper => <PaperResultCard key={paper.paperId} paper={paper} />)}
          </div>
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 shrink-0">
          <p className="text-[11px] text-slate-400">
            Powered by <span className="font-semibold text-slate-500">Semantic Scholar</span>
          </p>
          <button
            onClick={onClose}
            className="px-4 py-2 text-[13px] font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg transition-colors"
          >
            Close
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ── Autonomous generation panel ─────────────────────────────────────────────
// Shown inline on the page (not a modal) while the Agent mode generator works
// through all PROPOSAL_SECTION_COUNT chapters unattended. Unlike a client-side
// loop, this reflects a job running server-side (ProposalGenerationJob) — the
// panel just polls GET .../generation-status, so it shows real progress even
// after a refresh, and Cancel/Close request a real server-side stop rather
// than abandoning an in-browser loop.

export interface GenerationState {
  projectId:    string
  title:        string
  phase:        GenerationPhase
  index:        number
  currentLabel: string
  currentSection?: string | null
  totalCount?: number
  words:        number
  failedCount:  number
  /** Why the run is in this state, in the server's words. */
  reason?:      string | null
  articleView:  boolean
  lastActivity?: string | null
  stalled:      boolean
  /** Epoch ms this run was started from this page; unset when reattached after a refresh. */
  startedAt?:   number
  /** Per-section word target the run was started with. */
  perSectionWords?: number
}

const NO_SECTIONS: ProjectSection[] = []
// Sections carry full section text, so refreshing them is much heavier than the status poll.
const SECTIONS_REFRESH_MS = 6000

/**
 * Proposal Studio's notice for an automatic run found on the list page: one line and a way into
 * the document, where the run is shown live (the full progress dialog is not used there anymore).
 */
export function GenerationBanner({ gen, onOpenDocument, onResume, onCancel, onClose, resuming }: {
  gen:            GenerationState
  onOpenDocument: () => void
  onResume:       () => void
  onCancel:       () => void
  onClose:        () => void
  resuming:       boolean
}) {
  const active = gen.phase === 'Starting' || gen.phase === 'Generating'
  const faults = isWrittenWithFaults({ status: gen.phase, reason: gen.reason })
  const points = hasPointsToReview({ status: gen.phase, reason: gen.reason })
  const [confirmStop, setConfirmStop] = useState(false)
  const total = gen.totalCount ?? PROPOSAL_SECTION_COUNT
  const pct = Math.min(100, Math.round((gen.index / Math.max(1, total)) * 100))
  const headline = active ? (gen.stalled ? 'Waiting for the writing worker' : `Writing ${gen.currentLabel || 'your proposal'}`)
    : faults ? 'Proposal written. Needs attention'
    : gen.phase === 'NeedsReview' ? `Paused at ${gen.currentLabel || 'a section'} for your review`
    : points ? 'Completed, with points to review'
    : gen.phase === 'Completed' ? 'Proposal written'
    : gen.phase === 'Cancelled' ? 'Run stopped' : 'Run stopped by an error'
  return (
    <div role="status" aria-live="polite" className="rounded-2xl border border-slate-200 bg-white shadow-sm px-5 py-3.5 flex flex-wrap items-center gap-x-4 gap-y-2">
      {active ? <Loader2 size={16} className="animate-spin text-[#7c3aed] shrink-0" aria-hidden />
        : <span aria-hidden className={cn('w-2 h-2 rounded-full shrink-0', gen.phase === 'Completed' && !points ? 'bg-emerald-500' : 'bg-amber-500')} />}
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-[13px] font-semibold text-slate-800 truncate">{headline}</p>
        <p className="text-[12px] text-slate-500 truncate">{gen.title} · {gen.index} of {total} sections · {gen.words.toLocaleString()} words</p>
        {points && <p className="text-[12px] text-amber-800">{gen.reason}</p>}
        {faults && <p className="text-[12px] text-amber-800">{gen.reason!.replace('Needs attention: t', 'T')}</p>}
        <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 overflow-hidden">
          <div className="h-full bg-[#7c3aed] transition-all duration-500" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button type="button" onClick={onOpenDocument} className="rounded-full bg-[#7c3aed] px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-[#6d28d9]">
          {active ? 'Watch it write' : 'Open document'}
        </button>
        {!active && gen.phase !== 'Completed' && !faults && (
          <button type="button" onClick={onResume} disabled={resuming} className="rounded-full border border-slate-300 px-4 py-1.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            {resuming ? 'Resuming…' : 'Resume'}
          </button>
        )}
        {active && (confirmStop ? (
          <button type="button" onClick={() => { setConfirmStop(false); onCancel() }} className="rounded-full border border-red-300 px-4 py-1.5 text-[13px] font-semibold text-red-700 hover:bg-red-50">Stop the run?</button>
        ) : (
          <button type="button" onClick={() => setConfirmStop(true)} className="rounded-full border border-slate-300 px-4 py-1.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50">Stop</button>
        ))}
        <button type="button" onClick={onClose} aria-label="Hide" className="rounded-md p-1.5 text-slate-400 hover:text-slate-600"><X size={15} /></button>
      </div>
    </div>
  )
}

export function GenerationPanel({ gen, onToggleArticleView, onCancel, onClose, onOpenDocument, onResume, resuming }: {
  gen:                 GenerationState
  onToggleArticleView: () => void
  onCancel:            () => void
  onClose:             () => void
  onOpenDocument:      () => void
  onResume:            () => void
  resuming:            boolean
}) {
  const sections     = useResearchStore(s => s.sections[gen.projectId]) ?? NO_SECTIONS
  const loadSections = useResearchStore(s => s.loadSections)
  const storedTarget = useResearchStore(s => s.projects.find(p => p.id === gen.projectId)?.sectionContent?.targetSectionWordCount)
  const active       = gen.phase === 'Starting' || gen.phase === 'Generating'

  // The status poll only reports counts; which sections are finished (and their real word counts)
  // comes from the sections themselves, so keep them fresh while the run is going and once more
  // when it ends.
  useEffect(() => {
    const refresh = () => { loadSections(gen.projectId).catch(() => {}) }
    refresh()
    if (!active) return
    const id = window.setInterval(refresh, SECTIONS_REFRESH_MS)
    return () => window.clearInterval(id)
  }, [gen.projectId, active, gen.index, loadSections])

  const parsedStored = Number.parseInt(String(storedTarget ?? ''), 10)
  const targetWords  = gen.perSectionWords ?? (Number.isFinite(parsedStored) && parsedStored > 0 ? parsedStored : 500)

  return (
    <GenerationProgressDialog
      title={gen.title}
      phase={gen.phase}
      reason={gen.reason}
      completedCount={gen.index}
      totalCount={gen.totalCount ?? PROPOSAL_SECTION_COUNT}
      currentSection={gen.currentSection}
      wordsWritten={gen.words}
      failedCount={gen.failedCount}
      stalled={gen.stalled}
      lastActivity={gen.lastActivity}
      projectId={gen.projectId}
      targetWords={targetWords}
      startedAt={gen.startedAt ?? null}
      steps={CHAPTER_STEPS}
      sections={sections}
      articleView={gen.articleView}
      onToggleArticleView={onToggleArticleView}
      onStop={onCancel}
      onDone={onClose}
      onOpenDocument={onOpenDocument}
      onResume={onResume}
      resuming={resuming}
    />
  )
}

// ── Shared flow hook ─────────────────────────────────────────────────────────
// Wraps state/effects for the Autonomous Proposal creation + progress-polling
// flow, so a consuming page (Proposal Studio) just needs to render the modal/
// panel components above wired to the values returned here.

// The backend's ProposalGenerationJob has no notion of "the user has seen and
// dismissed this outcome" — Error/Cancelled jobs sit at completedCount <
// totalCount forever, even after the student finishes the rest of the
// document by hand in the editor. Without this, the reattach effect below
// would keep resurrecting the same stale banner on every remount (nav away
// and back, refresh, etc.) since nothing server-side ever changes. Keyed on
// the exact status+count signature so a job that later actually resumes
// progress (new count) still surfaces normally.
const DISMISSED_STORAGE_KEY = 'humaniser:dismissedProposalGenerations'

function readDismissedSignature(projectId: string): string | null {
  try {
    const raw = window.localStorage.getItem(DISMISSED_STORAGE_KEY)
    if (!raw) return null
    return (JSON.parse(raw) as Record<string, string>)[projectId] ?? null
  } catch {
    return null
  }
}

function writeDismissedSignature(projectId: string, signature: string) {
  try {
    const raw = window.localStorage.getItem(DISMISSED_STORAGE_KEY)
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {}
    map[projectId] = signature
    window.localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Best-effort — worst case the banner can resurface once more.
  }
}

/** The workspace's Document view, where an automatic run is watched as it writes. */
const documentViewUrl = (projectId: string) => `/app/research-agent/${projectId}?view=document`

export function useAutonomousProposalFlow() {
  const navigate      = useNavigate()
  const researchStore = useResearchStore()
  const user          = useAuthStore((s) => s.user)

  const [showCreateModal, setShowCreateModal]   = useState(false)
  const [showSimilarModal, setShowSimilarModal] = useState(false)
  const [gen, setGen] = useState<GenerationState | null>(null)
  const [resuming, setResuming] = useState(false)
  const resumePending = useRef(false)
  // Where the run was paused when the student pressed Resume, so a pause on the same section can be explained.
  const resumeCheck = useRef<{ projectId: string; section: string | null | undefined; completed: number } | null>(null)
  const explicitOpenRevision = useRef(0)
  const [pollRevision, setPollRevision] = useState(0)

  // Tracks the last time completedCount/currentSection/wordsWritten actually changed, so the
  // poll below can tell "still working" apart from "the job died mid-chapter and nothing will
  // ever move again" (e.g. the server process restarted while awaiting Claude). Ref, not state —
  // it's bookkeeping the poll uses to derive `gen.stalled`, not something that itself renders.
  const progressRef = useRef<{ projectId: string; key: string; since: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    const recoveryRevision = explicitOpenRevision.current
    // Reattach to an already-running generation on mount — e.g. the tab was
    // refreshed, or the user navigated away and back. Generation itself is a
    // Hangfire job (ProposalGenerationJob) driven entirely server-side, so it
    // kept running the whole time; only the panel needs to catch back up.
    // Agent-mode proposals are the only ones that ever have a generation job
    // running. Search all candidates so a newer draft cannot hide an older job.
    researchStore.loadProjects().then(() => {
      return recoverProposalGeneration(useResearchStore.getState().projects, researchStore.getGenerationStatus, readDismissedSignature).then(recovered => {
        if (cancelled || explicitOpenRevision.current !== recoveryRevision || !recovered) return
        const { project: candidate, status } = recovered
        if (status) {
          progressRef.current = {
            projectId: candidate.id,
            key:       `${status.completedCount}|${status.currentSection}|${status.wordsWritten}`,
            since:     Date.now(),
          }
          setGen(current => current ?? ({
            projectId:    candidate.id,
            title:        candidate.title,
            lastActivity: status.heartbeatAt && Date.now() - Date.parse(status.heartbeatAt) > 120_000
            ? 'Worker heartbeat overdue' : status.lastActivity,
          phase:        status.status,
            index:        status.completedCount,
            currentLabel: labelForSectionCode(status.currentSection),
            currentSection: status.currentSection,
            totalCount: status.totalCount,
            words:        status.wordsWritten,
            failedCount:  status.failedCount,
            reason:       status.reason,
            articleView:  false,
            stalled:      false,
          }))
        }
      })
    }).catch(() => {})
    return () => { cancelled = true }
  }, [])

  // Polls GET .../generation-status while a run is in flight — the job is a
  // Hangfire job (ProposalGenerationJob), not a loop in this component, so
  // this is the only way the UI learns about progress. Keyed on projectId
  // only (not phase) so a terminal status doesn't retrigger the effect —
  // poll() decides for itself, from the freshest response, whether to
  // schedule another round.
  useEffect(() => {
    if (!gen) return
    const projectId = gen.projectId
    let cancelled = false
    let timer: number | null = null
    let consecutiveFailures = 0

    // Stuck-job threshold — well under the backend's own stale-generation reconciliation
    // window (5 min sweep interval, 10 min staleness — see
    // HangfireJobs.ReconcileStaleProposalGenerationsAsync), so the panel tells the student
    // sooner that something looks wrong instead of leaving them staring at a silent spinner
    // for up to 15 minutes before the server itself gives up on a dead job.
    const STALL_MS = 3 * 60_000

    const poll = async () => {
      try {
        const status = await researchStore.getGenerationStatus(projectId)
        if (cancelled) return
        consecutiveFailures = 0

        const key = `${status.completedCount}|${status.currentSection}|${status.wordsWritten}|${status.lastActivity ?? ''}`
        const now = Date.now()
        if (!progressRef.current || progressRef.current.projectId !== projectId || progressRef.current.key !== key) {
          progressRef.current = { projectId, key, since: now }
        }
        const stalled =
          (status.status === 'Starting' || status.status === 'Generating') &&
          now - progressRef.current.since > STALL_MS

        setGen(g => (g && g.projectId === projectId) ? {
          ...g,
          startedAt: status.runStartedAt && Number.isFinite(Date.parse(status.runStartedAt)) ? Date.parse(status.runStartedAt) : g.startedAt,
          lastActivity: status.heartbeatAt && now - Date.parse(status.heartbeatAt) > 120_000
            ? 'Worker heartbeat overdue' : status.lastActivity,
          phase:        status.status,
          index:        status.completedCount,
          currentLabel: labelForSectionCode(status.currentSection),
          currentSection: status.currentSection,
          totalCount: status.totalCount,
          words:        status.wordsWritten,
          failedCount:  status.failedCount,
          reason:       status.reason,
          stalled,
        } : g)

        if (status.status === 'Starting' || status.status === 'Generating') {
          timer = window.setTimeout(poll, 2500)
        } else {
          // Resume re-checks the paused section; if it pauses on the same one again, its review items are
          // still open (for example citations that fail the integrity check) and Resume cannot clear them.
          const before = resumeCheck.current
          resumeCheck.current = null
          if (before && before.projectId === projectId && status.status === 'NeedsReview'
              && status.currentSection === before.section && status.completedCount <= before.completed) {
            toast.error(`${labelForSectionCode(status.currentSection)} is still waiting for your review. It has citation or evidence issues that Resume cannot fix. Choose "Review in workspace", fix or remove the flagged citations (or approve the section), then resume.`, { duration: 12000 })
          }
          researchStore.loadProjects().catch(() => {})
        }
      } catch {
        consecutiveFailures++
        if (!cancelled && consecutiveFailures < 3) {
          timer = window.setTimeout(poll, 5000)
        } else if (!cancelled) {
          // Stop an unhealthy endpoint from being polled forever. A page refresh or a new
          // generation action can reattach after the backend has recovered.
          setGen(g => (g && g.projectId === projectId) ? { ...g, phase: 'Error', stalled: true } : g)
        }
      }
    }

    poll()
    return () => { cancelled = true; if (timer) window.clearTimeout(timer) }
  }, [gen?.projectId, pollRevision])

  // A generation in flight is tracked by one `gen` state slot — starting a
  // second one while the first is running would reassign `gen` to the new
  // project and lose the UI's only pointer to the first (still running
  // server-side, since it's a real background job, but with no panel left
  // watching it). Block re-entry instead of losing track of it.
  const isGenerating = gen !== null && (gen.phase === 'Starting' || gen.phase === 'Generating')

  const handleCreate = async (config: ProposalConfig) => {
    if (user && user.plan !== 'Unlimited' && user.creditsLimit - user.creditsUsed < CREDIT_COSTS.proposalSectionGeneration) {
      useUiStore.getState().openCreditLimitModal({
        used: user.creditsUsed,
        limit: user.creditsLimit,
        resetDate: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).toISOString(),
      })
      return
    }

    // Topic, level and citation style go in the create call itself (the server stores them; it accepts a topic of
    // up to 500 characters). The fields CreateProjectRequest does not take are still synced below.
    const project = await researchStore.createProject({
      generatorMode: PROPOSAL_GENERATOR_MODE,
      documentMode:  PROPOSAL_DOCUMENT_MODE,
      title:         config.title,
      ...(config.title.length <= 500
        ? { topic: config.title, academicLevel: config.academicLevel, citationStyle: config.citationStyle }
        : {}),
    })
    researchStore.updateProject(project.id, {
      fieldInterest: config.fieldInterest,
      academicLevel: config.academicLevel,
      citationStyle: config.citationStyle,
      methodologyType: config.methodologyType,
      ...(config.methodologySubType ? { methodologySubType: config.methodologySubType } : {}),
      studyLocation: config.locationEnabled ? config.geographicalArea : '',
      studyPopulation: config.locationEnabled ? config.studyPopulation : '',
      gatherMode: config.sourceType,
    })

    // These all reuse the exact sectionContent keys ResearchAgentPage's own
    // steps already read/write (LiteratureStep's `mode`, LocationStep's
    // location-* fields, and per-section generation's word-count default) —
    // so the modal's choices genuinely land in the workspace instead of
    // being asked for twice or silently discarded.
    const perSectionWords = Math.max(150, Math.round(config.targetWords / PROPOSAL_SECTION_COUNT))
    researchStore.setContent(project.id, 'sourceTypePreference', config.sourceType)
    researchStore.setContent(project.id, 'location-enabled', config.locationEnabled ? 'true' : 'false')
    researchStore.setContent(project.id, 'location', config.locationEnabled ? config.geographicalArea : '')
    researchStore.setContent(project.id, 'location-population', config.locationEnabled ? config.studyPopulation : '')
    researchStore.setContent(project.id, 'targetSectionWordCount', String(perSectionWords))

    progressRef.current = { projectId: project.id, key: '0||0', since: Date.now() }

    try {
      // Local mutations above (updateProject/setContent) only touch client
      // state — the backend job only knows the fieldInterest/academicLevel/
      // citationStyle/sectionContent set here once syncProject actually
      // pushes them, so this must happen before starting the job.
      await researchStore.syncProject(project.id)
      await startAutonomousProposal(project.id, confirmedMethodology(config), perSectionWords)
      setShowCreateModal(false)
      // Enqueues ProposalGenerationJob server-side (Hangfire) and returns immediately. The student
      // watches it in the document itself: the workspace's Document view streams each section in
      // place and shows the run in its Agent panel (stop, pause for review, resume).
      navigate(documentViewUrl(project.id))
    } catch (error) {
      setShowCreateModal(false)
      setGen({ projectId: project.id, title: config.title, phase: 'Error', index: 0, currentLabel: '', words: 0, failedCount: 0, articleView: false, stalled: false })
      const apiError = error as { response?: { data?: { message?: string } }; message?: string }
      toast.error(apiError.response?.data?.message || apiError.message || 'Could not start generation. Open the research workspace to review your setup.')
    }
  }

  const openCreateModal = () => {
    if (isGenerating) {
      toast.error('A proposal is already generating — cancel or wait for it to finish first.')
      return
    }
    setShowCreateModal(true)
  }

  const onResumeGeneration = async () => {
    if (!gen || resumePending.current) return
    resumePending.current = true
    setResuming(true)
    const projectId = gen.projectId
    resumeCheck.current = { projectId, section: gen.currentSection, completed: gen.index }
    try {
      await researchStore.loadProject(projectId)
      const stored = useResearchStore.getState().projects.find(p => p.id === projectId)?.sectionContent?.targetSectionWordCount
      const parsed = Number.parseInt(String(stored ?? ''), 10)
      const target = gen.perSectionWords ?? (Number.isFinite(parsed) && parsed > 0 ? parsed : 500)
      const status = await researchStore.generateAutonomous(projectId, target)
      progressRef.current = { projectId, key: `${status.completedCount}|${status.currentSection}|${status.wordsWritten}`, since: Date.now() }
      setGen(g => g?.projectId === projectId ? { ...g, phase: status.status, index: status.completedCount, currentSection: status.currentSection, currentLabel: labelForSectionCode(status.currentSection), totalCount: status.totalCount, words: status.wordsWritten, failedCount: status.failedCount, reason: status.reason, stalled: false, articleView: false, startedAt: Date.now(), perSectionWords: target } : g)
      setPollRevision(v => v + 1)
      // Watch the resumed run where it writes: in the document.
      navigate(documentViewUrl(projectId))
    } catch (error) {
      const apiError = error as { response?: { data?: { message?: string } }; message?: string }
      toast.error(apiError.response?.data?.message || apiError.message || 'Could not resume generation. Try again.')
    } finally {
      resumePending.current = false
      setResuming(false)
    }
  }

  const onOpenAutonomousProposal = async (projectId: string) => {
    if (resumePending.current) return
    resumePending.current = true
    explicitOpenRevision.current += 1
    setResuming(true)
    try {
      await researchStore.loadProject(projectId)
      const project = useResearchStore.getState().projects.find(p => p.id === projectId)
      if (!project) return
      const parsed = Number.parseInt(project.sectionContent?.targetSectionWordCount ?? '', 10)
      const target = Number.isFinite(parsed) && parsed > 0 ? parsed : 500
      const status = await resumeOnOpen(projectId, target, useResearchStore.getState())
      if (status.status === 'NotStarted' || (status.status === 'Completed' && status.completedCount >= status.totalCount && !status.failedCount)) {
        navigate(`/app/research-agent/${projectId}${status.status === 'Completed' ? '?section=1.0' : ''}`)
        return
      }
      // Running or paused: open the document, where the run is shown live.
      navigate(documentViewUrl(projectId))
    } catch (error) {
      const apiError = error as { response?: { data?: { message?: string } }; message?: string }
      toast.error(apiError.response?.data?.message || apiError.message || 'Generation could not resume. Review the proposal workspace.')
      navigate(`/app/research-agent/${projectId}`)
    } finally {
      resumePending.current = false
      setResuming(false)
    }
  }

  const onToggleArticleView = () => setGen(g => g ? { ...g, articleView: !g.articleView } : g)
  const onCancelGeneration  = () => { if (gen) researchStore.cancelGeneration(gen.projectId).catch(() => {}) }
  const onCloseGeneration   = () => {
    if (!gen) return
    if (gen.phase === 'NeedsReview') {
      setGen(null)
      return
    }
    // Closing the view does not stop the worker; only the explicit Stop action cancels.
    writeDismissedSignature(gen.projectId, generationSignature({ status: gen.phase, completedCount: gen.index }))
    setGen(null)
  }
  const onOpenGeneratedDocument = () => {
    if (!gen) return
    if (gen.phase === 'Completed' && gen.index >= (gen.totalCount ?? PROPOSAL_SECTION_COUNT) && !gen.failedCount) {
      navigate(`/app/research-agent/${gen.projectId}?section=1.0`)
      return
    }
    navigate(documentViewUrl(gen.projectId))
  }

  return {
    gen,
    showCreateModal, setShowCreateModal, openCreateModal,
    showSimilarModal, setShowSimilarModal,
    isGenerating,
    handleCreate,
    onToggleArticleView,
    onCancelGeneration,
    onCloseGeneration,
    onOpenGeneratedDocument,
    onResumeGeneration, onOpenAutonomousProposal, resuming,
  }
}
