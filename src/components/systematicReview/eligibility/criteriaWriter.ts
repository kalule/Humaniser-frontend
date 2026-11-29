import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import type { EligibilityCriterion } from '../../../types/systematicReview'
import { defaultSearchStringUse, suggestionToFields, type RegeneratePlan } from '../../../lib/systematicReviewEligibility'

type Store = ReturnType<typeof useSystematicReviewStore.getState>

/**
 * Writes a regenerate plan and returns a function that puts the criteria back exactly as they were (rewritten ones restored,
 * added ones removed).
 */
export async function applyPlan(store: Store, reviewId: string, plan: RegeneratePlan, amendmentReason: string | null): Promise<() => Promise<void>> {
  const before: EligibilityCriterion[] = plan.updates.map(u => u.criterion)
  const added: string[] = []
  for (const { criterion, suggestion } of plan.updates) {
    await store.updateCriterion(reviewId, criterion.id, { ...suggestionToFields(suggestion), name: criterion.type === 'Custom' ? suggestion.name : criterion.name, searchStringUse: criterion.searchStringUse, amendmentReason })
  }
  for (const s of plan.adds) {
    const c = await store.addCriterion(reviewId, { type: s.type, ...suggestionToFields(s), searchStringUse: defaultSearchStringUse(s.type), amendmentReason })
    added.push(c.id)
  }
  return async () => {
    for (const c of before) {
      await store.updateCriterion(reviewId, c.id, {
        name: c.name, description: c.description, include: c.include, exclude: c.exclude, searchStringUse: c.searchStringUse, amendmentReason,
      })
    }
    for (const id of added) await store.deleteCriterion(reviewId, id, amendmentReason)
  }
}
