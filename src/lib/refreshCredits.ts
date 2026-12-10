import { userApi } from '../api/user'
import { useAuthStore } from '../store/authStore'

/**
 * Reloads the signed-in user's credit balance into the auth store after a run that charged credits (G3, review 398a5e8f), so every figure
 * that reads "credits left" shows what the server now holds. A failure leaves the old figure; it is refreshed on the next page load.
 */
export async function refreshCredits(): Promise<void> {
  try {
    const { data } = await userApi.getProfile()
    useAuthStore.getState().updateUser({ creditsUsed: data.creditsUsed, creditsLimit: data.creditsLimit, bonusCredits: data.bonusCredits })
  } catch { /* keep the figure already shown */ }
}
