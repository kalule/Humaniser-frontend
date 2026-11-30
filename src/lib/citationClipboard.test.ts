// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyFormatted } from './citationClipboard'

afterEach(() => { vi.unstubAllGlobals() })

describe('copyFormatted', () => {
  it('writes text/html and text/plain together', async () => {
    const write = vi.fn().mockResolvedValue(undefined)
    class Item { data: Record<string, Blob>; constructor(d: Record<string, Blob>) { this.data = d } }
    vi.stubGlobal('ClipboardItem', Item)
    Object.assign(navigator, { clipboard: { write, writeText: vi.fn() } })
    await copyFormatted('Plain', '<i>Rich</i>')
    expect(Object.keys((write.mock.calls[0][0][0] as Item).data).sort()).toEqual(['text/html', 'text/plain'])
  })
  it('falls back to writeText when rich copy fails', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('ClipboardItem', class { constructor() { throw new Error('no') } })
    Object.assign(navigator, { clipboard: { write: vi.fn(), writeText } })
    await copyFormatted('Plain', '<i>Rich</i>')
    expect(writeText).toHaveBeenCalledWith('Plain')
  })
})
