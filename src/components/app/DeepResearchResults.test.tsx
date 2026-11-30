import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DeepResearchSession, EvidenceQuestion, EvidenceSource, FollowUpQuote } from '../../api/deepResearch'
import { DeepResearchResults, SourceDetail } from './DeepResearchResults'
import { mergeSourceRows } from '../../lib/deepResearchView'
import { BOTTOM_LINE, referenceReport, referenceRows, referenceSession } from '../../test/deepResearchReferenceFixture'

// The completed results page: one column, answer first. Everything it shows is what the server decided; nothing is invented.

const noop = async () => {}
const render = (s: DeepResearchSession = referenceSession(), extra: Partial<React.ComponentProps<typeof DeepResearchResults>> = {}, rows: EvidenceSource[] = referenceRows) =>
  renderToStaticMarkup(
    <DeepResearchResults session={s} rows={rows} busyId={null} addedIds={new Set()} onDecide={noop} onAdd={noop} onUse={() => {}}
      onExport={() => {}} exporting={false} onFollowUp={() => {}} onNew={() => {}} report={referenceReport} onExportReport={() => {}} {...extra} />,
  ).replace(/<!-- -->/g, '')
const at = (html: string, needle: string) => { const i = html.indexOf(needle); expect(i, `"${needle}" should be on the page`).toBeGreaterThan(-1); return i }
const primaryButtons = (html: string) => [...html.matchAll(/<button[^>]*data-primary="true"[^>]*>(.*?)<\/button>/gs)].map(m => m[1].replace(/<[^>]+>/g, '').trim())
const quote: FollowUpQuote = { canContinue: true, reason: null, answeredQuestions: 1, unansweredQuestions: 5, freshCredits: 14, followUpCredits: 12, depth: 'standard' }

describe('header: one status label, one filled button, no sticky bar', () => {
  const html = render()
  it('shows the question, a quiet meta line, and exactly one status label', () => {
    expect(html).toContain('Does microfinance increase women’s income?')
    expect(html).toContain('Deep · 28 Nov 2026 · 12 sources cited · 5 credits used')
    expect(html).toMatch(/data-testid="status-label"[^>]*><span[^>]*>Partly answered<\/span>/)
    expect(html).not.toContain('Complete: some questions need more evidence')
    expect(html).not.toContain('data-testid="status-badge"')
  })
  it('puts the evidence strength next to the status as plain text, not a pill', () => {
    expect(html).toMatch(/Partly answered<\/span><span class="text-slate-600"> · Evidence strength: Not enough evidence<\/span>/)
    expect(html).not.toContain('Weak support')
  })
  it('has one filled button; with unresearched questions that cannot be continued it is Export report', () => {
    expect(primaryButtons(html)).toEqual(['Export report'])
  })
  it('makes it "Research remaining N questions" when the run can be continued, and says what it costs', () => {
    const stopped = render(referenceSession({ status: 'Stopped', statusReason: 'Stopped: source limit reached' }), { followUpQuote: quote, onContinue: () => {} })
    expect(primaryButtons(stopped)).toEqual(['Research remaining 5 questions'])
    expect(stopped).toContain('Uses 12 credits; unused credits are returned.')
  })
  it('has no sticky action bar and no right-hand panel with tabs', () => {
    expect(html).not.toContain('aria-label="Next steps"')
    expect(html).not.toContain('sticky bottom-0')
    expect(html).not.toContain('role="tablist"')
    expect(html).not.toContain('aria-label="Research panel"')
    expect(html).not.toContain('Activity')
  })
  it('keeps the other actions in More', () => {
    expect(html).toMatch(/aria-haspopup="menu"[^>]*aria-expanded="false"[^>]*>(?:(?!<\/button>).)*More/s)
    expect(html).not.toContain('Find gaps')               // inside the closed menu
    expect(html).not.toContain('Download evidence package')
  })
  it('opens the sources drawer from "Sources (143)", the one total', () => {
    expect(html).toContain('Sources (143)')
  })
})

describe('the answer', () => {
  const html = render()
  it('shows the bottom line once, with its citation chip, and the key findings without repeating it', () => {
    expect(html.match(new RegExp(BOTTOM_LINE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))).toHaveLength(1)
    expect(html).toMatch(/aria-label="Source 1: Paper c1\./)
    expect(html).toContain('Microfinance is the provision of small loans')
  })
  it('puts one deduplicated line for the three identical notices, with its count, and the abstract-only note as plain text', () => {
    const block = html.slice(at(html, 'data-testid="keep-in-mind"'), at(html, 'id="key-findings"'))
    expect(block.match(/<li>/g)).toHaveLength(2)
    expect(block).toContain('3 findings were discarded because they lacked evidence provenance.')
    expect(block).toContain('judged from their abstract only')
    expect(block).not.toContain('Weak support')
    expect(html.match(/no evidence provenance/g)).toBeNull()
  })
  it('puts at most three notice lines in view and the rest behind Details', () => {
    const many = referenceSession()
    many.result!.limitations = ['One.', 'Two.', 'Three.', 'Four.', 'Five.']
    const out = render(many)
    expect(out).toContain('Details (2 more)')
    expect(out).not.toContain('>Four.<')
  })
  it('is in the order: header, bottom line, key findings, evidence against, evidence by question, gaps, method', () => {
    const order = ['id="bottom-line"', 'id="key-findings"', 'id="evidence-against"', 'id="evidence-by-question"', 'id="gaps"', 'id="how-researched"'].map(n => at(html, n))
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })
})

describe('evidence that points the other way', () => {
  const html = render()
  it('is one section, collapsed, with the count and the first item as a preview', () => {
    const section = html.slice(at(html, 'id="evidence-against"'), at(html, 'id="evidence-by-question"'))
    expect(section).toContain('Evidence that points the other way or finds no effect')
    expect(section).toContain('(6)')
    expect(section).toMatch(/aria-expanded="false"/)
    expect(section).toContain('income fell after borrowing')
    expect(section).toContain('5 more')
  })
  it('is not the old orange and blue cards', () => {
    expect(html).not.toContain('Contradicting evidence')
    expect(html).not.toContain('No effect found')
    expect(html).not.toContain('border-orange-200')
    expect(html).not.toContain('border-sky-200')
  })
})

describe('evidence by question', () => {
  const html = render()
  const section = html.slice(at(html, 'id="evidence-by-question"'), at(html, 'id="gaps"'))
  it('is a collapsed accordion with a count, not a card grid', () => {
    expect(section.match(/aria-expanded="false"/g)).toHaveLength(4)
    expect(section).toContain('15 sources accepted')
    expect(section).not.toContain('md:grid-cols-2')
  })
  it('lists the questions not researched once, as muted lines', () => {
    expect(section).toContain('2 questions not researched')
    expect(section.match(/Not researched yet/g)).toHaveLength(2)
  })
  it('has no question chip row', () => {
    expect(html).not.toContain('<ol aria-label="Questions"')
  })
})

describe('gaps and method', () => {
  const html = render()
  it('puts the gaps and the method behind collapsed headings', () => {
    expect(html).toMatch(/aria-expanded="false"[^>]*>\s*<span>What this does not cover/)
    expect(html).toMatch(/aria-expanded="false"[^>]*>\s*<span>How this was researched/)
    expect(html).not.toContain('Technical details')
    expect(html).not.toContain('EmptyUnconfirmed')
  })
  it('does not repeat in the gaps a question already listed as not researched', () => {
    const open = render(referenceSession(), {})
    expect(open).not.toContain('Not reached before the research stopped.')
  })
})

describe('sections that are empty are not rendered', () => {
  it('no contradicting evidence, no gaps: no such sections, no "0 items"', () => {
    const quiet = { ...referenceReport, conflicts: [], noEffect: [], gaps: [] }
    const html = render(referenceSession(), { report: quiet })
    expect(html).not.toContain('Evidence that points the other way')
    expect(html).not.toContain('What this does not cover')
    expect(html).not.toMatch(/\(0\)/)
  })
})

describe('status', () => {
  it('a completed run with everything answered says Complete and has no banner', () => {
    const done = referenceSession()
    done.result!.questions = done.result!.questions.map(q => ({ ...q, verdict: 'Answered' as const }))
    const html = render(done)
    expect(html).toMatch(/data-testid="status-label"[^>]*><span[^>]*>Complete<\/span>/)
    expect(html).not.toContain('data-testid="status-banner"')
  })
  it('a stopped run says so in one label and one banner line above the answer', () => {
    const html = render(referenceSession({ status: 'Stopped', completionNote: 'The research reached its limit before every question was answered.' }))
    expect(html).toMatch(/data-testid="status-label"[^>]*><span[^>]*>Stopped early: budget reached<\/span>/)
    const banner = at(html, 'data-testid="status-banner"')
    expect(banner).toBeLessThan(at(html, 'id="bottom-line"'))
    expect(html).toContain('The research reached its limit before every question was answered.')
  })
  it('failed and cancelled runs get their own label and banner', () => {
    expect(render(referenceSession({ status: 'Failed', completionNote: 'It broke.' }))).toMatch(/<span[^>]*>Failed<\/span>/)
    expect(render(referenceSession({ status: 'Cancelled' }))).toMatch(/<span[^>]*>Cancelled<\/span>/)
  })
})

describe('a run whose results were off-topic (NeedsReview)', () => {
  const off = referenceSession({
    status: 'NeedsReview', creditsUsed: 0, completionNote: 'Most searches returned papers about a different subject, so no answer is given.',
  })
  off.result!.questions = off.result!.questions.map((x: EvidenceQuestion) => ({ ...x, verdict: 'OffTopic' as const, verdictLabel: 'Results off-topic', acceptedSources: 0, offTopicQuery: '"Generative AI tool use" definition' }))
  const html = render(off, { followUpQuote: { ...quote, canContinue: false, canRetryFree: true }, onContinue: () => {}, onRetry: () => {}, report: { ...referenceReport, bottomLine: [], sections: [], conflicts: [], noEffect: [], references: [] } })
  it('shows the failure, the queries used, and a free retry as the one filled button', () => {
    expect(html).toContain('Results look off-topic')
    expect(html).toContain('&quot;Generative AI tool use&quot; definition')
    expect(primaryButtons(html)).toEqual(['Retry search · free'])
    expect(html).toContain('Uses no credits: the search failed on our side.')
  })
  it('never offers the paid "Research remaining", an export or a save', () => {
    expect(html).not.toContain('Research remaining')
    expect(html).not.toContain('Export report')
    expect(html).not.toContain('Save accepted sources')
  })
})

describe('the sources drawer, opened', () => {
  const html = render(referenceSession(), { initialDrawerOpen: true })
  it('is a labelled modal dialog with one total', () => {
    expect(html).toMatch(/<aside[^>]*role="dialog"[^>]*aria-modal="true"/)
    expect(html).toContain('Sources (143)')
  })
  it('has chips that add up to the total, with an Other chip', () => {
    const chips = [...html.matchAll(/aria-pressed="(?:true|false)"[^>]*>([A-Za-z -]+) <span class="tabular-nums">(\d+)</g)].map(m => [m[1], Number(m[2])] as const)
    const all = chips.find(c => c[0] === 'All')![1]
    const parts = chips.filter(c => c[0] !== 'All')
    expect(all).toBe(143)
    expect(parts.map(c => c[0])).toEqual(['Cited', 'Contradicts', 'No effect', 'Off-topic', 'Left out', 'Other'])
    expect(parts.reduce((n, c) => n + c[1], 0)).toBe(143)
  })
  it('is full-screen on a phone and 480px wide from md up', () => {
    expect(html).toMatch(/<aside[^>]*class="[^"]*w-full[^"]*md:w-\[480px\]/)
  })
})

describe('colour', () => {
  const html = render(referenceSession(), { initialDrawerOpen: true })
  it('has no green "Supports" badge and no tinted section cards', () => {
    expect(html).not.toContain('Supports')
    expect(html).not.toContain('bg-emerald-50')
    expect(html).not.toContain('bg-purple-tint/40')
    expect(html).not.toContain('border-orange-200')
    expect(html).not.toContain('bg-amber-50')
  })
})

describe('what a page with no report offers', () => {
  it('shows the key findings from the session when the report is unavailable, each with its chip', () => {
    const s = referenceSession()
    s.result!.keyFindings = [{ statement: 'Loans raised incomes in two studies.', evidenceQuestionId: 'q1', supportingSourceIds: ['c1'], contradictingSourceIds: [], strength: 'Moderate', scope: '', caveats: [] }]
    const html = render(s, { report: null, reportFailed: true, onRetryReport: () => {}, onGenerateReport: () => {} })
    expect(html).toContain('Loans raised incomes in two studies.')
    expect(html).toMatch(/aria-label="Source 1: Paper c1\./)
    expect(html).toContain('Generate report')
  })
})

describe('the source panel', () => {
  const questions: EvidenceQuestion[] = referenceSession().result!.questions
  const row = (over: Partial<EvidenceSource>): EvidenceSource => ({ ...referenceRows[0], ...over })
  const detail = (quotes: (string | null)[]) => {
    const [source] = mergeSourceRows(quotes.map(q => row({ id: 'z', title: 'A very particular paper title', quote: q, doi: '10.1/z' })))
    return renderToStaticMarkup(<SourceDetail source={source} questions={questions} busy={false} added={false} onAdd={() => {}} onUse={() => {}} onExclude={() => {}} onRestore={() => {}} />)
  }
  it('keeps the selected source title pinned at the top of the panel', () => {
    expect(detail(['A passage.'])).toMatch(/class="[^"]*\bsticky\b[^"]*"[^>]*>\s*<h3[^>]*>A very particular paper title/)
  })
  it('shows overlapping supporting quotes once, keeping the longer one', () => {
    const long = 'Usability was positively associated with satisfaction among first-year students.'
    const out = detail(['Usability was positively associated with satisfaction', long, long])
    expect(out.match(/<blockquote/g)).toHaveLength(1)
    expect(out).toContain(long)
  })
  it('says why an off-topic source is not used', () => {
    const [off] = mergeSourceRows([referenceRows.find(r => r.id === 'o1')!])
    const out = renderToStaticMarkup(<SourceDetail source={off} questions={questions} busy={false} added={false} onAdd={() => {}} onUse={() => {}} onExclude={() => {}} onRestore={() => {}} />)
    expect(out).toContain('Off-topic: not about your question')
    expect(out).toContain('About a different subject.')
  })
})
