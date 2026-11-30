import { useCallback, useState } from 'react'
import { useAuthStore } from '../store/authStore'
import { DEFAULT_HARVARD_VARIANT, isHarvardVariant, type HarvardVariant } from '../lib/csl/variants'

const key = (userId: string | null | undefined) => 'citation-harvard-variant:' + (userId ?? 'anon')

function read(userId: string | null | undefined): HarvardVariant {
  try { const v = localStorage.getItem(key(userId)); if (isHarvardVariant(v)) return v } catch { /* storage blocked */ }
  return DEFAULT_HARVARD_VARIANT
}

/** Which Harvard rulebook to use, remembered per signed-in user in this browser. Used by the Citation Generator only. */
export function useHarvardVariant(): [HarvardVariant, (v: HarvardVariant) => void] {
  const userId = useAuthStore(s => s.user?.id)
  const [variant, setVariant] = useState<HarvardVariant>(() => read(userId))
  const set = useCallback((next: HarvardVariant) => {
    setVariant(next)
    try { localStorage.setItem(key(userId), next) } catch { /* still applies for this visit */ }
  }, [userId])
  return [variant, set]
}
