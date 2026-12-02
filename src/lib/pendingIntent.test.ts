import { beforeEach, describe, expect, it } from 'vitest'
import {
  PENDING_INTENT_KEY, PENDING_INTENT_TTL_MS, clearPendingIntent, isSafeAppPath, postAuthDestination, readPendingIntent, savePendingIntent,
} from './pendingIntent'

const NOW = 1_800_000_000_000

describe('pending homepage intent', () => {
  beforeEach(() => sessionStorage.clear())

  it('follows only in-app paths', () => {
    expect(isSafeAppPath('/app')).toBe(true)
    expect(isSafeAppPath('/app/proposal-studio?topic=x')).toBe(true)
    for (const bad of ['/', '/login', '//evil.com/app/', 'https://evil.com/app/', '/application', '/app\\..\\x', null, 3]) {
      expect(isSafeAppPath(bad), String(bad)).toBe(false)
    }
  })

  it('saves and reads back an intent within its lifetime', () => {
    savePendingIntent('/app/research-paper?topic=sleep%20and%20grades', NOW)
    expect(readPendingIntent(NOW + 1000)?.target).toBe('/app/research-paper?topic=sleep%20and%20grades')
  })

  it('ignores an expired, unsafe or corrupt intent', () => {
    savePendingIntent('/app/research-paper?topic=x', NOW)
    expect(readPendingIntent(NOW + PENDING_INTENT_TTL_MS + 1)).toBeNull()
    savePendingIntent('https://evil.com', NOW)
    expect(readPendingIntent(NOW)?.target).toBe('/app/research-paper?topic=x') // the unsafe one was never written
    sessionStorage.setItem(PENDING_INTENT_KEY, '{not json')
    expect(readPendingIntent(NOW)).toBeNull()
    sessionStorage.setItem(PENDING_INTENT_KEY, JSON.stringify({ target: '//evil.com', savedAt: NOW }))
    expect(readPendingIntent(NOW)).toBeNull()
  })

  it('sends a signed-in user to the intent, else the page that asked them to log in, else the app', () => {
    expect(postAuthDestination(null, NOW)).toBe('/app')
    expect(postAuthDestination({ from: '/app/deep-research?session=1' }, NOW)).toBe('/app/deep-research?session=1')
    expect(postAuthDestination({ from: 'https://evil.com' }, NOW)).toBe('/app')
    savePendingIntent('/app/literature-search?q=remote%20work', NOW)
    expect(postAuthDestination({ from: '/app/deep-research' }, NOW)).toBe('/app/literature-search?q=remote%20work')
    clearPendingIntent()
    expect(postAuthDestination({ from: '/app/deep-research' }, NOW)).toBe('/app/deep-research')
  })
})
