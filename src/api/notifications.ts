import client from './client'

/** The signed-in user's email choices (GET/PUT /api/v1/notifications/preferences). */
export interface NotificationPreferences {
  marketingOptIn: boolean
  marketingConsentAt: string | null
  emailPointsCredited: boolean
  emailPointsDeducted: boolean
  emailLowBalance: boolean
  emailPointsExpiring: boolean
  emailAllocations: boolean
  emailResearchComplete: boolean
}

export type NotificationPreferencesUpdate = Partial<Omit<NotificationPreferences, 'marketingConsentAt'>>

/** One in-app notification. `link` is always an app-relative path or null. */
export interface AppNotification {
  id: string
  type: string
  title: string
  body: string
  link: string | null
  createdAt: string
  readAt: string | null
}

export interface NotificationList {
  items: AppNotification[]
  unread: number
}

export const notificationsApi = {
  list: (take = 20) =>
    client.get<NotificationList>(`/api/v1/notifications?take=${take}`).then((r) => r.data),
  markRead: (id: string) => client.post<void>(`/api/v1/notifications/${id}/read`, {}),
  markAllRead: () => client.post<void>('/api/v1/notifications/read-all', {}),
  getPreferences: () =>
    client.get<NotificationPreferences>('/api/v1/notifications/preferences').then((r) => r.data),
  updatePreferences: (update: NotificationPreferencesUpdate) =>
    client.put<NotificationPreferences>('/api/v1/notifications/preferences', update).then((r) => r.data),
}

/** Public unsubscribe endpoints (no sign-in; the token in the email link is the credential). */
export const unsubscribeApi = {
  info: (token: string) =>
    client
      .get<{ address: string; unsubscribed: boolean }>(`/api/v1/email/unsubscribe?token=${encodeURIComponent(token)}`)
      .then((r) => r.data),
  confirm: (token: string) => client.post<void>('/api/v1/email/unsubscribe', { token }),
}
