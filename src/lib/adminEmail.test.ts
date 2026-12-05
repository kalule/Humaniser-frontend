import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(() => Promise.resolve({ data: {} })),
  post: vi.fn(() => Promise.resolve({ data: {} })),
  delete: vi.fn(() => Promise.resolve({ data: {} })),
}))

vi.mock('../api/client', () => ({
  default: { get: mocks.get, post: mocks.post, delete: mocks.delete },
}))

import { adminEmailApi, emailErrorCode, emailErrorMessage, emailStatusTone } from '../api/adminEmail'

const base = '/api/v1/admin/email'

beforeEach(() => {
  mocks.get.mockClear()
  mocks.post.mockClear()
  mocks.delete.mockClear()
})

// Pins the frontend to the backend routes in AdminCommunicationsController, so a renamed route or query key fails here
// rather than silently in the admin page.
describe('adminEmailApi', () => {
  it('returns the unwrapped payload', async () => {
    mocks.get.mockResolvedValueOnce({ data: { asOf: '2026-12-02T10:00:00Z' } })
    await expect(adminEmailApi.dashboard()).resolves.toEqual({ asOf: '2026-12-02T10:00:00Z' })
    expect(mocks.get).toHaveBeenCalledWith(`${base}/dashboard`)
  })

  it('logs: sends only the filters that are set', async () => {
    await adminEmailApi.logs()
    expect(mocks.get).toHaveBeenLastCalledWith(`${base}/logs`)

    await adminEmailApi.logs({
      page: 2,
      pageSize: 25,
      status: 'problems',
      template: 'admin.message',
      search: 'jane@x.test',
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-02T23:59:59.999Z',
      userId: 'u1',
    })
    expect(mocks.get).toHaveBeenLastCalledWith(
      `${base}/logs?page=2&pageSize=25&status=problems&template=admin.message&search=jane%40x.test&from=2026-12-01T00%3A00%3A00.000Z&to=2026-12-02T23%3A59%3A59.999Z&userId=u1`,
    )

    await adminEmailApi.logs({ page: 1, status: '', template: '', search: '' })
    expect(mocks.get).toHaveBeenLastCalledWith(`${base}/logs?page=1`)
  })

  it('retries an email and an event with POST and no body', async () => {
    await adminEmailApi.retryLog('m1')
    expect(mocks.post).toHaveBeenLastCalledWith(`${base}/logs/m1/retry`)
    await adminEmailApi.retryEvent('e1')
    expect(mocks.post).toHaveBeenLastCalledWith(`${base}/events/e1/retry`)
  })

  it('events and templates', async () => {
    await adminEmailApi.events({ page: 3, pageSize: 10 })
    expect(mocks.get).toHaveBeenLastCalledWith(`${base}/events?page=3&pageSize=10`)
    await adminEmailApi.templates()
    expect(mocks.get).toHaveBeenLastCalledWith(`${base}/templates`)
  })

  it('preview and send post the same body', async () => {
    const body = { userId: 'u1', template: 'admin.message', subject: 'Hi', body: 'Line one\n\nLine two', idempotencyKey: 'k-1' }
    await adminEmailApi.preview(body)
    expect(mocks.post).toHaveBeenLastCalledWith(`${base}/send/preview`, body)
    await adminEmailApi.send(body)
    expect(mocks.post).toHaveBeenLastCalledWith(`${base}/send`, body)
  })

  it('announcements: list, audience per plan (empty = all plans) and send', async () => {
    await adminEmailApi.announcements()
    expect(mocks.get).toHaveBeenLastCalledWith(`${base}/announcements`)

    await adminEmailApi.audience('')
    expect(mocks.get).toHaveBeenLastCalledWith(`${base}/announcements/audience?plan=`)
    await adminEmailApi.audience('Starter')
    expect(mocks.get).toHaveBeenLastCalledWith(`${base}/announcements/audience?plan=Starter`)

    const body = { subject: 'News', body: 'Text', plan: null, confirmRecipientCount: 42, idempotencyKey: 'k-2' }
    await adminEmailApi.announce(body)
    expect(mocks.post).toHaveBeenLastCalledWith(`${base}/announcements`, body)
  })

  it('settings and the suppression list', async () => {
    await adminEmailApi.settings()
    expect(mocks.get).toHaveBeenLastCalledWith(`${base}/settings`)

    await adminEmailApi.suppressions({ page: 1, pageSize: 25, search: 'bad@' })
    expect(mocks.get).toHaveBeenLastCalledWith(`${base}/suppressions?page=1&pageSize=25&search=bad%40`)

    await adminEmailApi.addSuppression('a@x.test', 'Asked by phone')
    expect(mocks.post).toHaveBeenLastCalledWith(`${base}/suppressions`, { address: 'a@x.test', note: 'Asked by phone' })
    await adminEmailApi.addSuppression('a@x.test')
    expect(mocks.post).toHaveBeenLastCalledWith(`${base}/suppressions`, { address: 'a@x.test', note: null })

    await adminEmailApi.removeSuppression('a+b@x.test', 'Marketing')
    expect(mocks.delete).toHaveBeenLastCalledWith(`${base}/suppressions?address=a%2Bb%40x.test&scope=Marketing`)
  })
})

describe('emailErrorCode / emailErrorMessage', () => {
  it('reads the code and message the interceptor normalised', () => {
    const err = { code: 'count_changed', message: 'The audience is now 41 people, not 42.' }
    expect(emailErrorCode(err)).toBe('count_changed')
    expect(emailErrorMessage(err)).toBe('The audience is now 41 people, not 42.')
  })

  it('reads a 429, which still arrives as the axios error', () => {
    const err = {
      isAxiosError: true,
      code: 'ERR_BAD_REQUEST',
      message: 'Request failed with status code 429',
      response: { status: 429, data: { success: false, error: { code: 'rate_limited', message: 'At most 3 announcements per day.' } } },
    }
    expect(emailErrorCode(err)).toBe('rate_limited')
    expect(emailErrorMessage(err)).toBe('At most 3 announcements per day.')
  })

  it('falls back when nothing readable came back', () => {
    const err = { isAxiosError: true, code: 'ERR_NETWORK', message: 'Network Error' }
    expect(emailErrorCode(err)).toBeNull()
    expect(emailErrorMessage(err, 'Not sent.')).toBe('Not sent.')
  })
})

describe('emailStatusTone', () => {
  it.each([
    ['Sent', 'success'],
    ['Delivered', 'success'],
    ['Queued', 'default'],
    ['Failed', 'warning'],
    ['DeadLettered', 'error'],
    ['Bounced', 'error'],
    ['Complained', 'error'],
    ['Suppressed', 'default'],
    ['Blocked', 'default'],
  ])('%s → %s', (status, tone) => {
    expect(emailStatusTone(status)).toBe(tone)
  })
})
