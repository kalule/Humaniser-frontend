import { useLayoutEffect, type RefObject } from 'react'

/** Grows a textarea to fit its content (never below its `rows` minimum). */
export function useAutoResize(ref: RefObject<HTMLTextAreaElement>, value: string): void {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [ref, value])
}
