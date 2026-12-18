import client from './client'
import type { ReviewQuality, VerificationItem, VerificationStatus } from '../types/reviewQuality'

type Wrap<T> = { success: boolean; data: T }
const unwrap = <T>(res: { data: Wrap<T> }): T => res.data.data ?? (res.data as unknown as T)
const base = (id: string) => `/api/v1/systematicreview/${id}/quality`

/** Reviewer fixes: acceptance checks, dual-screening agreement, the human verification sample and the per-study quality table. */
export const reviewQualityApi = {
  get: async (id: string): Promise<ReviewQuality> => unwrap(await client.get<Wrap<ReviewQuality>>(base(id))),
  sample: async (id: string): Promise<VerificationItem[]> => unwrap(await client.get<Wrap<VerificationItem[]>>(`${base(id)}/verification-sample`)),
  label: async (id: string, paperId: string, stage: string, include: boolean): Promise<VerificationStatus> =>
    unwrap(await client.post<Wrap<VerificationStatus>>(`${base(id)}/verification-sample`, { paperId, stage, include })),
}
