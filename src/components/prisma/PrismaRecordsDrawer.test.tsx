// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { PrismaBoxData, PrismaBoxRecords } from '../../types/prisma'

const api = vi.hoisted(() => ({ boxRecords: vi.fn() }))
vi.mock('../../api/prisma', () => ({ prismaApi: api }))

import PrismaRecordsDrawer from './PrismaRecordsDrawer'

afterEach(() => { cleanup(); api.boxRecords.mockReset() })

// #118.1: the test review's shape. 276 hits were dropped at fetch and never stored; 0 stored records were removed.
const removed: PrismaBoxData = {
  id: 'removed', branch: 'main', phase: 'Identification', sourceStage: 'dedup', label: 'Records removed before screening', count: 276,
  breakdown: [
    { key: 'fetch-duplicate-response', label: 'Duplicates removed at fetch (the same database returned the record twice in one search)', count: 150 },
    { key: 'fetch-duplicate-earlier', label: 'Duplicates removed at fetch (already found by an earlier search)', count: 126 },
    { key: 'duplicate-identifier', label: 'Duplicates (DOI, PubMed or OpenAlex id)', count: 0 },
  ],
}

const empty = (line: string | null): PrismaBoxRecords => ({ boxId: 'removed', line, label: 'Records removed before screening', total: 0, records: [] })

describe('PrismaRecordsDrawer', () => {
  it('says plainly that records removed at fetch were never stored, instead of showing an empty list', async () => {
    api.boxRecords.mockResolvedValue(empty(null))
    render(<PrismaRecordsDrawer reviewId="r1" box={removed} line={null} onClose={() => {}} />)

    expect(await screen.findByText(/276 of the 276 records counted here were removed when the searches were fetched/)).toBeTruthy()
    expect(screen.queryByText('No records (n = 0).')).toBeNull()
  })

  it('still says n = 0 when nothing is counted', async () => {
    api.boxRecords.mockResolvedValue(empty('duplicate-identifier'))
    render(<PrismaRecordsDrawer reviewId="r1" box={removed} line="duplicate-identifier" onClose={() => {}} />)

    expect(await screen.findByText('No records (n = 0).')).toBeTruthy()
    expect(screen.queryByText(/were never stored/)).toBeNull()
  })
})
