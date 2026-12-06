import { describe, expect, it } from 'vitest'
import { LAUNCH_TOOLS, isToolEnabled } from './features'
import { NAV_ITEMS, TOOLS, TOOL_NAV_ORDER, visibleNavSections, toolForPath } from './navigation'

describe('launch visibility', () => {
  // Every tool is live at launch (2026-12-01) except Thesis Studio, held back on 2026-12-06; admins still see it.
  it('enables every tool for a normal user except Thesis Studio', () => {
    const disabled = Object.values(TOOLS).filter(t => !isToolEnabled(t.id)).map(t => t.label)
    expect(disabled).toEqual(['Thesis Studio'])
    expect(LAUNCH_TOOLS.size).toBe(Object.keys(TOOLS).length - 1)
    expect(isToolEnabled('thesis-studio', true)).toBe(true)
  })

  it('shows all six sidebar groups to a normal user', () => {
    const sections = visibleNavSections(id => isToolEnabled(id))
    expect(sections.map(s => s.section)).toEqual(['Write', 'Find sources', 'Verify', 'Improve', 'Analyse', 'Study'])
  })

  it('brings the Phase 2 groups back when everything is enabled, with Reviewer under Verify', () => {
    const sections = visibleNavSections(() => true)
    expect(sections.map(s => s.section)).toEqual(['Write', 'Find sources', 'Verify', 'Improve', 'Analyse', 'Study'])
    expect(sections.find(s => s.section === 'Verify')!.items.map(i => i.label)).toContain('Reviewer')
    expect(sections.find(s => s.section === 'Write')!.items.map(i => i.label)).not.toContain('Reviewer')
  })

  it('gives every tool a description and one shared name across sidebar and rail', () => {
    // Short enough to sit on one line in the expanded sidebar without an ellipsis.
    for (const item of NAV_ITEMS) {
      expect(item.description.length, item.label).toBeGreaterThan(0)
      expect(item.description.length, item.label).toBeLessThanOrEqual(30)
    }
    expect(TOOL_NAV_ORDER.every(id => TOOLS[id])).toBe(true)
  })

  it('resolves both citation routes to the single Verify Citations tool', () => {
    expect(toolForPath('/app/citation-check')?.label).toBe('Verify Citations')
    expect(toolForPath('/app/citation-integrity')?.label).toBe('Verify Citations')
  })
})
