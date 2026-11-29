// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { EvidenceCell, Matrix, MatrixCell, MatrixColumn, MatrixStudy } from '../../lib/literatureMatrix'
import { studyLabel } from '../../lib/literatureMatrix'

const api = { studies: vi.fn(), latestRun: vi.fn(), evidence: vi.fn(), updateCell: vi.fn(), export: vi.fn(), remove: vi.fn(), bulkVerify: vi.fn(), removeStudy: vi.fn() }
vi.mock('../../api/literatureMatrix', () => ({ literatureMatrixApi: api }))
const download = vi.fn()
vi.mock('../../lib/utils', async orig => ({ ...(await orig<typeof import('../../lib/utils')>()), downloadBlob: (...a: unknown[]) => download(...a) }))
const { MatrixWorkspace } = await import('./MatrixWorkspace')

const SPEC: [string, string][] = [
  ['aim', 'Aim'], ['research_questions', 'Research questions'], ['context', 'Context and setting'], ['theory', 'Theory'], ['design', 'Methodology'],
  ['sample', 'Sample'], ['data_collection', 'Data collection'], ['analysis', 'Analysis'], ['findings', 'Key findings'], ['outcome_timing', 'Outcomes and timing'],
  ['limitations', 'Limitations'], ['recommendations', 'Recommendations'], ['future_research', 'Future research'], ['relevance', 'Relevance'],
]
const columns: MatrixColumn[] = SPEC.map(([key, label], i) => ({ id: `col-${key}`, key, label, instruction: '', isCustom: false, isInterpretation: key === 'relevance', ordinal: i, isVisible: true }))
const matrix = { id: 'm1', name: 'Review: leadership', researchQuestion: 'How does leadership relate to productivity?', columns, creditsPerStudy: 3, consentAccepted: true, extractionAvailable: true } as unknown as Matrix

const cell = (key: string, extra: Partial<MatrixCell> = {}): MatrixCell => ({
  columnId: `col-${key}`, key, value: `Value of ${key}`, status: 'AbstractOnly', verified: false, edited: false, aiValue: `Value of ${key}`, aiStatus: 'AbstractOnly',
  confidence: 'high', flag: null, passages: 1, ...extra,
})
const study = (id: string, extra: Partial<MatrixStudy> = {}): MatrixStudy => ({
  id, documentId: `d-${id}`, title: `Study ${id}`, authors: ['Smith'], year: 2020, journal: null, doi: `10.1/${id}`, docType: 'Journal Article', sourceDeleted: false, material: 'Abstract',
  uploadedFileName: null, possibleDuplicateOfId: null, possibleDuplicateReason: null, design: null, notes: null, extractionState: 'NotExtracted', provenance: [], addedAt: '',
  extractionError: null, cells: [], themes: [], ...extra,
})
const extracted = study('a', {
  extractionState: 'Extracted',
  cells: [
    cell('aim'),
    cell('context', { confidence: 'low' }),
    cell('design', { status: 'Uncertain', flag: 'passage_not_found' }),
    cell('sample', { edited: true, status: 'UserSupplied', value: 'My own sample', aiValue: 'Value of sample' }),
    cell('findings', { verified: true }),
    cell('limitations', { value: null, status: 'NotReported', aiValue: null, passages: 0 }),
  ],
})
const pending = study('b')
const rowA = `${studyLabel(extracted)}`

const evidenceFor = (key: string, extra: Partial<EvidenceCell> = {}): EvidenceCell => ({
  columnId: `col-${key}`, key, label: key, isInterpretation: false, value: `Value of ${key}`, status: 'AbstractOnly', verified: false, verifiedAt: null, researcherValue: null,
  researcherEditedAt: null, aiValue: `Value of ${key}`, aiStatus: 'AbstractOnly', confidence: 'high', flag: null, aiModel: 'm', promptVersion: 'v', aiExtractedAt: null,
  passages: [{ text: 'We set out to study leadership styles', basis: 'FullText', locator: 'p. 3' }], ...extra,
} as unknown as EvidenceCell)

const noop = () => undefined
const open = (props: Record<string, unknown> = { embedded: true, evidence: true }) =>
  render(<MatrixWorkspace matrix={matrix} onMatrixChange={noop} onDeleted={props.onDeleted as () => void ?? noop} {...props} />)

beforeEach(() => {
  api.studies.mockResolvedValue({ items: [extracted, pending], total: 2, page: 1, pageSize: 50 })
  api.latestRun.mockResolvedValue(null)
  api.evidence.mockImplementation(async () => ({ study: extracted, abstract: null, cells: SPEC.map(([k]) => evidenceFor(k, k === 'sample' ? { researcherValue: 'My own sample', status: 'UserSupplied', passages: [] } : {})) }))
  api.updateCell.mockImplementation(async (_s: string, columnId: string, patch: { value?: string }) =>
    evidenceFor(columnId.replace('col-', ''), { value: patch.value ?? '', researcherValue: patch.value ?? '', status: 'UserSupplied', passages: [] }))
  api.export.mockResolvedValue(new Blob(['x']))
  api.remove.mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

const headers = () => within(screen.getByRole('table')).getAllByRole('columnheader').map(h => h.textContent?.replace(/[↑↓]/g, '').trim()).filter(Boolean)
// Headers that are one of the matrix's columns (the Relevance one carries an "AI judgement" caption, so match on the start).
const columnHeaders = () => headers().filter(h => SPEC.some(([, l]) => h!.startsWith(l)))
const table = async () => { await screen.findByRole('table'); return screen.getByRole('table') }

describe('columns', () => {
  it('opens on the six essential columns, with the Study column first', async () => {
    open()
    await table()
    expect(headers()).toEqual(['Study', 'Aim', 'Context and setting', 'Methodology', 'Sample', 'Key findings', 'Limitations', 'Themes', 'Evidence'])
  })

  it('shows all fourteen on request, says which is showing, and goes back', async () => {
    open()
    await table()
    const group = screen.getByRole('group', { name: 'Columns shown' })
    expect(within(group).getByRole('button', { name: /Essential \(6\)/ }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(within(group).getByRole('button', { name: /All 14 columns/ }))
    expect(within(group).getByRole('button', { name: /All 14 columns/ }).getAttribute('aria-pressed')).toBe('true')
    expect(columnHeaders()).toHaveLength(14)
    fireEvent.click(within(group).getByRole('button', { name: /Essential \(6\)/ }))
    expect(columnHeaders()).toHaveLength(6)
  })

  it('does not show the old "Columns (n of n)" dialog button here', async () => {
    open()
    await table()
    expect(screen.queryByRole('button', { name: /^Columns \(/ })).toBeNull()
  })
})

describe('an unextracted row', () => {
  it('is one muted line, not a "Not extracted" pill in every column', async () => {
    open()
    const t = await table()
    expect(within(t).getByText('— not extracted yet')).toBeTruthy()
    expect(within(t).queryAllByText('Not extracted')).toHaveLength(0)
    const cells = within(t).getByText('— not extracted yet').closest('td') as HTMLTableCellElement
    expect(cells.colSpan).toBe(6)
  })
})

describe('the source passage', () => {
  it('opens on a click, shows the quote with where it came from, and shares one fetch across the row', async () => {
    open()
    await table()
    fireEvent.click(screen.getByRole('button', { name: `Show the source passage for Aim for ${rowA}` }))
    const region = await screen.findByRole('region', { name: `Source of Aim for ${rowA}` })
    expect(within(region).getByText(/We set out to study leadership styles/)).toBeTruthy()
    expect(within(region).getByText('Full text, p. 3')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: `Show the source passage for Key findings for ${rowA}` }))
    await screen.findByRole('region', { name: `Source of Key findings for ${rowA}` })
    expect(api.evidence).toHaveBeenCalledTimes(1)   // the second cell of the same study reused the first fetch
  })

  it('closes again, and is announced as expanded', async () => {
    open()
    await table()
    const btn = screen.getByRole('button', { name: `Show the source passage for Aim for ${rowA}` })
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(btn)
    await screen.findByRole('region', { name: `Source of Aim for ${rowA}` })
    fireEvent.click(screen.getByRole('button', { name: `Hide the source passage for Aim for ${rowA}` }))
    expect(screen.queryByRole('region', { name: `Source of Aim for ${rowA}` })).toBeNull()
  })

  it('says plainly when no passage was confirmed', async () => {
    api.evidence.mockResolvedValue({ study: extracted, abstract: null, cells: SPEC.map(([k]) => evidenceFor(k, { passages: [] })) })
    open()
    await table()
    fireEvidenceClick('Aim')
    expect(await screen.findByText(/No supporting passage was confirmed for this value/)).toBeTruthy()
  })

  it('has no Source button on a value that is not there (Not reported)', async () => {
    open()
    await table()
    expect(screen.queryByRole('button', { name: `Show the source passage for Limitations for ${rowA}` })).toBeNull()
    expect(screen.getByRole('button', { name: `Enter a value for Limitations for ${rowA}` })).toBeTruthy()
  })
})

const fireEvidenceClick = (column: string) => fireEvent.click(screen.getByRole('button', { name: `Show the source passage for ${column} for ${rowA}` }))

describe('flags', () => {
  it('marks a low-confidence value and one whose passage could not be confirmed, with the reason', async () => {
    open()
    const t = await table()
    expect(within(t).getByText('Low confidence')).toBeTruthy()
    expect(within(t).getByText('Check this')).toBeTruthy()
    expect(within(t).getByText('The passage given for this value is not in the text, so it was not kept.')).toBeTruthy()
  })

  it('marks a value the researcher edited as theirs, and says the passage is for the extracted one', async () => {
    open()
    const t = await table()
    expect(within(t).getByText('Edited by you')).toBeTruthy()
    expect(within(t).getByText('My own sample')).toBeTruthy()
    fireEvidenceClick('Sample')
    expect(await screen.findByText(/The passage below is for the extracted value, not for yours: “Value of sample”/)).toBeTruthy()
  })

  it('does not hold the model\'s doubts against a value the researcher wrote', async () => {
    api.studies.mockResolvedValue({ items: [study('a', { extractionState: 'Extracted', cells: [cell('sample', { edited: true, status: 'UserSupplied', confidence: 'low', flag: 'passage_not_found' })] })], total: 1, page: 1, pageSize: 50 })
    open()
    const t = await table()
    expect(within(t).queryByText('Low confidence')).toBeNull()
    expect(within(t).queryByText(/passage given for this value is not in the text/)).toBeNull()
  })
})

describe('editing a value', () => {
  it('saves it on leaving the box, marks it edited, and drops the cached passage so the next look is fresh', async () => {
    open()
    await table()
    fireEvidenceClick('Aim')
    await screen.findByRole('region', { name: `Source of Aim for ${rowA}` })
    expect(api.evidence).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: `Edit Aim for ${rowA}` }))
    const box = screen.getByLabelText(`Aim for ${rowA}`)
    fireEvent.change(box, { target: { value: 'My corrected aim' } })
    fireEvent.blur(box)
    await waitFor(() => expect(api.updateCell).toHaveBeenCalledWith('a', 'col-aim', { value: 'My corrected aim' }))
    expect(await screen.findByText('My corrected aim')).toBeTruthy()
    expect(within(await table()).getAllByText('Edited by you').length).toBe(2)   // the sample one, and this

    fireEvidenceClick('Aim')
    await waitFor(() => expect(api.evidence).toHaveBeenCalledTimes(2))
  })

  it('does not save when nothing changed, and Escape cancels', async () => {
    open()
    await table()
    fireEvent.click(screen.getByRole('button', { name: `Edit Aim for ${rowA}` }))
    fireEvent.blur(screen.getByLabelText(`Aim for ${rowA}`))
    expect(api.updateCell).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: `Edit Aim for ${rowA}` }))
    fireEvent.change(screen.getByLabelText(`Aim for ${rowA}`), { target: { value: 'Something else' } })
    fireEvent.keyDown(screen.getByLabelText(`Aim for ${rowA}`), { key: 'Escape' })
    expect(screen.queryByLabelText(`Aim for ${rowA}`)).toBeNull()
    expect(api.updateCell).not.toHaveBeenCalled()
  })

  it('tells the researcher the edit is marked as theirs', async () => {
    open()
    await table()
    fireEvent.click(screen.getByRole('button', { name: `Edit Aim for ${rowA}` }))
    expect(screen.getByText(/marked as edited by you/)).toBeTruthy()
  })
})

describe('the overflow menu', () => {
  it('holds Export and Delete, and leaves no competing buttons beside the table', async () => {
    open()
    await table()
    expect(screen.queryByRole('button', { name: /^Export/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Delete matrix/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Add sources/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Extract/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Use in literature review/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    const items = within(screen.getByRole('menu')).getAllByRole('menuitem').map(i => i.textContent)
    expect(items).toEqual([
      'Export as Excel (.xlsx)', 'Export as CSV (.csv)', 'Export as Word report (.docx)',
      'Delete the evidence matrix…Removes every extracted value, your notes and themes, and uploaded text',
    ])
  })

  it('exports in the chosen format', async () => {
    open()
    await table()
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Export as CSV (.csv)' }))
    await waitFor(() => expect(api.export).toHaveBeenCalledWith('m1', 'csv', []))
    await waitFor(() => expect(download).toHaveBeenCalled())
    expect(download.mock.calls[0][1]).toBe('Review- leadership - literature matrix.csv')
  })

  it('asks before deleting, says what it removes, and deletes only when confirmed', async () => {
    const onDeleted = vi.fn()
    open({ embedded: true, evidence: true, onDeleted })
    await table()
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete the evidence matrix/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/deletes the matrix, every extracted value, your notes and themes, and the text of any files you uploaded/)).toBeTruthy()
    expect(within(dialog).getByText(/Your saved sources stay in Saved Sources/)).toBeTruthy()
    expect(api.remove).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.remove).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete the evidence matrix/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete everything' }))
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('m1'))
    await waitFor(() => expect(onDeleted).toHaveBeenCalled())
  })
})

describe('scrolling sideways', () => {
  const stub = (scrollWidth: number, clientWidth: number) => {
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get: () => scrollWidth })
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => clientWidth })
  }
  afterEach(() => { delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth; delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth })

  it('hints that there is more to the right while there is, and stops at the end', async () => {
    stub(2400, 800)
    open()
    await table()
    expect(await screen.findByText(/Scroll sideways for more columns/)).toBeTruthy()
    const scroller = screen.getByRole('table').parentElement as HTMLElement
    Object.defineProperty(scroller, 'scrollLeft', { configurable: true, value: 1600 })
    act(() => { fireEvent.scroll(scroller) })
    await waitFor(() => expect(screen.queryByText(/Scroll sideways for more columns/)).toBeNull())
  })

  it('says nothing when everything fits', async () => {
    stub(800, 800)
    open()
    await table()
    expect(screen.queryByText(/Scroll sideways for more columns/)).toBeNull()
  })

  it('keeps a scrolled-to row clear of the sticky header', async () => {
    open()
    const t = await table()
    expect(t.parentElement?.className).toContain('scroll-pt-12')
    expect(t.querySelector('tbody tr')?.className).toContain('scroll-mt-12')
    expect(t.querySelector('thead')?.className).toContain('sticky')
  })
})

describe('the other views of the matrix are unchanged', () => {
  it('the standalone page still has Add sources, Extract, Export and Delete, and the Columns dialog', async () => {
    open({})
    await table()
    expect(screen.getByRole('button', { name: /Add sources/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Extract all/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Export/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Delete matrix' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Columns \(14 of 14\)/ })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Columns shown' })).toBeNull()
    expect(columnHeaders()).toHaveLength(14)
  })

  it('the Extract sub-step table keeps the old cells but shows an unextracted row as one line', async () => {
    open({ embedded: true })
    const t = await table()
    expect(within(t).getByText('— not extracted yet')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Show the source passage/ })).toBeNull()   // the old click-to-edit cells
    expect(screen.getByRole('button', { name: `Edit Aim for ${rowA}` })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'More actions' })).toBeTruthy()
  })
})
