import { researchApi } from '../api/research'
import type { ConfirmMethodologyPayload } from '../types/research'

// The server stores what is confirmed as it is: a design left out here blanked the one saved a moment before
// (2026-12-25: "Quasi-Experimental" was suggested, saved and lost before the first section was written).
export function confirmedMethodology(config: { methodologyType: string; methodologySubType?: string; dataCollectionApproach?: string }): ConfirmMethodologyPayload {
  return {
    methodologyType: config.methodologyType,
    ...(config.methodologySubType ? { methodologySubType: config.methodologySubType } : {}),
    dataCollectionApproach: config.dataCollectionApproach,
  }
}

// The caller syncs intake first. Confirmation must succeed before any job starts.
export async function startAutonomousProposal(
  projectId: string,
  methodology: ConfirmMethodologyPayload,
  perSectionWords: number,
) {
  await researchApi.confirmMethodology(projectId, methodology)
  return researchApi.generateAutonomous(projectId, perSectionWords)
}
