/**
 * How a proposal's sections are presented (2026-12-14). Compact puts the same generated sections under about ten
 * unnumbered headings, like a short proposal ("Introduction and Background", "Problem Statement and Rationale",
 * "Methodology" with subheadings); Detailed keeps one numbered heading per section. Generation and checks are the same in
 * both. Mirrors the backend's ProposalLayouts.CompactGroups (HumaniseAI.Infrastructure/Services/ProposalLayouts.cs); keep
 * the two in step, so the document view and the exported file agree.
 */
export type ProposalLayout = 'Compact' | 'Detailed'

export interface CompactGroup {
  key: string
  title: string
  codes: readonly string[]
  /** Each section keeps its own title as a subheading (Methodology); otherwise the sections run on as one text. */
  subheadings: boolean
}

export const COMPACT_GROUPS: readonly CompactGroup[] = [
  { key: 'abstract',      title: 'Abstract',                          codes: ['0.0'], subheadings: false },
  { key: 'introduction',  title: 'Introduction and Background',       codes: ['1.0', '1.2'], subheadings: false },
  { key: 'literature',    title: 'Literature Review',                 codes: ['2.0'], subheadings: false },
  { key: 'problem',       title: 'Problem Statement and Rationale',   codes: ['3.1', '3.2'], subheadings: false },
  { key: 'framework',     title: 'Conceptual Framework',              codes: ['3.3'], subheadings: false },
  { key: 'questions',     title: 'Research Questions and Objectives', codes: ['4.1', '4.2', '4.3', '4.4'], subheadings: true },
  { key: 'methodology',   title: 'Methodology',                       codes: ['5.1', '5.2', '5.3', '5.4', '5.5', '5.6', '5.7', '5.7a', '5.8', '5.9', '5.10', '5.11'], subheadings: true },
  { key: 'limitations',   title: 'Limitations',                       codes: ['5.12'], subheadings: false },
  { key: 'timeline',      title: 'Work Plan and Timeline',            codes: ['6.1'], subheadings: false },
  { key: 'budget',        title: 'Budget and Resources',              codes: ['6.2'], subheadings: false },
  { key: 'dissemination', title: 'Dissemination',                     codes: ['6.3'], subheadings: false },
]

/** "Compact" unless the project says "Detailed" (null and unknown values are Compact, as on the server). */
export const parseProposalLayout = (value?: string | null): ProposalLayout =>
  value?.trim().toLowerCase() === 'detailed' ? 'Detailed' : 'Compact'

export const compactGroupOf = (code: string): CompactGroup | undefined =>
  COMPACT_GROUPS.find(g => g.codes.includes(code))
