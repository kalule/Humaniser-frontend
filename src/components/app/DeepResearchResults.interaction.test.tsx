// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DeepResearchSession, FollowUpQuote, VerifiedEvidencePackage } from '../../api/deepResearch'

vi.mock('../../api/deepResearch', async (orig) => {
  const actual = await orig<typeof import('../../api/deepResearch')>()
  return { ...actual, deepResearchApi: { ...actual.deepResearchApi, evidencePackage: vi.fn(), academicReport: vi.fn() } }
})
import { deepResearchApi } from '../../api/deepResearch'
import { DeepResearchResults } from './DeepResearchResults'
import { AcademicReportView } from './AcademicReportCard'
import { referenceReport, referenceRows, referenceSession } from '../../test/deepResearchReferenceFixture'

const pkg = {
  usage: { searches: 3, providerCalls: 9, llmCalls: 5, inputTokens: 0, outputTokens: 0, estimatedLlmCostUsd: 0, elapsedSeconds: 64 },
  searchCoverage: [{ questionId: 'q1', query: 'microfinance AND women AND income', intent: 'main', contradictionSearch: false, newCandidates: 40, duplicates: 3,
    providers: [{ provider: 'DOAJ', outcome: 'EmptyUnconfirmed', results: 0, detail: null }, { provider: 'OpenAlex', outcome: 'Results', results: 100, detail: null }] }],
} as unknown as VerifiedEvidencePackage

const quote: FollowUpQuote = { canContinue: true, reason: null, answeredQuestions: 1, unansweredQuestions: 2, freshCredits: 14, followUpCredits: 7, depth: 'deep' }

const setup = (over: Partial<React.ComponentProps<typeof DeepResearchResults>> = {}, session: DeepResearchSession = referenceSession()) => {
  const spies = { onExport: vi.fn(), onFollowUp: vi.fn(), onNew: vi.fn(), onContinue: vi.fn(), onExportReport: vi.fn(), onAdd: vi.fn(async () => {}) }
  const user = userEvent.setup()
  render(
    <DeepResearchResults session={session} rows={referenceRows} busyId={null} addedIds={new Set()} onDecide={async () => {}} onAdd={spies.onAdd} onUse={() => {}}
      onExport={spies.onExport} exporting={false} onFollowUp={spies.onFollowUp} onNew={spies.onNew} report={referenceReport}
      onExportReport={spies.onExportReport} onContinue={spies.onContinue} {...over} />,
  )
  return { user, ...spies }
}

beforeEach(() => { vi.mocked(deepResearchApi.evidencePackage).mockResolvedValue(pkg) })
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('accordions', () => {
  it('opens a question to a compact list of its sources, and closes it again', async () => {
    const { user } = setup()
    const row = screen.getByRole('button', { name: /What is microfinance\?/ })
    expect(row.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('Paper c2')).toBeNull()
    await user.click(row)
    expect(row.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Paper c2')).toBeTruthy()
    await user.click(row)
    expect(row.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('Paper c2')).toBeNull()
  })

  it('shows the evidence against as a preview, then in full, with a no-effect item that has only a title, year and chip', async () => {
    const { user } = setup()
    const toggle = screen.getByRole('button', { name: /Evidence that points the other way/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByText(/Reported findings that disagree/)).toBeTruthy()       // the first item, as a preview
    expect(screen.queryByText(/Paper n1/)).toBeNull()
    await user.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    const list = document.getElementById('evidence-against-body')!
    expect(within(list).getAllByText('No effect')).toHaveLength(4)
    expect(within(list).getByText(/Paper n1 \(2020\)/)).toBeTruthy()
    expect(list.textContent).not.toContain('Found no effect on')
  })

  it('the method and the gaps open too; provider diagnostics sit behind "Technical details"', async () => {
    const { user } = setup()
    await user.click(within(document.getElementById('how-researched')!).getByRole('button', { name: /How this was researched/ }))
    expect(await screen.findByText('microfinance AND women AND income')).toBeTruthy()
    expect(screen.queryByTestId('provider-diagnostics')).toBeNull()
    expect(screen.queryByText(/EmptyUnconfirmed/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Technical details' }))
    expect(screen.getByTestId('provider-diagnostics').textContent).toContain('DOAJ: EmptyUnconfirmed')
    await user.click(screen.getByRole('button', { name: /What this does not cover/ }))
    expect(screen.getByText(/Partly answered\. Needs 2 strong or moderate/)).toBeTruthy()
  })
})

describe('the sources drawer', () => {
  it('opens at the right source from a citation chip, marks it, and Esc closes it', async () => {
    const { user } = setup()
    const chip = screen.getByRole('button', { name: /^Source 1: Paper c1\./ })
    await user.click(chip)
    const drawer = screen.getByRole('dialog', { name: /Sources/ })
    expect(drawer).toBeTruthy()
    expect(drawer.querySelector('#drawer-source-c1')!.getAttribute('aria-current')).toBe('true')
    expect(drawer.querySelector('#drawer-source-c2')!.hasAttribute('aria-current')).toBe(false)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens from "Sources (143)" in the header, with chips that add up to the total', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Sources (143)' }))
    const drawer = screen.getByRole('dialog')
    const group = within(drawer).getByRole('group', { name: 'Filter sources' })
    const n = (label: string) => Number(within(group).getByRole('button', { name: new RegExp(`^${label} \\d+$`) }).textContent!.match(/(\d+)$/)![1])
    const parts = ['Cited', 'Contradicts', 'No effect', 'Off-topic', 'Left out', 'Other'].map(n)
    expect(n('All')).toBe(143)
    expect(parts.reduce((a, b) => a + b, 0)).toBe(143)
    await user.click(within(group).getByRole('button', { name: /^Contradicts/ }))
    expect(within(drawer).getAllByRole('listitem').filter(li => li.hasAttribute('data-source-id'))).toHaveLength(2)
  })

  it('shows the same numbers in the header, the drawer and "How this was researched"', async () => {
    const { user } = setup()
    expect(screen.getByTestId('meta-line').textContent).toContain('12 sources cited')
    await user.click(within(document.getElementById('how-researched')!).getByRole('button', { name: /How this was researched/ }))
    const dl = document.querySelector('dl[aria-label="Where the sources went"]')!
    const fig = (label: string) => Number(within(dl as HTMLElement).getByText(label).nextElementSibling!.textContent)
    expect(fig('Found')).toBe(143)
    expect(fig('Cited')).toBe(12)
    expect(fig('Accepted')).toBe(42)
    await user.click(screen.getByRole('button', { name: 'Sources (143)' }))
    const all = within(screen.getByRole('dialog')).getByRole('button', { name: /^All \d+$/ })
    expect(all.textContent).toContain('143')
  })

  it('the References block and the drawer render the same list component', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: /^References/ }))
    const refs = document.getElementById('references-body')!
    expect(refs.querySelectorAll('li[data-source-id]')).toHaveLength(12)
    expect(refs.querySelector('#ref-c1')).toBeTruthy()
  })

  it('Cite adds the source to the references', async () => {
    const { user, onAdd } = setup()
    await user.click(screen.getByRole('button', { name: 'Sources (143)' }))
    const row = within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Cite' })[0]
    await user.click(row)
    expect(onAdd).toHaveBeenCalledTimes(1)
  })
})

describe('the More menu', () => {
  it('holds export (when it is not the primary action), find gaps, save, the evidence package, edit, new and the full report', async () => {
    const { user } = setup({ followUpQuote: quote }, referenceSession({ status: 'Stopped' }))
    expect(screen.getByRole('button', { name: /Research remaining 2 questions/ })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /More/ }))
    const items = screen.getAllByRole('menuitem').map(i => i.textContent)
    expect(items).toEqual(['Export report', 'Find gaps (5)', 'Save cited papers (12)', 'Save all accepted papers (42)', 'Download evidence package', 'Start new research from this', 'Edit question', 'New research', 'Full academic report'])
  })

  it('runs the action it names, and closes', async () => {
    const { user, onExport, onFollowUp, onNew, onExportReport } = setup({ followUpQuote: quote }, referenceSession({ status: 'Stopped' }))
    const open = () => user.click(screen.getByRole('button', { name: /More/ }))
    await open(); await user.click(screen.getByRole('menuitem', { name: 'Download evidence package' }))
    expect(onExport).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).toBeNull()
    await open(); await user.click(screen.getByRole('menuitem', { name: 'Edit question' }))
    expect(onFollowUp).toHaveBeenCalledTimes(1)
    await open(); await user.click(screen.getByRole('menuitem', { name: 'New research' }))
    expect(onNew).toHaveBeenCalledTimes(1)
    await open(); await user.click(screen.getByRole('menuitem', { name: 'Export report' }))
    expect(onExportReport).toHaveBeenCalledTimes(1)
  })

  it('Save cited papers saves only the cited ones; Save all accepted papers saves the rest too', async () => {
    const onAddMany = vi.fn(async () => {})
    const { user } = setup({ onAddMany })
    await user.click(screen.getByRole('button', { name: /More/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Save cited papers (12)' }))
    expect(onAddMany).toHaveBeenCalledTimes(1)
    expect((onAddMany.mock.calls[0] as unknown as [string[]])[0]).toHaveLength(12)

    await user.click(screen.getByRole('button', { name: /More/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Save all accepted papers (42)' }))
    expect((onAddMany.mock.calls[1] as unknown as [string[]])[0]).toHaveLength(42)
  })

  it('Esc closes it; Export is the filled button instead when nothing can be continued', async () => {
    const { user } = setup()
    expect(screen.getByRole('button', { name: 'Export report' }).getAttribute('data-primary')).toBe('true')
    await user.click(screen.getByRole('button', { name: /More/ }))
    expect(screen.queryByRole('menuitem', { name: 'Export report' })).toBeNull()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('the primary button continues the research', async () => {
    const { user, onContinue } = setup({ followUpQuote: quote }, referenceSession({ status: 'Stopped' }))
    await user.click(screen.getByRole('button', { name: /Research remaining 2 questions/ }))
    expect(onContinue).toHaveBeenCalledTimes(1)
  })

  it('read-only (R7): nothing continues the run; export is the filled button instead', () => {
    setup({ followUpQuote: quote, readOnly: true }, referenceSession({ status: 'Stopped' }))
    expect(screen.queryByRole('button', { name: /Research remaining/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Export report' }).getAttribute('data-primary')).toBe('true')
  })
})

describe('the table of contents', () => {
  it('lists the sections, and a jump opens a collapsed one and scrolls to it', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    const { user } = setup()
    const nav = screen.getByRole('navigation', { name: 'On this page' })
    expect(within(nav).getAllByRole('button').map(b => b.textContent)).toEqual(['Bottom line', 'Key findings', 'Evidence against', 'Evidence by question', 'Gaps', 'How this was researched'])
    const against = screen.getByRole('button', { name: /Evidence that points the other way/ })
    expect(against.getAttribute('aria-expanded')).toBe('false')
    await user.click(within(nav).getByRole('button', { name: 'Evidence against' }))
    expect(against.getAttribute('aria-expanded')).toBe('true')
    await vi.waitFor(() => expect(scroll).toHaveBeenCalled())
  })

  it('is also a "Jump to" menu for narrow screens', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: /Jump to/ }))
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toContain('Key findings')
  })
})

describe('the full academic report failing', () => {
  const failed = (error: string) => render(
    <AcademicReportView report={{ sessionId: 's', status: 'Failed', markdown: null, tier: null, keptSources: 0, wordCount: 0, notes: [], error, generatedAt: null, credits: 5 }}
      canWrite busy={false} exporting={false} open={false} onRequest={() => {}} onDownload={() => {}} onToggle={() => {}} />,
  )
  it('shows one line and Try again; the validator codes are in a collapsed block', async () => {
    failed('[BackgroundAsEffect] The background states an effect. [DuplicateSentence] A sentence repeats. (and 6 more)')
    expect(screen.getByRole('alert').textContent).toBe('The report didn’t pass automatic checks and wasn’t saved.')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    const details = document.querySelector('details')!
    expect(details.open).toBe(false)
    expect(details.textContent).toContain('[BackgroundAsEffect]')
    expect(screen.getByRole('alert').textContent).not.toContain('BackgroundAsEffect')
  })
  it('a plain-words reason is shown as it is', () => {
    failed('A full report needs at least 3 verified sources.')
    expect(screen.getByRole('alert').textContent).toContain('at least 3 verified sources')
    expect(document.querySelector('details')).toBeNull()
  })
})
