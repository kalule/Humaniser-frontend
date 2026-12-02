import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { readFilters, readPage, withFilters, withPage } from '../lib/adminTable'

/**
 * Page and filters for an admin list, kept in the query string so a view survives refresh, the back button and a
 * bookmark. Changing any filter resets to page 1. Pass the filter keys as a constant array:
 *
 *   const { page, filters, setFilter } = useTableUrlState(['status', 'from', 'to'] as const)
 */
export function useTableUrlState<K extends string>(keys: readonly K[]) {
  const [params, setParams] = useSearchParams()
  const page = readPage(params)
  // `keys` is a module-level constant at every call site; join it so an inline array literal is still stable.
  const keyId = keys.join('|')
  const filters = useMemo(() => readFilters(params, keys), [params, keyId]) // eslint-disable-line react-hooks/exhaustive-deps

  const setPage = useCallback((p: number) => setParams((prev) => withPage(prev, p)), [setParams])
  const setFilters = useCallback(
    (changes: Partial<Record<K, string | null>>) => setParams((prev) => withFilters(prev, changes as Record<string, string | null>)),
    [setParams],
  )
  const setFilter = useCallback((key: K, value: string | null) => setFilters({ [key]: value } as Partial<Record<K, string | null>>), [setFilters])
  const clearFilters = useCallback(
    () => setFilters(Object.fromEntries(keys.map((k) => [k, null])) as Partial<Record<K, string | null>>),
    [setFilters, keyId], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const activeCount = keys.filter((k) => filters[k] !== '').length

  return { page, filters, setPage, setFilter, setFilters, clearFilters, activeCount }
}
