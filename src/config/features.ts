import { useAuthStore } from '../store/authStore'

// Launch-visibility flag. Tools not in LAUNCH_TOOLS are hidden from every nav and their routes show a
// "Coming soon" page (see ToolGate). Admins and VITE_ENABLE_ALL_TOOLS=true bypass it, so development
// and internal testing are unaffected. To enable a tool at launch, add its id here — nothing else.

export type ToolId =
  | 'documents' | 'editor' | 'humanise' | 'ai-content-check' | 'paraphraser' | 'grammar' | 'summariser'
  | 'verify-citations' | 'similarity-check' | 'reviewer' | 'citation-generator'
  | 'proposal-studio' | 'thesis-studio' | 'systematic-review' | 'research-agent'
  | 'literature-search' | 'saved-sources' | 'deep-research' | 'document-chat' | 'lecture-notes' | 'flashcards'
  | 'data-analyst' | 'study-design' | 'feedback-tracker' | 'literature-matrix' | 'qualitative-analysis' | 'authorship-evidence' | 'literature-review' | 'research-paper'

// Every tool is live at launch (decision 2026-12-01, homepage rebuild): the homepage presents all
// sidebar tools as available, so the app must not show any of them as "Coming soon". To hold a tool
// back again, remove its id here; the homepage reads this same set and drops it too.
export const LAUNCH_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>([
  // 'thesis-studio' held back (owner decision 2026-12-06: "turn off thesis studio for now"). Add it back here to relaunch;
  // the dashboard's "Begin thesis writing" and the proposal's readiness-audit panel follow this same flag.
  'documents', 'editor', 'proposal-studio', 'systematic-review', 'literature-review', 'research-paper', 'citation-generator',
  'literature-search', 'saved-sources', 'deep-research',
  'verify-citations', 'ai-content-check', 'similarity-check', 'reviewer', 'feedback-tracker', 'authorship-evidence',
  'humanise', 'paraphraser', 'grammar', 'summariser',
  'study-design', 'qualitative-analysis', 'data-analyst',
  'document-chat', 'lecture-notes', 'flashcards',
  // Not sidebar items, but reached from them: Proposal Studio opens Research Agent projects, Literature Review opens the matrix.
  'research-agent', 'literature-matrix',
])

const ALL_TOOLS_ENV = import.meta.env.VITE_ENABLE_ALL_TOOLS === 'true'

export function isToolEnabled(id: ToolId, isAdmin = false): boolean {
  return ALL_TOOLS_ENV || isAdmin || LAUNCH_TOOLS.has(id)
}

/** Component-side helper: resolves the admin bypass from the signed-in user. */
export function useIsToolEnabled(): (id: ToolId) => boolean {
  const isAdmin = useAuthStore((s) => s.user?.role === 'Admin')
  return (id) => isToolEnabled(id, isAdmin)
}

// Optional panels, off unless switched on in the env (.env.development.local, or the build env):
//   VITE_SHOW_DISMISSED_REVIEW_NOTES=true      — the "Dismissed (n)" group under Review notes
//   VITE_SHOW_LIT_REVIEW_EVIDENCE_TABLES=true  — the "Evidence tables" panel on 2.0 Literature Review
//   VITE_SHOW_REVIEW_NOTES=true                — the Review notes strip above a section's editor
//   VITE_SHOW_THESIS_AUDIT_BANNER=true         — the "Ready for thesis? Run the readiness audit." banner
//                                                (the audit can still be run from the project Dashboard)
//   VITE_SHOW_METHODOLOGY_REFINEMENT=true      — Methodology Type step's "Refine further" details and the
//                                                explicit "Confirm Methodology" box; off = choosing an
//                                                approach confirms it straight away
//   VITE_CONFIRM_APPROVAL_ISSUES=true          — Approve first stops on citation/fact issues and asks
//                                                "Approve anyway"; off = Approve approves straight away
//   VITE_REQUIRE_CHAPTER_ORDER=true            — a later chapter can't be drafted until every earlier
//                                                chapter is approved; off = any chapter can be drafted
//   VITE_DEEP_RESEARCH_PROJECTS=true           — Deep Research projects (the evidence engine, Milestone 1) at
//                                                /app/deep-research/projects: plan approval, stage timeline,
//                                                evidence matrix, search log. Needs the backend's
//                                                EvidenceEngine:Enabled. On = Deep Research opens on the
//                                                projects page; the earlier page opens only from a link with a
//                                                query (a saved session, ?earlier=1). Off = the routes do not
//                                                exist and the existing Deep Research page is the only one.
export const DEEP_RESEARCH_PROJECTS = import.meta.env.VITE_DEEP_RESEARCH_PROJECTS === 'true'
//   VITE_DEEP_RESEARCH_LEGACY_READONLY=true    — R7: the earlier Deep Research page is read-only. Saved sessions open and can
//                                                be read, exported and saved from; nothing starts, continues or retries a run,
//                                                and "new research" goes to the projects page. Pair with the backend's
//                                                DeepResearch:Legacy:ReadOnly and with VITE_DEEP_RESEARCH_PROJECTS (without it
//                                                there is nowhere to start new research).
export const DEEP_RESEARCH_LEGACY_READONLY = import.meta.env.VITE_DEEP_RESEARCH_LEGACY_READONLY === 'true'
export const SHOW_DISMISSED_REVIEW_NOTES = import.meta.env.VITE_SHOW_DISMISSED_REVIEW_NOTES === 'true'
export const SHOW_LIT_REVIEW_EVIDENCE_TABLES = import.meta.env.VITE_SHOW_LIT_REVIEW_EVIDENCE_TABLES === 'true'
export const SHOW_REVIEW_NOTES = import.meta.env.VITE_SHOW_REVIEW_NOTES === 'true'
export const SHOW_THESIS_AUDIT_BANNER = import.meta.env.VITE_SHOW_THESIS_AUDIT_BANNER === 'true'
export const CONFIRM_APPROVAL_ISSUES = import.meta.env.VITE_CONFIRM_APPROVAL_ISSUES === 'true'
export const REQUIRE_CHAPTER_ORDER = import.meta.env.VITE_REQUIRE_CHAPTER_ORDER === 'true'
export const SHOW_METHODOLOGY_REFINEMENT =import.meta.env.VITE_SHOW_METHODOLOGY_REFINEMENT === 'true'

//   VITE_AGENT_AUTO_APPROVE=false              — Document view: a section the research agent's whole-proposal run
//                                                approved (backend Research:AutonomousProposal:AutoApprove) shows
//                                                as Approved. On by default; 'false' = the old behaviour, where it
//                                                stays "Ready for review" until the student approves it.
export const AGENT_AUTO_APPROVE = import.meta.env.VITE_AGENT_AUTO_APPROVE !== 'false'

//   VITE_MINIMAL_INTERACTION=true|false        — Document view with as little to do as possible (2026-12-05, owner: "in
//                                                production there should be minimal human interaction"): no Pause and no
//                                                Rewrite buttons, and no notes about how the automatic citation fixes
//                                                ended ("Citations improved…", "…could not finish…"). The backend approves
//                                                every draft (Research:AutonomousProposal:ApproveEveryDraft). Unset = on in
//                                                production builds, off in development; 'true'/'false' force it.
const MINIMAL_INTERACTION_RAW = import.meta.env.VITE_MINIMAL_INTERACTION
export const MINIMAL_INTERACTION = MINIMAL_INTERACTION_RAW === 'true'
  || (MINIMAL_INTERACTION_RAW !== 'false' && import.meta.env.PROD)

//   VITE_SHOW_CITATION_FLAGS=true              — open citation-check flags ("Citation: (Smith, 2020): …",
//                                                flag counts, flagged citation cards) in Guided and Document.
//                                                On in .env.development; off in production builds, where only
//                                                admins see them. The server still records every flag.
//                                                Explicitly 'false' hides them for everyone, admins included.
const CITATION_FLAGS_RAW = import.meta.env.VITE_SHOW_CITATION_FLAGS
const CITATION_FLAGS_ENV = CITATION_FLAGS_RAW === 'true'

/** Whether the signed-in user is shown open citation flags (read at call time, so login changes apply). */
export function showCitationFlags(): boolean {
  if (CITATION_FLAGS_RAW === 'false') return false
  return CITATION_FLAGS_ENV || useAuthStore.getState().user?.role === 'Admin'
}

//   VITE_SHOW_FLAG_COUNTS=true                 — flag counts in Document view: the outline's "3 flags" badges,
//                                                the Agent panel's "N open flags" box and the mobile "Agent · N
//                                                flags" button. Same rule: on in dev, off in production except admins.
//                                                The flags themselves still show on their sections.
//                                                Explicitly 'false' hides them for everyone, admins included.
const FLAG_COUNTS_RAW = import.meta.env.VITE_SHOW_FLAG_COUNTS
const FLAG_COUNTS_ENV = FLAG_COUNTS_RAW === 'true'

export function showFlagCounts(): boolean {
  if (FLAG_COUNTS_RAW === 'false') return false
  return FLAG_COUNTS_ENV || useAuthStore.getState().user?.role === 'Admin'
}

//   NOTE 2026-11-26: the Download step no longer reads this; it uses the backend appsettings switch
//   Research:ProposalIssues:ShowInDownload (GET /api/v1/research/client-settings).
//   VITE_SHOW_PROPOSAL_ISSUES=true             — the Download step's "Issues in your proposal (N)" list with
//                                                "Fix issues and download" (and its fallback "Citation Warnings
//                                                Found" scan). Off: the step just offers the download, and the
//                                                .docx tile acknowledges citation issues instead of stopping on
//                                                them. Same rule: on in dev, off in production except admins.
const PROPOSAL_ISSUES_ENV = import.meta.env.VITE_SHOW_PROPOSAL_ISSUES === 'true'

export function showProposalIssues(): boolean {
  return PROPOSAL_ISSUES_ENV || useAuthStore.getState().user?.role === 'Admin'
}

//   VITE_REVIEW_EXPORT_GATE=block|warn|off     — Document view's "Export .docx" while Review has open issues
//                                                (placeholders, design-contract mismatches, variable-role
//                                                conflicts). block: export stops and asks for an
//                                                explicit "Export anyway" override, which is logged. warn: a
//                                                warning toast, then the export runs. off (default since
//                                                2026-11-26): no check, the download just runs.
export type ReviewExportGate = 'block' | 'warn' | 'off'
const REVIEW_GATE_RAW = import.meta.env.VITE_REVIEW_EXPORT_GATE
export const REVIEW_EXPORT_GATE: ReviewExportGate = REVIEW_GATE_RAW === 'warn' || REVIEW_GATE_RAW === 'block' ? REVIEW_GATE_RAW : 'off'
