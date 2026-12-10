// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { prismaFlowFixture } from '../../test/prismaFixture'
import type { PrismaBoxRecords, PrismaChecklist } from '../../types/prisma'

const api = vi.hoisted(() => ({
  flow: vi.fn(),
  snapshots: vi.fn(),
  snapshot: vi.fn(),
  boxRecords: vi.fn(),
  recordSnapshot: vi.fn(),
  numbersCsv: vi.fn(),
  searchLogCsv: vi.fn(),
  figureDocx: vi.fn(),
  checklist: vi.fn(),
  saveChecklistInputs: vi.fn(),
  checklistDocx: vi.fn(),
}))
vi.mock('../../api/prisma', () => ({ prismaApi: api, prismaUnreconciled: () => null }))

import PrismaView from './PrismaView'

const records = (boxId: string, n: number): PrismaBoxRecords => ({
  boxId, line: null, label: 'Reports excluded', total: n,
  records: Array.from({ length: n }, (_, i) => ({
    id: `r${i}`, title: `Excluded study ${i}`, authors: 'Smith J', year: '2021', origin: 'PubMed',
    reason: i < 6 ? 'Wrong population (Adults)' : 'Wrong publication type', decidedBy: 'Reviewer A', decidedAt: '2026-11-20T10:00:00Z',
  })),
})

const renderView = (step = 'screening-ft') => render(
  <MemoryRouter initialEntries={[`/app/systematic-review/r1?step=${step}`]}>
    <PrismaView reviewId="r1" reviewTitle="Apps for revision" onClose={() => {}} />
  </MemoryRouter>,
)

beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset())
  api.flow.mockResolvedValue(prismaFlowFixture())
  api.snapshots.mockResolvedValue({ latest: null, outOfDate: false, changes: [], history: [] })
  api.boxRecords.mockImplementation(async (_: string, boxId: string) => records(boxId, 8))
})

afterEach(cleanup)

describe('PrismaView', () => {
  it('ends with the sticky footer: the counts status and Export bundle as the only purple action', async () => {
    renderView()
    const footer = await screen.findByTestId('step-footer')
    expect(await within(footer).findByText('All counts reconcile · 4 studies included')).toBeTruthy()
    const primary = within(footer).getByRole('button', { name: 'Export bundle' }) as HTMLButtonElement
    expect(primary.disabled).toBe(false)
    const purple = screen.getAllByRole('button').filter(b => (b.getAttribute('class') ?? '').split(/\s+/).includes('bg-purple-accent'))
    expect(purple).toEqual([primary])
    // In the overlay there is no Back in the footer: the header's close does that.
    expect(within(footer).queryByRole('button', { name: /Back/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Close PRISMA view' })).toBeTruthy()
  })

  it('as a workspace tab, puts Back in the footer and drops the close button', async () => {
    render(
      <MemoryRouter initialEntries={['/app/systematic-review/r1?step=dedup']}>
        <PrismaView reviewId="r1" reviewTitle="Apps" onClose={() => {}} backLabel="Back to Deduplication & filters" />
      </MemoryRouter>,
    )
    const footer = await screen.findByTestId('step-footer')
    expect(within(footer).getByRole('button', { name: 'Back to Deduplication & filters' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Close PRISMA view' })).toBeNull()
  })

  it('shows every box with its number and an accessible name, and a green counts check', async () => {
    renderView()
    expect(await screen.findByRole('button', { name: /^Records screened: 85/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Reports assessed for eligibility: 13/ })).toBeTruthy()
    expect(screen.getByText('All counts reconcile')).toBeTruthy()
    // The workspace's current step is highlighted (named for screen readers too).
    expect(screen.getByRole('button', { name: /^Reports excluded: 8\. Current step/ })).toBeTruthy()
  })

  it('opens the records behind a box, and the list has exactly the box count', async () => {
    renderView()
    fireEvent.click(await screen.findByRole('button', { name: /^Reports excluded: 8/ }))
    const drawer = await screen.findByRole('dialog', { name: /Reports excluded/ })
    await waitFor(() => expect(within(drawer).getAllByRole('listitem')).toHaveLength(8))
    expect(within(drawer).getByText('(8)')).toBeTruthy()
    expect(within(drawer).getAllByText(/Reviewer A/).length).toBeGreaterThan(0)
    fireEvent.change(within(drawer).getByLabelText('Search these records'), { target: { value: 'publication' } })
    expect(within(drawer).getAllByRole('listitem')).toHaveLength(2)
    expect(api.boxRecords).toHaveBeenCalledWith('r1', 'reportsExcluded', null)
  })

  it('B1: a box that counts records skipped at fetch shows the full count and says they are not stored', async () => {
    api.boxRecords.mockImplementation(async (_: string, boxId: string) => ({
      ...records(boxId, 8), notStored: 4,
      notStoredNote: '4 record(s) counted here were returned again by a database that had already given them, so they were skipped at fetch and are not stored separately.',
    }))
    renderView()
    fireEvent.click(await screen.findByRole('button', { name: /^Reports excluded: 8/ }))
    const drawer = await screen.findByRole('dialog', { name: /Reports excluded/ })
    await waitFor(() => expect(within(drawer).getAllByRole('listitem')).toHaveLength(8))
    expect(within(drawer).getByText('(12)')).toBeTruthy()
    expect(within(drawer).getByText(/not stored separately/)).toBeTruthy()
  })

  it('opens a box from the keyboard', async () => {
    renderView()
    const box = await screen.findByRole('button', { name: /^Records excluded: 69/ })
    act(() => box.focus())
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(await screen.findByRole('dialog', { name: /Reports excluded|Records excluded/ })).toBeTruthy()
  })

  it('shows stages not yet reached as "Not yet reached", never as zero', async () => {
    api.flow.mockResolvedValue(prismaFlowFixture({ complete: false }, { notReached: true }))
    renderView()
    expect(await screen.findByRole('button', { name: /^Reports assessed for eligibility: Not yet reached/ })).toBeTruthy()
  })

  it('blocks exports and names the box when the counts do not reconcile', async () => {
    api.flow.mockResolvedValue(prismaFlowFixture({
      reconciled: false, complete: false,
      issues: [{ rule: 'every excluded report has a reason', severity: 'error', boxId: 'reportsExcluded', message: '1 excluded report(s) have no exclusion reason (Unassigned reason).', fix: 'Give each one a reason.' }],
    }))
    renderView()
    expect((await screen.findAllByText('Counts do not reconcile')).length).toBe(2) // the badge and the footer
    expect(screen.getByText(/Unassigned reason/)).toBeTruthy()
    const footer = screen.getByTestId('step-footer')
    expect((within(footer).getByRole('button', { name: 'Export bundle' }) as HTMLButtonElement).disabled).toBe(true)
    expect(within(footer).getByText('Fix the counts check before exporting.')).toBeTruthy()
    expect(within(footer).getByText('Counts do not reconcile')).toBeTruthy()
    expect((screen.getByRole('button', { name: /More formats/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /^Reports excluded: 8\. Counts check: needs attention/ })).toBeTruthy()
  })

  it('says the diagram is out of date since the exported snapshot, with what changed', async () => {
    api.snapshots.mockResolvedValue({
      latest: { id: 's1', trigger: 'Export', createdAt: '2026-11-28T09:00:00Z', reconciled: true, included: 5, studies: 4 },
      outOfDate: true,
      changes: [{ boxId: 'included', label: 'Studies included in review', then: 5, now: 4 }],
      history: [{ id: 's1', trigger: 'Export', createdAt: '2026-11-28T09:00:00Z', reconciled: true, included: 5, studies: 4 }],
    })
    renderView()
    expect(await screen.findByText(/Diagram out of date/)).toBeTruthy()
    expect(screen.getByText('Studies included in review: 5 → 4')).toBeTruthy()
  })

  it('offers the same numbers as a table, each row opening its records', async () => {
    renderView()
    fireEvent.click(await screen.findByRole('tab', { name: 'Table' }))
    const table = screen.getAllByRole('table')[0]
    const row = within(table).getByRole('rowheader', { name: /Records screened/ }).closest('tr')!
    expect(within(row).getByText('85')).toBeTruthy()
    expect(within(table).getByText('Scopus')).toBeTruthy()
  })

  it('shows checklist items with where they are reported, and asks the student for what only they can answer', async () => {
    const checklist: PrismaChecklist = {
      items: [
        { id: '16a', section: 'Results', topic: 'Study selection', text: 'Describe the results of the search.', status: 'Reported', location: 'Results', evidence: 'Figure 1 shows the PRISMA 2020 flow diagram.', needsStudentInput: false, inputKey: null, note: null },
        { id: '25', section: 'Other information', topic: 'Support', text: 'Describe sources of support.', status: 'NotReported', location: null, evidence: null, needsStudentInput: true, inputKey: 'funding', note: 'Only you can provide this.' },
      ],
      reported: 1, partial: 0, notReported: 1, notApplicable: 0, hasManuscript: true, inputs: {}, protocolRegistrationEnabled: false,
    }
    api.checklist.mockResolvedValue(checklist)
    renderView()
    fireEvent.click(await screen.findByRole('tab', { name: 'PRISMA checklist' }))
    expect(await screen.findByText(/In Results:/)).toBeTruthy()
    expect(screen.getByLabelText('Funding and support')).toBeTruthy()
    expect(screen.getAllByText('Not reported').length).toBeGreaterThan(0)
  })
})
