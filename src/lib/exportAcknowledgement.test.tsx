// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const get = vi.fn()
vi.mock('../api/client', () => ({ default: { get: (...a: unknown[]) => get(...a) } }))

const { deepResearchApi } = await import('../api/deepResearch')
const { ExportBlockedError, throwIfExportBlocked, acceptExportBlocked } = await import('./exportBlocked')
const { useAcknowledgedExport, reportAcknowledgePrompt } = await import('./exportAcknowledgement')

const blockedBody = {
  success: false, code: 'EXPORT_BLOCKED', error: '2 blocking issues are open. Fix them, or export anyway.', acknowledgeable: true,
  blockingIssues: [
    { code: 'EXPORT_UNCONFIRMED_MARKER', message: 'Leftover "(unconfirmed)" marker', sectionTitle: 'Findings', claimText: null },
    { code: 'EXPORT_TRUNCATED_TEXT', message: 'Text is cut off', sectionTitle: 'Discussion', claimText: null },
  ],
}
const blob409 = () => ({ status: 409, data: new Blob([JSON.stringify(blockedBody)], { type: 'application/json' }) })

afterEach(cleanup)

beforeEach(() => {
  get.mockReset()
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
})

describe('throwIfExportBlocked', () => {
  it('accepts 2xx and 409 only', () => {
    expect(acceptExportBlocked(200)).toBe(true)
    expect(acceptExportBlocked(409)).toBe(true)
    expect(acceptExportBlocked(400)).toBe(false)
  })
  it('turns an acknowledgeable 409 into ExportBlockedError with its findings', async () => {
    const err = await throwIfExportBlocked(blob409()).catch(e => e)
    expect(err).toBeInstanceOf(ExportBlockedError)
    expect(err.issues).toHaveLength(2)
    expect(err.issues[0].sectionTitle).toBe('Findings')
  })
  it('a 409 that is not acknowledgeable is a plain error', async () => {
    const err = await throwIfExportBlocked({ status: 409, data: { error: 'Report is not ready.' } }).catch(e => e)
    expect(err).not.toBeInstanceOf(ExportBlockedError)
    expect(err.message).toBe('Report is not ready.')
  })
  it('a 200 passes', async () => {
    await expect(throwIfExportBlocked({ status: 200, data: new Blob(['x']) })).resolves.toBeUndefined()
  })
})

describe('Deep Research report exports', () => {
  it.each([
    ['exportReportDocx', '/report/docx'],
    ['exportAcademicReportDocx', '/academic-report/docx'],
  ] as const)('%s throws the findings on 409 and sends acknowledgeIssues=true when acknowledged', async (fn, path) => {
    get.mockResolvedValueOnce(blob409())
    const err = await deepResearchApi[fn]('s1').catch(e => e)
    expect(err).toBeInstanceOf(ExportBlockedError)
    expect(get.mock.calls[0][0]).toContain(`s1${path}`)
    expect(get.mock.calls[0][1].params).toBeUndefined()

    get.mockResolvedValueOnce({ status: 200, data: new Blob(['docx']) })
    await deepResearchApi[fn]('s1', true)
    expect(get.mock.calls[1][1].params).toEqual({ acknowledgeIssues: true })
  })
})

function Harness({ call, onDone }: { call: (ack: boolean) => Promise<void>; onDone: (ok: boolean) => void }) {
  const { run, dialog } = useAcknowledgedExport()
  return <>
    <button onClick={() => void run(call).then(onDone)}>Download</button>
    {dialog}
  </>
}

describe('useAcknowledgedExport', () => {
  const blocked = () => new ExportBlockedError(blockedBody.error, blockedBody.blockingIssues)

  it('lists the findings and retries with acknowledgement on "Export anyway"', async () => {
    const call = vi.fn().mockRejectedValueOnce(blocked()).mockResolvedValueOnce(undefined)
    const onDone = vi.fn()
    render(<Harness call={call} onDone={onDone} />)
    fireEvent.click(screen.getByText('Download'))
    expect(await screen.findByText(reportAcknowledgePrompt(2))).toBeTruthy()
    expect(reportAcknowledgePrompt(2)).toBe('2 issues are open in the report. Export anyway? This is recorded.')
    expect(screen.getByText('Leftover "(unconfirmed)" marker')).toBeTruthy()
    expect(screen.getByText('Text is cut off')).toBeTruthy()
    fireEvent.click(screen.getByText('Export anyway'))
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(true))
    expect(call.mock.calls).toEqual([[false], [true]])
  })

  it('cancel exports nothing', async () => {
    const call = vi.fn().mockRejectedValueOnce(blocked())
    const onDone = vi.fn()
    render(<Harness call={call} onDone={onDone} />)
    fireEvent.click(screen.getByText('Download'))
    fireEvent.click(await screen.findByText('Cancel'))
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(false))
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('a clean export shows no dialog', async () => {
    const call = vi.fn().mockResolvedValue(undefined)
    const onDone = vi.fn()
    render(<Harness call={call} onDone={onDone} />)
    fireEvent.click(screen.getByText('Download'))
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(true))
    expect(screen.queryByText(/Export anyway\?/)).toBeNull()
    expect(call.mock.calls).toEqual([[false]])
  })
})
