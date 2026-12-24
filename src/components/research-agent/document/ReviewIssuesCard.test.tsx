// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ReviewIssuesCard } from './ReviewIssuesCard'

afterEach(cleanup)
const card = (abstractWaits: string | null, issues: [] | null = null) => render(
  <ReviewIssuesCard issues={issues} running={false} outdated={false} onRun={() => {}} onOpen={() => {}} sectionLabel={c => c} abstractWaits={abstractWaits} />)

describe('PS-20: the Abstract is still to come', () => {
  it('says so, and what unlocks it, instead of "Every section is drafted"', () => {
    card('Unlocks after Problem Statement and Study Design are approved')
    expect(screen.queryByText(/Every section is drafted/)).toBeNull()
    expect(screen.getByText('Every section except the Abstract is drafted. Run the review')).toBeTruthy()
    expect(screen.getByText('Abstract: unlocks after Problem Statement and Study Design are approved')).toBeTruthy()
  })
  it('says every section is drafted when the Abstract is too', () => {
    card(null)
    expect(screen.getByText('Every section is drafted. Run the review')).toBeTruthy()
  })
})
