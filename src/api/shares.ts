import client from './client'

/** The document kinds that can be shared with a supervisor (backend enum SharedDocumentKind). */
export type SharedDocumentKind =
  | 'Proposal'
  | 'Thesis'
  | 'LiteratureReview'
  | 'AuthorshipEvidenceReport'
  | 'LiteratureMatrix'

export interface DocumentShare {
  id: string
  kind: SharedDocumentKind
  documentId: string
  documentTitle: string
  recipientEmail: string
  recipientName: string | null
  createdAt: string
  expiresAt: string
  revokedAt: string | null
  accessCount: number
  lastAccessedAt: string | null
  status: 'active' | 'expired' | 'revoked'
}

export interface CreateShareRequest {
  kind: SharedDocumentKind
  documentId: string
  recipientEmail: string
  recipientName?: string
  message?: string
}

/** What the recipient's page shows before downloading. */
export interface SharedDocumentInfo {
  title: string
  kindLabel: string
  ownerName: string
  expiresAt: string
  fileName: string
}

export const sharesApi = {
  create: (body: CreateShareRequest) => client.post<DocumentShare>('/api/v1/shares', body).then((r) => r.data),
  list: (kind: SharedDocumentKind, documentId: string) =>
    client
      .get<DocumentShare[]>(`/api/v1/shares?kind=${kind}&documentId=${encodeURIComponent(documentId)}`)
      .then((r) => r.data),
  revoke: (id: string) => client.delete<DocumentShare>(`/api/v1/shares/${id}`).then((r) => r.data),
  open: (token: string) =>
    client.get<SharedDocumentInfo>(`/api/v1/shared/${encodeURIComponent(token)}`).then((r) => r.data),
  /** The file itself, as a Blob, for the recipient to save. */
  download: (token: string) =>
    client
      .get<Blob>(`/api/v1/shared/${encodeURIComponent(token)}/file`, { responseType: 'blob' })
      .then((r) => r.data),
}

/** Plain-language names for the share dialog. */
export const SHARE_KIND_LABEL: Record<SharedDocumentKind, string> = {
  Proposal: 'research proposal',
  Thesis: 'thesis',
  LiteratureReview: 'literature review',
  AuthorshipEvidenceReport: 'authorship evidence report',
  LiteratureMatrix: 'literature matrix',
}

/** Client-side check before sending; the server checks again. One plain address, no display name or list. */
export function isValidRecipient(value: string): boolean {
  const v = value.trim()
  return v.length <= 254 && /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(v)
}
