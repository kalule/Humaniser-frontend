import type { ToolId } from '../../config/features'
import type { MediaSlot } from './media'

// Homepage copy for the content sections. Every statement is checked against the code (2026-12-01 audit);
// the comment next to a claim names where it comes from. Tool names, links and Beta badges are NOT written
// here: they come from src/config/navigation.ts, the sidebar's own source, so the two cannot drift.

// ── Trust strip: only facts that are true today ────────────────────────────────────────────────────────────────
export const TRUST_FACTS: { label: string; detail: string }[] = [
  // The tool count is computed from the sidebar config at render time; see TrustIndicators.
  { label: 'Scholarly sources', detail: 'OpenAlex first, then Semantic Scholar, CORE, Scopus and DOAJ when needed' }, // LiteratureOrchestrator
  { label: '6 citation styles', detail: 'APA 7, Harvard, IEEE, MLA 9, Chicago and Vancouver' }, // types/citation.ts
  { label: 'Word and PDF export', detail: 'Take your work to your own template' }, // documentExport.ts and studio APIs
]

// ── Product showcase: one tab per sidebar group ────────────────────────────────────────────────────────────────
export const SHOWCASE: { group: string; media: MediaSlot; points: string[] }[] = [
  { group: 'Find sources', media: 'group-find', points: [
    'Search scholarly databases by topic, title, author or DOI.',
    'Filter to open access, recent work or papers with a PDF link.',
    'Save papers to your Research Library and organise them into collections.',
  ] },
  { group: 'Write', media: 'group-write', points: [
    'Guided studios for proposals, theses, literature reviews, research papers and systematic reviews.',
    'Paste a DOI, URL or reference and get it formatted in your style, with in-text citations.',
    'Export references to Word, RIS or BibTeX.',
  ] },
  { group: 'Verify', media: 'group-verify', points: [
    'Each citation is matched to its source and the claim is checked against what the source says.',
    'Year and detail mismatches between your text and your reference list are flagged.',
    'Download the report as Word or PDF.',
  ] },
  { group: 'Improve', media: 'group-improve', points: [
    'Reword a passage with a choice of tone and rewrite strength.',
    'Fix grammar, spelling and clarity, or condense long text.',
    'See the original and the new version side by side.',
  ] },
  { group: 'Analyse', media: 'group-analyse', points: [
    'Work out the sample size your study needs, with the formula and assumptions shown.',
    'Code interview transcripts in Qualitative Analysis.',
    'Analyse a dataset and get charts in Data Analyst.',
  ] },
  { group: 'Study', media: 'group-study', points: [
    'Upload a PDF and ask questions about it; answers show the page numbers they draw on.',
    'Turn lectures into notes and notes into flashcards.',
  ] },
]

// ── Workflow: the real groups mapped to a student's journey ────────────────────────────────────────────────────
export const WORKFLOW: { stage: string; summary: string; tools: ToolId[] }[] = [
  { stage: 'Find', summary: 'Search scholarly databases, save what matters, and investigate a question in depth.', tools: ['literature-search', 'saved-sources', 'deep-research'] },
  { stage: 'Understand', summary: 'Read with a document at your side, plan your study, and make sense of your data.', tools: ['document-chat', 'study-design', 'qualitative-analysis', 'data-analyst'] },
  { stage: 'Write', summary: 'Draft section by section from the sources you chose, with references formatted for you.', tools: ['proposal-studio', 'thesis-studio', 'literature-review', 'research-paper', 'systematic-review', 'citation-generator'] },
  { stage: 'Improve', summary: 'Tighten your wording, fix grammar and condense long passages.', tools: ['grammar', 'paraphraser', 'summariser', 'humanise'] },
  { stage: 'Verify', summary: 'Check every citation, compare against other sources, and get examiner-style feedback before you submit.', tools: ['verify-citations', 'similarity-check', 'reviewer', 'feedback-tracker', 'authorship-evidence', 'ai-content-check'] },
]

// ── Tool grid: one line per sidebar group (tool names and descriptions come from the config) ───────────────────
export const GROUP_INTROS: Record<string, string> = {
  'Write': 'Guided studios for long-form academic work, plus a citation generator.',
  'Find sources': 'Discover papers, keep them in one library, and investigate a question across sources.',
  'Verify': 'Check your citations and your text before anyone else does.',
  'Improve': 'Polish your wording without losing your meaning.',
  'Analyse': 'Plan the study, then analyse what it collects.',
  'Study': 'Learn from your readings and lectures.',
}

// ── Academic integrity spotlight: the Verify group, described exactly ──────────────────────────────────────────
export const INTEGRITY: { tool: ToolId; what: string }[] = [
  { tool: 'verify-citations', what: 'Finds each source you cited in arXiv, Crossref and OpenAlex, reads its full text or abstract, and says whether it supports your claim: Supported, Partly supported, Not supported, Contradicted or Could not verify. A source it cannot check is never counted against you.' }, // CitationCheckComposition, citationCheckView
  { tool: 'similarity-check', what: 'Searches web and academic sources for distinctive phrases from your text and shows the matching sources and passages, so you can cite or rewrite them.' }, // PlagiarismService
  { tool: 'reviewer', what: 'Examiner-style feedback on a proposal, thesis, manuscript or literature review: scores by category, an overall verdict, and specific findings with suggestions.' }, // types/reviewer
  { tool: 'feedback-tracker', what: "Turns your supervisor's comments into a checklist and checks each new draft against it. It adds no feedback of its own." }, // FeedbackTrackerPage
  { tool: 'authorship-evidence', what: 'Keeps a record of how your document developed in Humaniser (saves, word counts and the tools you used) and exports it as a report. It gives no human-or-AI verdict.' }, // AuthorshipEvidenceService
  { tool: 'ai-content-check', what: 'Estimates how AI-like a text reads, sentence by sentence. It is an estimate, not proof, and short texts are less reliable.' }, // DetectorPage
]

// ── Use cases by level ─────────────────────────────────────────────────────────────────────────────────────────
export const USE_CASES: { level: string; summary: string; tools: ToolId[]; media: MediaSlot }[] = [
  { level: "Master's", summary: "From proposal to dissertation: draft your proposal, build a literature review from screened sources, analyse your data, and work through your supervisor's comments.", tools: ['proposal-studio', 'literature-review', 'data-analyst', 'feedback-tracker'], media: 'group-analyse' },
  { level: 'Doctoral', summary: 'Run a systematic review with PRISMA reporting, investigate questions across sources, code your interviews, and get examiner-style feedback on your chapters.', tools: ['systematic-review', 'deep-research', 'qualitative-analysis', 'reviewer'], media: 'group-verify' },
  { level: 'Honours', summary: 'Your first research project: find and save sources, plan your sample, format references in your Harvard version, and check your citations before you submit.', tools: ['literature-search', 'study-design', 'citation-generator', 'verify-citations'], media: 'group-find' },
  { level: 'Undergraduate', summary: 'Understand your readings, turn lectures into notes and flashcards, and get your references right.', tools: ['document-chat', 'lecture-notes', 'flashcards', 'citation-generator'], media: 'group-study' },
]

// ── Comparison: one workspace vs a general chatbot plus separate tools (no competitor names) ───────────────────
export const COMPARISON: { topic: string; workspace: string; fragmented: string }[] = [
  { topic: 'Where sources come from', workspace: 'Scholarly databases, with a DOI and a link to every source', fragmented: 'References you have to look up one by one to confirm they exist' },
  { topic: 'Checking citations', workspace: 'Each citation checked against its source, with a verdict and the supporting quote', fragmented: 'A separate tool, or checking by hand' },
  { topic: 'Your work', workspace: 'Sources, drafts, checks and feedback in one workspace', fragmented: 'Copied between tabs, chats and documents' },
  { topic: 'Supervisor feedback', workspace: 'Comments turned into a checklist and checked against each draft', fragmented: 'Scattered across emails and margin notes' },
  { topic: 'Showing how you worked', workspace: 'A record of your writing history and tool use, exportable as a report', fragmented: 'Nothing recorded' },
]

// ── FAQ: each fact stated once ─────────────────────────────────────────────────────────────────────────────────
export const FAQ: { q: string; a: string }[] = [
  { q: 'What is Humaniser?', a: "One workspace for academic research and writing: find sources, understand them, write, improve your wording and verify your work before you submit. It is built for postgraduate students (Master's, Doctoral and Honours) and works for undergraduates too." },
  { q: 'Is there a free plan?', a: 'Yes. You can start on the free plan without a card. Paid plans are billed monthly or annually in US dollars; see Pricing for what each plan includes.' },
  { q: 'Where do the sources come from?', a: 'Literature Search queries OpenAlex first and adds Semantic Scholar, CORE, Scopus and DOAJ when it needs more results. Every result shows its DOI where one exists and links to the source.' },
  { q: 'How does Verify Citations check my references?', a: 'It looks up each reference, reads the source’s full text where it is openly available or its abstract otherwise, and judges whether the source supports the sentence you cited it for. It also flags citations missing from your reference list and years that do not match. If it cannot check a source, it says so rather than counting it against you.' },
  { q: 'Will Humaniser write my thesis for me?', a: 'The writing studios can draft sections from sources you choose, but you review, edit and approve every section. Check your institution’s rules on AI assistance and declare it where required. Authorship Evidence can help you show how your work developed.' },
  { q: 'Is AI Content Check definitive?', a: 'No. It estimates how AI-like a text reads and highlights sentences, but it is an estimate, not proof. Short texts give less reliable results.' },
  { q: 'Which citation styles are supported?', a: 'APA 7, Harvard, IEEE, MLA 9, Chicago (author-date) and Vancouver. Harvard comes in several versions, including Cite Them Right (11th and 12th editions) and a number of university house styles.' },
  { q: 'Can I export my work?', a: 'Yes. The writing studios export to Word (.docx); documents, literature reviews, research papers and citation-check reports can also be downloaded as PDF. References export to RIS and BibTeX.' },
  { q: 'What happens to my documents?', a: 'Files you upload to Document Chat are not kept after your session ends, and Verify Citations deletes your draft and results after 30 days. Our Privacy Policy explains how your data is handled.' },
]

export const FINAL_CTA = {
  title: 'Start your research in one workspace',
  body: 'Find your sources, write with them, and check your work before you submit.',
}
