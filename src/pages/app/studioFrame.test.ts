import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// jsdom has no layout, so the "no grey band" rule is asserted on the wrapper classes: the white surface must be
// min-h-full (it fills the shell's scroller at any content height) and must not be a second, shorter scroller.
describe('studio page wrappers fill the scroll area', () => {
  it.each(['./ResearchPaperStudioPage.tsx', './LiteratureReviewStudioPage.tsx', './ThesisStudioPage.tsx'])('%s', file => {
    const src = readFileSync(new URL(file, import.meta.url), 'utf8')
    expect(src).toMatch(/min-h-full bg-white/)
    expect(src).not.toMatch(/className="(flex flex-col )?h-full overflow-y-auto bg-white"/)
  })
})
