import { useMemo } from 'react'
import { NAV_SECTIONS, TOOLS, type ToolDef } from '../../config/navigation'
import { useIsToolEnabled, type ToolId } from '../../config/features'

/** Sidebar groups and tools as the visitor can use them: the same config and launch flags as the app. */
export function useHomeTools() {
  const isEnabled = useIsToolEnabled()
  return useMemo(() => {
    const sections = NAV_SECTIONS
      .map(s => ({ section: s.section, items: s.items.filter(t => isEnabled(t.id)) }))
      .filter(s => s.items.length > 0)
    const tools = (ids: ToolId[]): ToolDef[] => ids.filter(id => isEnabled(id)).map(id => TOOLS[id])
    const toolCount = sections.reduce((n, s) => n + s.items.length, 0)
    return { sections, tools, toolCount }
  }, [isEnabled])
}
