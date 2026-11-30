import type { DeepResearchReport, DeepResearchSession, EvidenceQuestion, EvidenceSource } from '../api/deepResearch'

// A session shaped like the reference one for the results-page declutter work ("Does microfinance increase women's income?"):
// 143 found, 42 accepted, 12 cited, 2 contradict, 4 no effect, 19 off-topic, 82 left out; 2 of 6 questions not researched.
// The 12 cited sources are 6 that support, the 2 that contradict and the 4 that found no effect, so the cited sources overlap
// the exceptions, as the server's counts do. Everything is synthetic.

const row = (id: string, over: Partial<EvidenceSource>): EvidenceSource => ({
  id, questionId: 'q1', title: `Paper ${id}`, authors: ['Author, A.'], year: 2020, journal: 'Journal of Tests', doi: `10.1/${id}`,
  polarity: 'Supports', strength: 'Moderate', geography: 'Unknown', decision: 'Accepted', decidedBy: 'Humaniser',
  exclusionReason: null, quote: null, verification: 'Verified', foundVia: [], relevance: 'Relevant', stance: 'Supports', coverage: 'FullText', ...over,
})
const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`)

export const referenceRows: EvidenceSource[] = [
  ...ids('c', 6).map(id => row(id, { quote: `Quote from ${id}: microfinance was associated with higher income.` })),
  ...ids('x', 2).map(id => row(id, { polarity: 'Contradicts', stance: 'Contradicts', quote: `Quote from ${id}: income fell after borrowing.` })),
  ...ids('n', 4).map(id => row(id, { questionId: 'q2', polarity: 'Null', stance: 'NoEffect' })),
  ...ids('a', 15).map(id => row(id, { questionId: 'q3', polarity: 'Background', stance: 'Background', coverage: 'Abstract' })),
  ...ids('b', 15).map(id => row(id, { questionId: 'q4', polarity: 'Background', stance: 'Background', coverage: 'Abstract' })),
  ...ids('o', 19).map(id => row(id, { decision: 'Rejected', stance: 'OffTopic', relevance: 'OffTopic', relevanceReason: 'About a different subject.', exclusionReason: 'off topic' })),
  ...ids('l', 82).map(id => row(id, { decision: 'Rejected', stance: 'NotUsed', exclusionReason: 'not enough relevance' })),
]

const q = (id: string, over: Partial<EvidenceQuestion>): EvidenceQuestion =>
  ({ id, type: 'Definition', question: `Question ${id}?`, status: 'Resolved', sufficiency: 'Sufficient', reasons: [], ...over })

export const referenceQuestions: EvidenceQuestion[] = [
  q('q1', { question: 'What is microfinance?', verdict: 'Answered', verdictLabel: 'Answered', shortTitle: 'Definition', acceptedSources: 8 }),
  q('q2', { question: 'Does microfinance change women’s income?', verdict: 'Partial', verdictLabel: 'Partly answered', shortTitle: 'Effect', acceptedSources: 4 }),
  q('q3', { question: 'Which mechanisms link the two?', verdict: 'Partial', verdictLabel: 'Partly answered', shortTitle: 'Mechanisms', acceptedSources: 15 }),
  q('q4', { question: 'What is the context in Bangladesh?', verdict: 'Partial', verdictLabel: 'Partly answered', shortTitle: 'Context', acceptedSources: 15 }),
  q('q5', { question: 'Which methods have been used?', verdict: 'NotResearched', verdictLabel: 'Not researched', shortTitle: 'Methods', status: 'Open', sufficiency: 'Insufficient' }),
  q('q6', { question: 'What is the evidence in South Africa?', verdict: 'NotResearched', verdictLabel: 'Not researched', shortTitle: 'South Africa', status: 'Open', sufficiency: 'Insufficient' }),
]

export const BOTTOM_LINE = 'Some sources indicate microfinance may raise women’s income.'
const PROVENANCE = 'A finding was discarded because it was not backed by accepted evidence (no evidence provenance).'

export const referenceSession = (over: Partial<DeepResearchSession> = {}): DeepResearchSession => ({
  id: 'ref-session', projectId: 'p', researchQuestion: 'Does microfinance increase women’s income?', mode: 'TopicExploration', status: 'Completed',
  isFinished: true, completionNote: null, statusReason: 'Complete', creditsUsed: 5, depth: 'deep', createdAt: '2026-11-28T10:00:00Z', updatedAt: '2026-11-28T10:30:00Z',
  progress: { phase: 'Complete', message: '', evidenceQuestions: 6, questionsAnswered: 1, sourcesDiscovered: 143, sourcesRelevant: 42, sourcesVerified: 143, searchesRun: 3 },
  result: {
    evidenceStrength: 'Insufficient', keyFindings: [], gapCandidates: [], evidenceGaps: [], providerCoverage: [],
    limitations: [PROVENANCE, PROVENANCE, PROVENANCE, 'Some accepted sources were judged from their abstract only; their strength is capped at Moderate.'],
    acceptedSources: 42, contradictorySources: 2, verdict: 'Partial', verdictLabel: 'Partly answered', questions: referenceQuestions,
    counts: { found: 143, relevant: 42, accepted: 42, cited: 12, supports: 6, contradicts: 2, noEffect: 4, background: 30, offTopic: 19, leftOut: 82, relevanceUnknown: 0 },
  },
  ...over,
})

const ref = (n: number, sourceId: string, title: string) => ({ number: n, sourceId, title, authors: ['Author, A.'], year: 2020, journal: 'Journal of Tests', doi: null })
const citedIds = [...ids('c', 6), ...ids('x', 2), ...ids('n', 4)]

export const referenceReport: DeepResearchReport = {
  sessionId: 'ref-session', researchQuestion: 'Does microfinance increase women’s income?', evidenceStrength: 'Insufficient',
  bottomLine: [{ text: BOTTOM_LINE, sourceIds: ['c1'] }], bottomLineNote: null,
  sections: [
    { questionId: 'q1', heading: 'What is microfinance?', sufficiency: 'Sufficient', claims: [
      { text: BOTTOM_LINE, sourceIds: ['c1'] },
      { text: 'Microfinance is the provision of small loans to people without access to banks.', sourceIds: ['c2', 'c3'] },
    ] },
    { questionId: 'q2', heading: 'Does microfinance change women’s income?', sufficiency: 'PartiallySufficient', claims: [
      { text: 'Reported income gains were small and uneven.', sourceIds: ['c4'] },
    ] },
  ],
  conflicts: [{ text: 'Reported findings that disagree: income fell after borrowing.', sourceIds: ['x1'] }, { text: 'Borrowers were no better off in the long run.', sourceIds: ['x2'] }],
  noEffect: [
    { text: 'Found no effect on: Does microfinance change women’s income?', sourceIds: ['n1'] },
    { text: 'Found no effect on: Does microfinance change women’s income?', sourceIds: ['n2'] },
    { text: 'Found no effect on: Does microfinance change women’s income?', sourceIds: ['n3'] },
    { text: 'Found no effect on: Does microfinance change women’s income?', sourceIds: ['n4'] },
  ],
  gaps: [
    { questionId: 'q5', question: 'Which methods have been used?', reason: 'Not reached before the research stopped.' },
    { questionId: 'q6', question: 'What is the evidence in South Africa?', reason: 'Not reached before the research stopped.' },
    { questionId: 'q2', question: 'Does microfinance change women’s income?', reason: 'Partly answered. Needs 2 strong or moderate source(s); has 1.' },
  ],
  references: citedIds.map((id, i) => ref(i + 1, id, `Paper ${id}`)),
  status: 'Completed',
}
