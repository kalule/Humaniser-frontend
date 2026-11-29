import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProgressMeters, StepStatusLabel } from './SetupStatus'

describe('StepStatusLabel', () => {
  it.each([
    ['prefilled-review', 'Pre-filled · review'],
    ['confirmed', 'Confirmed'],
    ['needs-attention', 'Needs attention'],
    ['out-of-date', 'Out of date'],
  ] as const)('renders text and a hidden icon for %s', (status, text) => {
    const html = renderToStaticMarkup(<StepStatusLabel status={status} />)
    expect(html).toContain(text)
    expect(html).toContain('aria-hidden="true"')
  })
})

describe('ProgressMeters', () => {
  it('renders two labelled progressbars with the agreed wording', () => {
    const html = renderToStaticMarkup(
      <ProgressMeters confirmed={2} setupTotal={5} pct={100} approved={31} total={31} allApproved />,
    )
    expect(html.match(/role="progressbar"/g)).toHaveLength(2)
    expect(html).toContain('Setup: 2 of 5 confirmed')
    expect(html).toContain('Proposal: 100%, all chapters approved')
    expect(html).toContain('aria-valuenow="2"')
    expect(html).toContain('aria-label="Proposal chapters approved"')
  })
})
