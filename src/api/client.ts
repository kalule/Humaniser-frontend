import { authorshipHeader } from '../lib/authorshipDocument'
import axios, { type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import toast from 'react-hot-toast'
import type { ApiError } from '../types'
import { tokenRef } from '../lib/tokenRef'

const client = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  headers: { 'Content-Type': 'application/json' },
  // Required so the browser sends the httpOnly refresh-token cookie with every request.
  withCredentials: true,
})

// ─── Request interceptor: inject in-memory access token ─────────────────────

client.interceptors.request.use(
  (config: InternalAxiosRequestConfig): InternalAxiosRequestConfig => {
    const token = tokenRef.current
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`
    }
    // Authorship Evidence: the editor's AI calls name the open document (see lib/authorshipDocument).
    for (const [name, value] of Object.entries(authorshipHeader(config.url))) config.headers?.set(name, value)
    // FormData uploads must carry a boundary in Content-Type; let the browser set it
    if (config.data instanceof FormData && config.headers) {
      config.headers.delete('Content-Type')
    }
    return config
  },
  (error: unknown) => Promise.reject(error),
)

// Track whether a token refresh is already in flight so we don't fire multiple.
let isRefreshing = false
let failedQueue: Array<{ resolve: (token: string) => void; reject: (err: unknown) => void }> = []

function drainQueue(token: string | null, error: unknown = null) {
  failedQueue.forEach((p) => (token ? p.resolve(token) : p.reject(error)))
  failedQueue = []
}

/**
 * One refresh at a time, whoever asks. The axios interceptor below and the raw-fetch streams (which cannot use the interceptor)
 * share this promise, so an expired token never produces two refresh calls racing over the same rotating refresh cookie.
 */
let sharedRefresh: Promise<string> | null = null
export function refreshSession(): Promise<string> {
  sharedRefresh ??= (async () => {
    const { authApi } = await import('./auth')
    const response = await authApi.refreshToken()
    // login() writes to tokenRef and Zustand state
    const { useAuthStore } = await import('../store/authStore')
    useAuthStore.getState().login(response.data)
    return response.data.accessToken
  })().finally(() => { sharedRefresh = null })
  return sharedRefresh
}

/** Requests a signed-out user makes: their 401 is the answer to the request itself and must reach the page that asked, never trigger a session refresh. */
const CREDENTIAL_PATHS = ['/auth/login', '/auth/register', '/auth/google', '/auth/forgot-password', '/auth/reset-password', '/auth/send-otp', '/auth/verify-otp', '/auth/register-otp']
export function isCredentialRequest(url: string | undefined): boolean {
  if (!url) return false
  const path = url.split('?')[0].replace(/\/+$/, '')
  return CREDENTIAL_PATHS.some(p => path.endsWith(p))
}

/**
 * Which limit modal a 402 opens, by its error code. A Research Points shortfall (INSUFFICIENT_POINTS) opens none: its
 * message says how many points the work needs and how many the user has, and the page that asked shows it.
 */
export function paymentRequiredModal(code: string | undefined): 'detector' | 'credit' | 'word' | null {
  if (code === 'INSUFFICIENT_POINTS') return null
  if (code === 'DETECTOR_CAP_EXCEEDED') return 'detector'
  if (code === 'CREDIT_LIMIT_EXCEEDED') return 'credit'
  return 'word'
}

// ─── Response interceptor: unwrap wrapper, handle 401 / 402 / 429 ───────────

client.interceptors.response.use(
  (response: AxiosResponse): AxiosResponse => {
    const body = response.data as Record<string, unknown> | null
    if (body !== null && typeof body === 'object' && 'data' in body) {
      response.data = body['data']
    }
    return response
  },
  async (error: unknown) => {
    if (!axios.isAxiosError(error)) return Promise.reject(error)

    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean }

    // ── Unwrap Blob error bodies ──────────────────────────────────────────────
    // Requests made with `responseType: 'blob'` (docx/pdf downloads) get their error
    // response body delivered as a Blob too, even when the server sent JSON — none of
    // the JSON-shaped checks below would ever match otherwise.
    if (error.response?.data instanceof Blob && error.response.data.type.includes('json')) {
      try {
        error.response.data = JSON.parse(await error.response.data.text())
      } catch {
        // leave as-is if it wasn't actually parseable JSON
      }
    }

    // ── 401 Unauthorized — attempt silent refresh via httpOnly cookie ─────────
    // Skip retry if the failing request IS the refresh endpoint — retrying
    // would loop: refresh→401→refresh→401→...
    const isRefreshRequest = originalRequest.url?.endsWith('/auth/refresh')
    // A 401 from a sign-in style request means "wrong credentials", not "expired session". Refreshing and then redirecting to /login here
    // reloaded the login page and erased the "Invalid email or password" message before it could be seen.
    if (error.response?.status === 401 && !originalRequest._retry && !isRefreshRequest && !isCredentialRequest(originalRequest.url)) {
      if (isRefreshing) {
        // Queue this request until the refresh completes
        return new Promise((resolve, reject) => {
          failedQueue.push({
            resolve: (token) => {
              if (originalRequest.headers) originalRequest.headers.Authorization = `Bearer ${token}`
              resolve(client(originalRequest))
            },
            reject,
          })
        })
      }

      originalRequest._retry = true
      isRefreshing = true

      try {
        const newToken = await refreshSession()

        if (originalRequest.headers)
          originalRequest.headers.Authorization = `Bearer ${newToken}`

        drainQueue(newToken)
        return client(originalRequest)
      } catch (refreshError) {
        drainQueue(null, refreshError)
        tokenRef.current = null
        const { useAuthStore } = await import('../store/authStore')
        useAuthStore.getState().logout()
        window.location.href = '/login'
        return Promise.reject(refreshError)
      } finally {
        isRefreshing = false
      }
    }

    // ── 402 Payment Required — Word or Credit limit exceeded ─────────────────
    if (error.response?.status === 402) {
      const body = error.response.data as { error?: { code?: string; details?: Record<string, unknown> } } | null
      const code = body?.error?.code
      const details = (body?.error?.details ?? {}) as Record<string, unknown>

      const used = (details.used as number) ?? 0
      const limit = (details.limit as number) ?? 500
      const resetDate =
        (details.resetDate as string) ??
        new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).toISOString()

      const modal = paymentRequiredModal(code)
      const { useUiStore } = await import('../store/uiStore')
      if (modal === 'detector') {
        useUiStore.getState().openDetectorCapModal({ used, limit, resetDate })
      } else if (modal === 'credit') {
        useUiStore.getState().openCreditLimitModal({ used, limit, resetDate })
      } else if (modal === 'word') {
        useUiStore.getState().openWordLimitModal({ used, limit, resetDate })
      }

      return Promise.reject(error)
    }

    // ── 403 Forbidden — tier-gated feature (e.g. Humaniser Full mode on Free) ────
    if (error.response?.status === 403) {
      const body = error.response.data as { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | null
      if (body?.error?.code === 'TIER_FEATURE_LOCKED') {
        const details = (body.error.details ?? {}) as Record<string, unknown>
        const requiredPlan = (details.requiredPlan as string) ?? 'a higher tier'
        toast.error(body.error.message ?? `This feature requires the ${requiredPlan} plan.`, { duration: 5000 })
        return Promise.reject({ code: 'TIER_FEATURE_LOCKED', message: body.error.message, requiredPlan })
      }
    }

    // ── 429 Rate Limited ──────────────────────────────────────────────────────
    if (error.response?.status === 429) {
      const data = error.response.data as Record<string, unknown> | null
      const errorInfo = (data?.error ?? data) as Record<string, unknown> | null

      const code = (errorInfo?.code as string) ?? 'RATE_LIMIT_EXCEEDED'
      const retryAfterSeconds = (errorInfo?.retryAfterSeconds as number) ?? 60
      const upgradeRequired = (errorInfo?.upgradeRequired as boolean) ?? false
      const message = (errorInfo?.message as string) ?? 'Too many requests. Please slow down.'
      const signUpUrl = (errorInfo?.signUpUrl as string) ?? '/register'
      const upgradeUrl = (errorInfo?.upgradeUrl as string) ?? '/pricing'

      if (code === 'PREVIEW_LIMIT_EXCEEDED') {
        const { useRateLimitStore } = await import('../store/rateLimitStore')
        useRateLimitStore.getState().showPreviewLimitModal({ message, signUpUrl, upgradeUrl })
      } else if (upgradeRequired) {
        const { useRateLimitStore } = await import('../store/rateLimitStore')
        useRateLimitStore.getState().setPlanLimit({
          retryAfterSeconds,
          plan: (errorInfo?.plan as string) ?? 'Free',
          upgradeUrl,
          upgradeRequired,
        })
        toast.error(message, { duration: 5000 })
      } else if (!isCredentialRequest(originalRequest.url)) {   // the sign-in form shows its own message with the wait; a second toast repeats it
        toast.error(`Too many requests. Try again in ${retryAfterSeconds}s.`, {
          duration: 4000,
          id: 'rate-limit',
        })
      }

      return Promise.reject(error)
    }

    // ── Surface structured ApiError ───────────────────────────────────────────
    // Most controllers return `{ error: "plain string" }` for validation failures;
    // the global exception middleware returns `{ error: { code, message, details } }`.
    // When `responseType: 'blob'` fails with a JSON body (e.g. 409 EXPORT_BLOCKED), decode the Blob first.
    let rawData: unknown = error.response?.data
    if (rawData instanceof Blob && (rawData.type.includes('json') || rawData.type === '' || error.response?.status === 409)) {
      try { rawData = JSON.parse(await rawData.text()) } catch { /* keep Blob */ }
    }
    const body = rawData as { error?: ApiError | string; message?: string; code?: string } | undefined
    if (body?.error) {
      const normalized: ApiError =
        typeof body.error === 'string' ? { code: 'ERROR', message: body.error, ...(typeof body.code === 'string' ? { serverCode: body.code } : {}) } : body.error
      return Promise.reject(normalized)
    }

    return Promise.reject(error)
  },
)

export default client
