import { useCallback, useEffect } from 'react'

/**
 * Warns before the tab closes or reloads, and before in-app link clicks leave the page, while `active`.
 * The app uses <BrowserRouter>, which cannot host react-router's useBlocker, so in-app links are caught at the document.
 */
export function useUnsavedGuard(active: boolean, message = 'You have an unsaved reference. Leave without saving?') {
  useEffect(() => {
    if (!active) return
    const beforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || a.target === '_blank' || a.hasAttribute('download') || a.origin !== window.location.origin) return
      if (a.pathname === window.location.pathname) return
      if (!window.confirm(message)) { e.preventDefault(); e.stopPropagation() }
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('click', onClick, true)
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('click', onClick, true) }
  }, [active, message])
}

/** Ask before a destructive in-page action when there is unsaved work. Returns true to proceed. */
export function useConfirmDiscard(dirty: boolean) {
  return useCallback((what: string) => !dirty || window.confirm(`${what} You have an unsaved reference that will be lost.`), [dirty])
}
