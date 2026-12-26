// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const get = vi.hoisted(() => vi.fn())
vi.mock('../api/client', () => ({ default: { get, post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }))

import { useResearchStore } from './researchStore'

let saved: string[] = []
beforeEach(() => {
  saved = []
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { saved.push(this.download) })
})
afterEach(() => vi.restoreAllMocks())

it('saves the file under the name the server gives it, so a file with open points is a draft', async () => {
  get.mockResolvedValue({ data: new Blob(['x']), headers: { 'content-disposition': "attachment; filename=research-proposal-draft-2026-12-26.docx; filename*=UTF-8''research-proposal-draft-2026-12-26.docx" } })
  await useResearchStore.getState().exportDocx('p1')
  expect(saved).toEqual(['research-proposal-draft-2026-12-26.docx'])
})

it('uses the plain name when the server gives none', async () => {
  get.mockResolvedValue({ data: new Blob(['x']), headers: {} })
  await useResearchStore.getState().exportDocx('p1')
  expect(saved[0]).toMatch(/^research-proposal-\d{4}-\d{2}-\d{2}\.docx$/)
})
