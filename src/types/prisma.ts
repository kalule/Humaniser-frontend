import type { PrismaFlow } from './systematicReview'

// PRISMA 2020 view (Prompt 9). Every number here is computed by the server (Prisma2020.cs) from the review's stored records; the UI
// formats and lays them out, it never adds, subtracts or estimates a count.

export interface PrismaBreakdown {
  key:   string
  label: string
  count: number
}

export type PrismaBranch = 'main' | 'other'

export interface PrismaBoxData {
  /** identified, removed, screened, excluded, sought, notRetrieved, assessed, reportsExcluded, included; "other…" for the other-methods branch. */
  id:          string
  branch:      PrismaBranch
  phase:       string
  /** The pipeline step whose data produces this number (matches the workspace step ids). */
  sourceStage: string
  label:       string
  /** null = the stage has not been reached yet. Shown as "Not yet reached", never as zero. */
  count:       number | null
  breakdown:   PrismaBreakdown[]
  /** Included box only: distinct studies among the included reports. */
  studies?:    number | null
}

export type PrismaIssueSeverity = 'error' | 'incomplete' | 'warning'

export interface PrismaIssue {
  rule:     string
  severity: PrismaIssueSeverity
  boxId:    string
  message:  string
  fix:      string
}

export interface PrismaSourceLog {
  source:       string
  method:       'Database' | 'Register' | 'CitationSearching' | string
  runs:         number
  hitsReturned: number
  recordsAdded: number
  capped:       boolean
  cap:          number | null
  failedRuns:   number
  lastError:    string | null
  firstRanAt:   string | null
  lastRanAt:    string | null
}

export interface PrismaReason {
  key:   string
  label: string
  count: number
}

export interface PrismaFlowData extends PrismaFlow {
  fullTextNotRetrieved?: number
  includedStudies?:      number | null
  countsSource?:         string
  boxes:                 PrismaBoxData[]
  exclusionReasons:      PrismaReason[]
  searchLog:             PrismaSourceLog[]
  issues:                PrismaIssue[]
  /** No "error" issue: the arithmetic reconciles. Exports and generated text are refused when false. */
  reconciled:            boolean
  /** No "error" or "incomplete" issue: the diagram is final, not provisional. */
  complete:              boolean
  hasOtherMethods:       boolean
  searchLogIncomplete:   boolean
  computedAt:            string | null
}

export interface PrismaBoxRecord {
  id:        string
  title:     string
  authors:   string
  year:      string
  origin:    string
  reason:    string | null
  decidedBy: string | null
  decidedAt: string | null
}

export interface PrismaBoxRecords {
  boxId:   string
  line:    string | null
  label:   string
  /** The records listed. total + notStored always equals the box (or line) count. */
  total:   number
  records: PrismaBoxRecord[]
  /** Records the box counts that have no stored row: a database returned them again and they were skipped at fetch. */
  notStored?:     number
  notStoredNote?: string | null
}

export interface PrismaSnapshotSummary {
  id:         string
  trigger:    'Export' | 'ManuscriptExport' | 'MarkedReviewed' | 'Manual' | string
  createdAt:  string
  reconciled: boolean
  included:   number | null
  studies:    number | null
}

export interface PrismaCountChange {
  boxId: string
  label: string
  then:  number | null
  now:   number | null
}

export interface PrismaSnapshotStatus {
  latest:    PrismaSnapshotSummary | null
  outOfDate: boolean
  changes:   PrismaCountChange[]
  history:   PrismaSnapshotSummary[]
}

export interface PrismaSnapshot {
  id:            string
  trigger:       string
  createdAt:     string
  reconciled:    boolean
  flow:          PrismaFlowData
  changedSince:  PrismaCountChange[]
}

export type PrismaChecklistStatus = 'Reported' | 'Partial' | 'NotReported' | 'NotApplicable'

export interface PrismaChecklistItem {
  id:                string
  section:           string
  topic:             string
  text:              string
  status:            PrismaChecklistStatus
  location:          string | null
  evidence:          string | null
  needsStudentInput: boolean
  inputKey:          string | null
  note:              string | null
}

export interface PrismaChecklistInputs {
  registrationNumber?: string | null
  registry?:           string | null
  protocolLocation?:   string | null
  protocolAmendments?: string | null
  funding?:            string | null
  competingInterests?: string | null
  dataAvailability?:   string | null
  notApplicable?:      Record<string, string> | null
}

export interface PrismaChecklist {
  items:                       PrismaChecklistItem[]
  reported:                    number
  partial:                     number
  notReported:                 number
  notApplicable:               number
  hasManuscript:               boolean
  inputs:                      PrismaChecklistInputs
  protocolRegistrationEnabled: boolean
}
