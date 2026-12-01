import type { ToolId } from '../config/features'
import { TOOLS } from '../config/navigation'

// The homepage research input: a topic plus what the student wants to do with it, mapped onto the real
// tool that does it. Every option only opens its tool with the topic filled in; nothing paid starts
// on its own. Literature Search runs its (free) search straight away, as its own ?q= links always have.

export type ResearchStartKind = 'sources' | 'proposal' | 'paper' | 'literature-review'

export interface ResearchStartOption {
  kind: ResearchStartKind
  /** What the student picks in the select. */
  label: string
  tool: ToolId
  /** Shown under the input once this option is picked; says exactly what happens next. */
  outcome: string
}

export const RESEARCH_START_OPTIONS: ResearchStartOption[] = [
  { kind: 'sources', label: 'Find sources', tool: 'literature-search', outcome: `Searches academic papers in ${TOOLS['literature-search'].label}.` },
  { kind: 'proposal', label: 'Write a research proposal', tool: 'proposal-studio', outcome: `Opens ${TOOLS['proposal-studio'].label} with your topic filled in.` },
  { kind: 'paper', label: 'Write a research paper', tool: 'research-paper', outcome: `Opens ${TOOLS['research-paper'].label} with your topic filled in.` },
  { kind: 'literature-review', label: 'Write a literature review', tool: 'literature-review', outcome: `Opens ${TOOLS['literature-review'].label} with your question filled in.` },
]

export const TOPIC_MIN_LENGTH = 10
export const TOPIC_MAX_LENGTH = 500

/** Collapses whitespace so pasted text with line breaks becomes one clean line. */
export function normaliseTopic(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

/** null when the topic is usable, else the message to show next to the field. */
export function validateTopic(raw: string): string | null {
  const topic = normaliseTopic(raw)
  if (topic.length === 0) return 'Enter a topic or research question.'
  if (topic.length < TOPIC_MIN_LENGTH) return `Add a little more detail (at least ${TOPIC_MIN_LENGTH} characters).`
  if (topic.length > TOPIC_MAX_LENGTH) return `Keep it under ${TOPIC_MAX_LENGTH} characters. You can add detail once you start.`
  return null
}

/** The in-app path that opens the chosen tool with the topic. */
export function researchStartPath(kind: ResearchStartKind, rawTopic: string): string {
  const topic = encodeURIComponent(normaliseTopic(rawTopic))
  switch (kind) {
    case 'sources': return `${TOOLS['literature-search'].link}?q=${topic}`
    case 'proposal': return `${TOOLS['proposal-studio'].link}?topic=${topic}`
    case 'paper': return `${TOOLS['research-paper'].link}?topic=${topic}`
    case 'literature-review': return `${TOOLS['literature-review'].link}?topic=${topic}`
  }
}

/** The options a visitor can actually use: a tool held back from launch is not offered. */
export function availableResearchStartOptions(isEnabled: (id: ToolId) => boolean): ResearchStartOption[] {
  return RESEARCH_START_OPTIONS.filter(o => isEnabled(o.tool))
}
