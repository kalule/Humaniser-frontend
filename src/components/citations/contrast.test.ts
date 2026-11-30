import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// WCAG 2 AA: 4.5:1 for text. The colour pairs the Citation Generator actually uses.
const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8')
const token = (name: string) => new RegExp('--color-' + name + ':\\s*(#[0-9a-fA-F]{6})').exec(css)![1]
const lum = (hex: string) => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const ratio = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }

const SLATE = { 500: '#64748b', 600: '#475569', 700: '#334155' }
const pairs: [string, string, string][] = [
  ['primary button', '#ffffff', token('purple')],
  ['disabled primary / active tab', token('purple-deep'), token('purple-tint')],
  ['amber warning text', token('amber-text'), token('amber-tint')],
  ['green status text', token('green-text'), token('green-tint')],
  ['error text', token('red-text'), '#ffffff'],
  ['secondary grey on white', SLATE[600], '#ffffff'],
  ['secondary grey on slate-50', SLATE[600], '#f8fafc'],
  ['placeholder', SLATE[500], '#ffffff'],
  ['disabled secondary button', SLATE[500], '#f8fafc'],
  ['grey on selected row', SLATE[700], token('purple-tint')],
]

describe('Citation Generator colour contrast (WCAG AA)', () => {
  it.each(pairs)('%s is at least 4.5:1', (_name, fg, bg) => { expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5) })
  it('the amber field border is at least 3:1 against white (non-text)', () => { expect(ratio(token('amber-text'), '#ffffff')).toBeGreaterThanOrEqual(3) })
})
