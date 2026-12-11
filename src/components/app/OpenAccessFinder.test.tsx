// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const sr = vi.hoisted(() => ({ findOpenAccess: vi.fn(), getOpenAccessLookupStatus: vi.fn() }))
vi.mock('../../api/systematicReview', () => ({ systematicReviewApi: sr }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

import OpenAccessFinder from './OpenAccessFinder'

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const button = () => screen.getByRole('button') as HTMLButtonElement

beforeEach(() => {
  vi.clearAllMocks()
  sr.findOpenAccess.mockResolvedValue({ jobId: '1' })
  // The queued job has not started yet: the status still says "not running".
  sr.getOpenAccessLookupStatus.mockResolvedValue({ isRunning: false, stillWithoutFullText: 10, foundAutomatically: 0 })
})
afterEach(() => cleanup())

describe('D1: Find free copies', () => {
  it('a "not running" answer right after the start keeps the button disabled; a second click starts nothing', async () => {
    const onFound = vi.fn()
    render(<OpenAccessFinder reviewId="r1" onFound={onFound} />)
    await waitFor(() => expect(button().disabled).toBe(false))
    fireEvent.click(button())
    await waitFor(() => expect(sr.findOpenAccess).toHaveBeenCalledTimes(1))
    await sleep(400)
    expect(button().disabled).toBe(true)
    fireEvent.click(button())
    await sleep(50)
    expect(sr.findOpenAccess).toHaveBeenCalledTimes(1)
    expect(onFound).not.toHaveBeenCalled()
  })

  it('shows how many papers the lookup has checked', async () => {
    sr.getOpenAccessLookupStatus.mockResolvedValue({ isRunning: true, stillWithoutFullText: 10, foundAutomatically: 1, checked: 3, total: 10 })
    render(<OpenAccessFinder reviewId="r1" onFound={() => {}} />)
    expect(await screen.findByText(/Checked 3 of 10/)).toBeTruthy()
  })
})
