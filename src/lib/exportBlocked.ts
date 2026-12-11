// A report export the server refused because of open issues (409 EXPORT_BLOCKED, acknowledgeable). Repeating the
// request with acknowledgeIssues=true exports it anyway as a draft; the server records who did that and when.

export interface ExportBlockingIssue {
  code: string
  message: string
  sectionTitle?: string | null
  claimText?: string | null
}

export class ExportBlockedError extends Error {
  readonly issues: ExportBlockingIssue[]
  constructor(message: string, issues: ExportBlockingIssue[]) {
    super(message)
    this.name = 'ExportBlockedError'
    this.issues = issues
  }
}

/** Accepts 2xx and 409, so a blocked export reaches the caller with its findings instead of the generic error path. */
export const acceptExportBlocked = (status: number) => (status >= 200 && status < 300) || status === 409

// Blob.text() is missing in some runtimes (older jsdom); FileReader reads it everywhere.
const blobText = (blob: Blob): Promise<string> => typeof blob.text === 'function' ? blob.text() : new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result ?? ''))
  reader.onerror = () => reject(reader.error)
  reader.readAsText(blob)
})

/** Throws ExportBlockedError when a 409 download response carries an acknowledgeable EXPORT_BLOCKED body. */
export async function throwIfExportBlocked(res: { status: number; data: unknown }): Promise<void> {
  if (res.status !== 409) return
  let body: Record<string, unknown> | null = null
  try {
    const raw = res.data instanceof Blob ? await blobText(res.data) : res.data
    body = typeof raw === 'string' ? JSON.parse(raw) : (raw as Record<string, unknown>)
  } catch { body = null }
  const message = typeof body?.error === 'string' ? body.error : 'The export was refused.'
  if (body?.code === 'EXPORT_BLOCKED' && body.acknowledgeable === true) {
    const issues = Array.isArray(body.blockingIssues) ? (body.blockingIssues as ExportBlockingIssue[]) : []
    throw new ExportBlockedError(message, issues)
  }
  throw new Error(message)
}
