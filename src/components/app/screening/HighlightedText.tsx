import { Fragment, useMemo } from 'react'
import { highlightSegments } from '../../../lib/screeningAids'

export const INCLUDE_MARK = 'rounded-sm bg-green-100 px-0.5 text-green-900 underline decoration-green-700 decoration-2 underline-offset-2'
export const EXCLUDE_MARK = 'rounded-sm bg-red-100 px-0.5 text-red-900 underline decoration-wavy decoration-red-700 underline-offset-2'

/**
 * Text with the student's own Include and Exclude terms marked. The marks differ in line style as well as colour (solid
 * underline vs. wavy underline), so they do not rely on colour alone. With `enabled` off the text is shown as written.
 */
export function HighlightedText({ text, include, exclude, enabled }: {
  text: string
  include: readonly string[]
  exclude: readonly string[]
  enabled: boolean
}) {
  const segments = useMemo(
    () => (enabled ? highlightSegments(text, include, exclude) : [{ text, kind: 'plain' as const }]),
    [enabled, text, include, exclude],
  )
  return (
    <>
      {segments.map((s, i) => (
        <Fragment key={i}>
          {s.kind === 'plain'
            ? s.text
            : <mark className={s.kind === 'include' ? INCLUDE_MARK : EXCLUDE_MARK} title={s.kind === 'include' ? 'Matches one of your Include terms' : 'Matches one of your Exclude terms'}>{s.text}</mark>}
        </Fragment>
      ))}
    </>
  )
}
