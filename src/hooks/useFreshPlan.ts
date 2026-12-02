import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { userApi } from '../api/user'
import { useAuthStore } from '../store/authStore'

/**
 * The signed-in user (and so the plan) is cached from login, but a payment changes the plan on the
 * server. Pages that show or sell plans call this to reload the profile and write the plan and
 * limits back to the auth store, so they never offer an upgrade the user already bought.
 */
export function useFreshPlan(enabled = true) {
  const updateUser = useAuthStore((s) => s.updateUser)
  const { data: profile } = useQuery({
    queryKey: ['profile'],
    queryFn: () => userApi.getProfile().then((r) => r.data),
    refetchOnMount: 'always',
    enabled,
  })
  useEffect(() => {
    if (!profile) return
    updateUser({
      plan: profile.plan,
      wordsUsed: profile.wordsUsed,
      wordsLimit: profile.wordsLimit,
      creditsUsed: profile.creditsUsed,
      creditsLimit: profile.creditsLimit,
      detectorChecksUsed: profile.detectorChecksUsed,
      detectorChecksLimit: profile.detectorChecksLimit,
      bonusWords: profile.bonusWords,
      bonusCredits: profile.bonusCredits,
    })
  }, [profile, updateUser])
}
