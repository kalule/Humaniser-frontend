import type {
  ClaimCheckSummary, EvidenceAppraisal, EvidenceMatrixRow, QualityReviewSummary, EvidenceProject, EvidenceProjectStatus, EvidenceStage, EvidenceStageName, ReportBlock, ReportFinding, ResearchPlanContent,
  VerificationStatus,
} from '../api/evidenceEngine'

// What the Deep Research project page shows, worked out from what the server sent. No network, no React:
// every rule here is covered by evidenceEngineView.test.ts.

export const STAGE_ORDER: EvidenceStageName[] = ['Plan', 'Strategy', 'Retrieval', 'Resolve', 'Screening', 'Expansion', 'FullText', 'Extraction', 'Appraisal']

/** The stages that follow an approved matrix. Shown only once the project has reached them. */
export const REPORT_STAGE_ORDER: EvidenceStageName[] = ['Synthesis', 'GapTest', 'Outline', 'Writing', 'Validation', 'QualityReview']

export const STAGE_LABEL: Record<EvidenceStageName, string> = {
  Plan: 'Plan the investigation',
  Strategy: 'Design the search',
  Retrieval: 'Search the databases',
  Resolve: 'Check records and remove duplicates',
  Screening: 'Screen titles and abstracts',
  Expansion: 'Widen the search',
  FullText: 'Find open-access full text',
  Extraction: 'Extract evidence',
  Appraisal: 'Appraise each study for risk of bias',
  Synthesis: 'Find themes in the evidence',
  GapTest: 'Search for studies that would close each gap',
  Outline: 'Outline the report',
  Writing: 'Write the sections',
  Validation: 'Check the report',
  QualityReview: 'Mark the report against the rubric and repair it',
}

/** What one stage counts, for "12 of 40 searches". */
export const STAGE_UNIT: Record<EvidenceStageName, [one: string, many: string]> = {
  Plan: ['plan', 'plans'],
  Strategy: ['strategy', 'strategies'],
  Retrieval: ['search', 'searches'],
  Resolve: ['record', 'records'],
  Screening: ['record', 'records'],
  Expansion: ['step', 'steps'],
  FullText: ['paper', 'papers'],
  Extraction: ['paper', 'papers'],
  Appraisal: ['study', 'studies'],
  Synthesis: ['step', 'steps'],
  GapTest: ['gap', 'gaps'],
  Outline: ['outline', 'outlines'],
  Writing: ['section', 'sections'],
  Validation: ['check', 'checks'],
  QualityReview: ['step', 'steps'],
}

const WORKING: ReadonlySet<EvidenceProjectStatus> = new Set([
  'Created', 'Planning', 'Searching', 'Resolving', 'Screening', 'Expanding', 'RetrievingFullText', 'Extracting', 'Appraising',
  'Synthesising', 'TestingGaps', 'Outlining', 'Writing', 'Validating', 'Reviewing',
])

/** A worker should be running: the page keeps polling. */
export const isWorking = (status: EvidenceProjectStatus) => WORKING.has(status)
/** The worker paused the project because the user could not cover the rest of its budget in Research Points (the server's activity text). */
export const pausedForPoints = (project: Pick<EvidenceProject, 'status' | 'activity' | 'error'>) =>
  project.status === 'Paused' && project.activity === 'Paused: not enough Research Points' && !!project.error
export const isFinished = (status: EvidenceProjectStatus) =>
  status === 'MatrixApproved' || status === 'Cancelled' || status === 'Failed' || status === 'ReportReady' || status === 'ReportBlocked'
/** The report has been assembled and can be read and downloaded. */
export const hasReport = (project: EvidenceProject) =>
  project.status === 'ReportReady' || project.status === 'ReportBlocked'
  || project.stages.some(s => s.stage === 'Validation' && s.status === 'Completed')
/** The project is past the matrix and on its way to a report. */
export const inReportStages = (project: EvidenceProject) =>
  REPORT_STAGE_ORDER.some(name => project.stages.some(s => s.stage === name))
  || ['Synthesising', 'TestingGaps', 'Outlining', 'Writing', 'Validating', 'Reviewing', 'ReportReady', 'ReportBlocked'].includes(project.status)
/** The evidence matrix exists once extraction has finished at least once. */
export const hasMatrix = (project: EvidenceProject) =>
  project.status === 'AwaitingMatrixApproval' || project.status === 'MatrixApproved'
  || project.stages.some(s => s.stage === 'Extraction') || inReportStages(project)

export function statusLabel(status: EvidenceProjectStatus): string {
  switch (status) {
    case 'Created': return 'Starting'
    case 'Planning': return 'Planning'
    case 'AwaitingPlanApproval': return 'Waiting for you: approve the plan'
    case 'Searching': return 'Searching'
    case 'Resolving': return 'Checking records'
    case 'Screening': return 'Screening'
    case 'Expanding': return 'Widening the search'
    case 'RetrievingFullText': return 'Finding full text'
    case 'Extracting': return 'Extracting evidence'
    case 'Appraising': return 'Appraising the studies'
    case 'AwaitingMatrixApproval': return 'Waiting for you: review the evidence'
    case 'MatrixApproved': return 'Evidence approved'
    case 'Synthesising': return 'Finding themes'
    case 'TestingGaps': return 'Testing the research gaps'
    case 'Outlining': return 'Outlining the report'
    case 'Writing': return 'Writing the report'
    case 'Validating': return 'Checking the report'
    case 'Reviewing': return 'Marking the report'
    case 'ReportReady': return 'Report ready'
    case 'ReportBlocked': return 'Report needs review'
    case 'Paused': return 'Paused'
    case 'Cancelled': return 'Cancelled'
    case 'Failed': return 'Stopped on an error'
    case 'BudgetExceeded': return 'Stopped: budget spent'
  }
}

export type StageState = 'done' | 'running' | 'stopped' | 'failed' | 'waiting'

export interface TimelineStage {
  /** Unique per line: the stage name, or "Resolve#2" and "Screening#2" for the round after the search was widened. */
  key: string
  stage: EvidenceStageName
  label: string
  state: StageState
  /** Seconds across every attempt of the stage. */
  elapsedSeconds: number
  remainingSeconds: number | null
  itemsDone: number
  itemsTotal: number
  cacheHits: number
  costUsd: number
  attempts: number
  error: string | null
}

const SECOND_ROUND_LABEL: Partial<Record<EvidenceStageName, string>> = {
  Resolve: 'Check the new records',
  Screening: 'Screen the new records',
}

/**
 * One line per stage in pipeline order. A stage can have several runs (a pause, a failure, a restart after
 * the worker died): the last run decides the state and the counts, and time and cost are summed over all of them.
 * Runs come in the order they started. Resolve and Screening runs after the search was widened are the second
 * round, over the new records only, and get lines of their own after "Widen the search" once they have started.
 */
export function timeline(stages: EvidenceStage[], withReport = stages.some(s => REPORT_STAGE_ORDER.includes(s.stage))): TimelineStage[] {
  const widenedAt = stages.findIndex(s => s.stage === 'Expansion')
  const secondRound = (i: number) => widenedAt >= 0 && i > widenedAt
  const lines: { key: string; name: EvidenceStageName; round: 1 | 2 }[] = []
  // Gap testing can be switched off on the server: a project that went on to the outline without it gets no line for it.
  const gapTestSkipped = !stages.some(s => s.stage === 'GapTest') && stages.some(s => ['Outline', 'Writing', 'Validation'].includes(s.stage))
  // Appraisal and the examiner's review can be switched off too, and projects from before R5 never ran them: a stage that did not
  // follow its predecessor's completed run gets no line.
  const finished = (name: EvidenceStageName) => stages.some(s => s.stage === name && s.status === 'Completed')
  const appraisalSkipped = !stages.some(s => s.stage === 'Appraisal') && finished('Extraction')
  const reviewSkipped = !stages.some(s => s.stage === 'QualityReview') && finished('Validation')
  for (const name of [...STAGE_ORDER, ...(withReport ? REPORT_STAGE_ORDER : [])]) {
    if (name === 'GapTest' && gapTestSkipped) continue
    if (name === 'Appraisal' && appraisalSkipped) continue
    if (name === 'QualityReview' && reviewSkipped) continue
    lines.push({ key: name, name, round: 1 })
    if (name === 'Expansion')
      for (const again of ['Resolve', 'Screening'] as EvidenceStageName[])
        if (stages.some((s, i) => s.stage === again && secondRound(i))) lines.push({ key: `${again}#2`, name: again, round: 2 })
  }
  return lines.map(({ key, name, round }) => {
    const runs = stages.filter((s, i) => s.stage === name && (name !== 'Resolve' && name !== 'Screening' || secondRound(i) === (round === 2)))
    const last = runs[runs.length - 1]
    const state: StageState = !last ? 'waiting'
      : last.status === 'Completed' ? 'done'
      : last.status === 'Running' ? 'running'
      : last.status === 'Failed' ? 'failed' : 'stopped'
    return {
      key, stage: name, label: round === 2 ? SECOND_ROUND_LABEL[name] ?? STAGE_LABEL[name] : STAGE_LABEL[name], state,
      elapsedSeconds: runs.reduce((sum, r) => sum + r.elapsedSeconds, 0),
      remainingSeconds: state === 'running' ? last.estimatedRemainingSeconds : null,
      itemsDone: last?.itemsDone ?? 0, itemsTotal: last?.itemsTotal ?? 0,
      cacheHits: runs.reduce((sum, r) => sum + r.cacheHits, 0),
      costUsd: runs.reduce((sum, r) => sum + r.costUsd, 0),
      attempts: runs.length,
      error: last?.error && state === 'failed' ? last.error : null,
    }
  })
}

/** "12 of 40 searches", or nothing for a stage that counts a single item. */
export function stageProgress(stage: TimelineStage): string | null {
  if (stage.itemsTotal <= 1) return null
  const [one, many] = STAGE_UNIT[stage.stage]
  return `${stage.itemsDone} of ${stage.itemsTotal} ${stage.itemsTotal === 1 ? one : many}`
}

/** 42 → "42 s", 95 → "1 min 35 s", 3720 → "1 h 2 min". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  if (s < 60) return `${s} s`
  const minutes = Math.floor(s / 60)
  if (minutes < 60) return s % 60 === 0 ? `${minutes} min` : `${minutes} min ${s % 60} s`
  return minutes % 60 === 0 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

/** An estimate is rounded so it does not look more exact than it is. */
export function formatRemaining(seconds: number | null): string | null {
  if (seconds == null) return null
  if (seconds < 45) return 'under a minute left'
  return `about ${Math.max(1, Math.round(seconds / 60))} min left`
}

export const formatUsd = (value: number) => value < 0.01 && value > 0 ? '< $0.01' : `$${value.toFixed(2)}`

export function budgetShare(project: EvidenceProject): number {
  const cost = project.budget.budgetCostUsd > 0 ? project.budget.spentCostUsd / project.budget.budgetCostUsd : 0
  const tokens = project.budget.budgetTokens > 0 ? project.budget.spentTokens / project.budget.budgetTokens : 0
  return Math.min(1, Math.max(cost, tokens))
}

// ── Evidence matrix ─────────────────────────────────────────────────────────────────────────────────

export const VERIFICATION_LABEL: Record<VerificationStatus, string> = {
  FullTextVerified: 'Checked against the full text',
  AbstractVerified: 'Checked against the abstract only',
  MetadataVerified: 'Record verified, nothing extracted',
  Unverified: 'Not verified',
}

const PUBLICATION_TYPE_LABEL: Record<string, string> = {
  JournalArticle: 'Journal article', Review: 'Review article', Preprint: 'Preprint', Thesis: 'Thesis',
  ConferencePaper: 'Conference paper', ConferenceAbstract: 'Conference abstract', BookChapter: 'Book chapter', Book: 'Book',
  Report: 'Report', RepositoryDeposit: 'Repository deposit', RegistryEntry: 'Registry entry', Dataset: 'Dataset', Other: 'Other',
}
export const publicationTypeLabel = (type: string) => PUBLICATION_TYPE_LABEL[type] ?? type

export const DIRECTNESS_HELP: Record<string, string> = {
  Direct: 'On the topic, in the same population and setting',
  Indirect: 'On the topic, in a different population or setting',
  Contextual: 'Theory, instruments, reviews and background',
  Adjacent: 'A neighbouring topic',
}

export type DesignGroup =
  | 'Review or meta-analysis' | 'Experimental' | 'Quasi-experimental' | 'Longitudinal' | 'Cross-sectional or survey'
  | 'Qualitative' | 'Mixed methods' | 'Other' | 'Not reported'

/**
 * Groups the design a paper reports, for the matrix filter. It reads only the extracted design text; a paper
 * with none is "Not reported", never guessed from its title.
 */
export function designGroup(design: string | null | undefined): DesignGroup {
  const d = (design ?? '').toLowerCase()
  if (!d.trim()) return 'Not reported'
  if (/meta-?analy|systematic review|scoping review|literature review|narrative review/.test(d)) return 'Review or meta-analysis'
  if (/mixed[- ]method/.test(d)) return 'Mixed methods'
  if (/quasi-?experiment|non-?randomi[sz]ed|difference-in-difference|regression discontinuity|natural experiment/.test(d)) return 'Quasi-experimental'
  if (/randomi[sz]ed|\brct\b|experiment|controlled trial/.test(d)) return 'Experimental'
  if (/longitudinal|cohort|panel|follow-?up|time series/.test(d)) return 'Longitudinal'
  if (/cross-?sectional|survey|questionnaire|correlational/.test(d)) return 'Cross-sectional or survey'
  if (/qualitative|interview|focus group|ethnograph|case study|thematic|phenomenolog|grounded theory/.test(d)) return 'Qualitative'
  return 'Other'
}

export interface MatrixFilters {
  design: string
  directness: string
  verification: string
  riskOfBias: string
  venueType: string
  /** Show papers the user removed (greyed), so they can be put back. */
  showRemoved: boolean
}

export const NO_FILTERS: MatrixFilters = { design: '', directness: '', verification: '', riskOfBias: '', venueType: '', showRemoved: true }

export function filterRows(rows: EvidenceMatrixRow[], f: MatrixFilters): EvidenceMatrixRow[] {
  return rows.filter(r =>
    (f.showRemoved || !r.excludedByUser)
    && (!f.design || designGroup(r.design) === f.design)
    && (!f.directness || r.directness === f.directness)
    && (!f.verification || r.verificationStatus === f.verification)
    && (!f.riskOfBias || r.riskOfBias === f.riskOfBias)
    && (!f.venueType || r.publicationType === f.venueType))
}

/** The values present in these rows, so a filter never offers an option that matches nothing. */
export function filterOptions(rows: EvidenceMatrixRow[]) {
  const distinct = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b))
  return {
    design: distinct(rows.map(r => designGroup(r.design))),
    directness: ['Direct', 'Indirect', 'Contextual', 'Adjacent'].filter(d => rows.some(r => r.directness === d)),
    verification: (['FullTextVerified', 'AbstractVerified', 'MetadataVerified', 'Unverified'] as VerificationStatus[])
      .filter(v => rows.some(r => r.verificationStatus === v)),
    riskOfBias: distinct(rows.map(r => r.riskOfBias)),
    venueType: distinct(rows.map(r => r.publicationType)),
  }
}

/** "Fixture, Other & Third" → first author et al. for a table cell. */
export function authorShort(authors: string[]): string {
  if (authors.length === 0) return 'No author listed'
  const family = (name: string) => {
    const n = name.trim()
    const comma = n.indexOf(',')
    return comma > 0 ? n.slice(0, comma) : n.split(/\s+/).pop() ?? n
  }
  if (authors.length === 1) return family(authors[0])
  if (authors.length === 2) return `${family(authors[0])} & ${family(authors[1])}`
  return `${family(authors[0])} et al.`
}

/** What the page says above the matrix about how much of it rests on full text. */
export function matrixSummary(rows: EvidenceMatrixRow[]): string {
  const kept = rows.filter(r => !r.excludedByUser)
  const fullText = kept.filter(r => r.verificationStatus === 'FullTextVerified').length
  const abstractOnly = kept.filter(r => r.verificationStatus === 'AbstractVerified').length
  const none = kept.length - fullText - abstractOnly
  const parts = [`${kept.length} ${kept.length === 1 ? 'paper' : 'papers'}`, `${fullText} read in full`, `${abstractOnly} from the abstract only`]
  if (none > 0) parts.push(`${none} with nothing extracted`)
  return parts.join(' · ')
}

// ── Plan editing ────────────────────────────────────────────────────────────────────────────────────

export const linesOf = (text: string) => text.split('\n').map(l => l.trim()).filter(Boolean)

/** True when the user changed the plan, so approving sends it as a new version instead of approving the stored one. */
export function planChanged(a: ResearchPlanContent, b: ResearchPlanContent): boolean {
  return JSON.stringify(a) !== JSON.stringify(b)
}

/** Problems the server would reject, said before the request is sent. */
export function planProblems(plan: ResearchPlanContent): string[] {
  const problems: string[] = []
  if (plan.problem.trim().length < 40) problems.push('Describe the research problem in at least 40 characters.')
  if (plan.questions.length === 0) problems.push('Add at least one research question.')
  if (plan.questions.length > 5) problems.push('Keep to five research questions at most.')
  if (plan.questions.some(q => q.length < 10)) problems.push('Each research question needs at least 10 characters.')
  if (plan.objectives.length === 0) problems.push('Add at least one objective.')
  if (plan.objectives.length > 5) problems.push('Keep to five objectives at most.')
  if (plan.objectives.some(o => o.length < 10)) problems.push('Each objective needs at least 10 characters.')
  if (plan.scope.population.trim().length < 2) problems.push('Say who the study population is.')
  if (plan.scope.geography.trim().length < 2) problems.push('Say where the study is set.')
  if (plan.scope.timeframe.trim().length < 2) problems.push('Give a timeframe.')
  return problems
}

// ── The report ──────────────────────────────────────────────────────────────────────────────────────

export interface TextRun { text: string; bold?: boolean; italic?: boolean }

/** Splits report text into runs: **bold**, *italic*, and the rest as it is. */
export function inlineRuns(text: string | null | undefined): TextRun[] {
  if (!text) return []
  return text.split(/(\*\*.+?\*\*|\*[^*\s](?:[^*]*[^*\s])?\*)/).filter(Boolean).map(piece => {
    if (piece.length > 4 && piece.startsWith('**') && piece.endsWith('**')) return { text: piece.slice(2, -2), bold: true }
    if (piece.length > 2 && piece.startsWith('*') && piece.endsWith('*')) return { text: piece.slice(1, -1), italic: true }
    return { text: piece }
  })
}

export interface ReportHeading { id: string; text: string; level: number; index: number }

/** The headings of a report with the anchor each one gets, for the contents list. */
export function reportHeadings(blocks: ReportBlock[]): ReportHeading[] {
  return blocks.flatMap((b, index) => b.type === 'heading' && b.text ? [{ id: `report-h-${index}`, text: b.text, level: b.level, index }] : [])
}

/** "8,918 words · 29 sources cited · 52% of evidence sentences carry a citation". */
/** One plain line on what the citation judge read and what Crossref was asked, or null when neither ran. */
export function claimCheckLine(c: ClaimCheckSummary | null | undefined): string | null {
  if (!c) return null
  const parts: string[] = []
  if (c.pairs === 0) parts.push('No sentence cites evidence, so the citation judge had nothing to read.')
  else {
    const counts = [
      [c.supported, 'supported'], [c.partiallySupported, 'partly supported'], [c.notSupported, 'not supported'],
      [c.contradicted, 'contradicted'], [c.cannotVerify, 'could not be judged'],
    ].filter(([n]) => (n as number) > 0).map(([n, label]) => `${n} ${label}`)
    parts.push(`Each cited sentence was read against the evidence it cites: ${c.judged} of ${c.pairs} sentence–evidence pair${c.pairs === 1 ? '' : 's'} judged${counts.length ? ` (${counts.join(', ')})` : ''}.`)
    if (c.notJudged > 0 && c.limit) parts.push(`${c.notJudged} not judged: ${c.limit}.`)
  }
  if (c.retractionsChecked != null)
    parts.push(`Crossref was asked about retractions for ${c.retractionsChecked} cited publication${c.retractionsChecked === 1 ? '' : 's'}${c.retractionsFailed ? `; ${c.retractionsFailed} did not answer` : ''}.`)
  return parts.join(' ')
}

/** "Marked 78 / 100 by an examiner who had not seen the writing, after 1 repair pass (2 sections rewritten). 1 major issue is still open." */
export function qualityReviewLine(q: QualityReviewSummary | null | undefined): string | null {
  if (!q) return null
  if (q.failed) return 'The examiner\'s review gave no usable reply, so the report was not marked against the rubric.'
  const parts = [`Marked ${q.score} / 100 against the rubric by an examiner who had not seen the writing${q.capped ? ` (capped at 49 because a check that blocks publication failed; ${q.rawScore} before the cap)` : ''}.`]
  if (q.repairPasses > 0)
    parts.push(`${q.repairPasses} repair pass${q.repairPasses === 1 ? '' : 'es'} rewrote ${q.repairedSections.length} section${q.repairedSections.length === 1 ? '' : 's'} for the issues it raised, and the report was checked and marked again.`)
  if (q.majorIssues > 0) parts.push(`${q.majorIssues} major issue${q.majorIssues === 1 ? ' is' : 's are'} still open (listed below).`)
  if (q.sameModelAsWriter) parts.push('The examiner was the same model as the writer.')
  return parts.join(' ')
}

/** A rating as a reader says it: "SomeConcerns" → "Some concerns". */
export function ratingLabel(rating: string): string {
  switch (rating) {
    case 'Low': return 'Low risk'
    case 'SomeConcerns': return 'Some concerns'
    case 'High': return 'High risk'
    case 'Moderate': return 'Moderate risk'
    case 'Serious': return 'Serious risk'
    case 'Critical': return 'Critical risk'
    case 'NoInformation': return 'No information'
    default: return rating
  }
}

/** How worrying an overall rating is, for the chip's colour. */
export function ratingTone(rating: string | null | undefined): 'good' | 'warn' | 'bad' | 'none' {
  if (!rating) return 'none'
  if (rating === 'Low') return 'good'
  if (rating === 'High' || rating === 'Serious' || rating === 'Critical') return 'bad'
  return 'warn'
}

const DESIGN_LABEL: Record<string, string> = {
  RandomisedTrial: 'randomised trial', NonRandomisedIntervention: 'non-randomised study of an intervention', Cohort: 'cohort or case-control study',
  CrossSectional: 'cross-sectional study', Qualitative: 'qualitative study', SystematicReview: 'systematic review', Other: 'design not covered by a specific tool',
}

/** "RoB 2, for a randomised trial; read from the abstract only". */
export function appraisalBasis(a: EvidenceAppraisal): string {
  return `${a.tool}, for a ${DESIGN_LABEL[a.design] ?? a.design}${a.basis === 'Abstract' ? '; read from the abstract only, which rarely reports enough for a low rating' : ''}`
}

export function reportSummary(wordCount: number, citedPublications: number, citedSentenceShare: number): string {
  return [
    `${wordCount.toLocaleString('en-GB')} words`,
    `${citedPublications} source${citedPublications === 1 ? '' : 's'} cited`,
    `${Math.round(citedSentenceShare * 100)}% of sentences in the evidence sections carry a citation`,
  ].join(' · ')
}

const SECTION_NAME: Record<string, string> = {
  summary: 'Executive summary', s1: 'Section 1', s2: 'Section 2', s3: 'Section 3', s4: 'Section 4', s8: 'Section 8', s9: 'Section 9',
  s10: 'Section 10', s11: 'Section 11', s12: 'Conclusion', 's6.integrated': 'Integrated synthesis', report: 'Whole report',
}

/** Where a finding sits, in the reader's terms: "Section 6.2", not "s6.2". */
export function findingPlace(finding: ReportFinding): string {
  return SECTION_NAME[finding.section] ?? (finding.section.startsWith('s6.') ? `Section 6.${finding.section.slice(3)}` : finding.section)
}

/** A file name the browser can save under, from the report's title. */
export function reportFileName(title: string): string {
  const name = title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '')
  return `${name || 'research-report'}.docx`
}
