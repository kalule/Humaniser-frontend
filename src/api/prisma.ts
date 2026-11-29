import client from './client'
import type {
  PrismaBoxRecords, PrismaChecklist, PrismaChecklistInputs, PrismaFlowData, PrismaSnapshot, PrismaSnapshotStatus, PrismaSnapshotSummary,
} from '../types/prisma'

type Wrap<T> = { success: boolean; data: T }
const unwrap = <T>(res: { data: Wrap<T> }): T => res.data.data ?? (res.data as unknown as T)
const base = (id: string) => `/api/v1/systematicreview/${id}`
const blob = async (url: string): Promise<Blob> => (await client.get<Blob>(url, { responseType: 'blob' })).data

/**
 * PRISMA 2020 endpoints (Prompt 9). Exports that the server builds (numbers CSV, Word figure, checklist, manuscript) are refused
 * with a PRISMA_UNRECONCILED ApiError (409) while the counts do not reconcile, and store a snapshot of the counts when they succeed.
 */
export const prismaApi = {
  flow: async (id: string): Promise<PrismaFlowData> =>
    unwrap(await client.get<Wrap<PrismaFlowData>>(`${base(id)}/export/prisma`)),

  boxRecords: async (id: string, boxId: string, line?: string | null, search?: string): Promise<PrismaBoxRecords> =>
    unwrap(await client.get<Wrap<PrismaBoxRecords>>(`${base(id)}/prisma/boxes/${encodeURIComponent(boxId)}/records`, {
      params: { ...(line ? { line } : {}), ...(search ? { search } : {}) },
    })),

  snapshots: async (id: string): Promise<PrismaSnapshotStatus> =>
    unwrap(await client.get<Wrap<PrismaSnapshotStatus>>(`${base(id)}/prisma/snapshots`)),

  snapshot: async (id: string, snapshotId: string): Promise<PrismaSnapshot> =>
    unwrap(await client.get<Wrap<PrismaSnapshot>>(`${base(id)}/prisma/snapshots/${snapshotId}`)),

  /** Records a snapshot for an export the browser produced itself (SVG, PNG). */
  recordSnapshot: async (id: string, trigger: 'Export' | 'Manual' = 'Export'): Promise<PrismaSnapshotSummary> =>
    unwrap(await client.post<Wrap<PrismaSnapshotSummary>>(`${base(id)}/prisma/snapshots`, { trigger })),

  numbersCsv: (id: string) => blob(`${base(id)}/export/prisma-numbers`),
  searchLogCsv: (id: string) => blob(`${base(id)}/export/search-log`),

  figureDocx: async (id: string, pngBase64: string): Promise<Blob> =>
    (await client.post<Blob>(`${base(id)}/export/prisma-figure`, { pngBase64 }, { responseType: 'blob' })).data,

  /** The manuscript with the PRISMA diagram embedded as Figure 1 and the student's Declarations appended. */
  manuscriptWithFigure: async (id: string, figurePngBase64: string | null, acknowledgeConflicts = false): Promise<Blob> =>
    (await client.post<Blob>(`${base(id)}/write-slr/export`, { figurePngBase64 }, {
      params: acknowledgeConflicts ? { acknowledgeConflicts: true } : undefined,
      responseType: 'blob',
    })).data,

  checklist: async (id: string): Promise<PrismaChecklist> =>
    unwrap(await client.get<Wrap<PrismaChecklist>>(`${base(id)}/prisma/checklist`)),

  saveChecklistInputs: async (id: string, inputs: PrismaChecklistInputs): Promise<PrismaChecklist> =>
    unwrap(await client.put<Wrap<PrismaChecklist>>(`${base(id)}/prisma/checklist/inputs`, inputs)),

  checklistDocx: (id: string) => blob(`${base(id)}/prisma/checklist/export`),
}

/** The 409 the server sends while PRISMA counts do not reconcile, as normalised by client.ts. */
export interface PrismaUnreconciledDetails {
  issues: { rule: string; boxId: string; message: string; fix: string }[]
}

export function prismaUnreconciled(err: unknown): PrismaUnreconciledDetails | null {
  const e = err as { code?: string; details?: unknown } | undefined
  if (e?.code !== 'PRISMA_UNRECONCILED') return null
  const details = e.details as Partial<PrismaUnreconciledDetails> | undefined
  return { issues: details?.issues ?? [] }
}
