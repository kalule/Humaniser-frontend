// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ChecksPanel } from './ChecksPanel'

const noop = () => {}

afterEach(cleanup)

function renderWith(issues: { type: string; section: string; detail: string }[]) {
  return render(
    <ChecksPanel checks={{ readinessBlockers: [], prismaIssues: [], issues }} staleReasons={[]} hasManuscript readinessOverride={null}
      refreshing={false} generating={false} onWriteAnyway={noop} onRefreshTables={noop} onOpenPrisma={noop} />,
  )
}

describe('ChecksPanel issues (J1)', () => {
  it('groups issues by type and shows the first five of a long group behind "Show all"', () => {
    const many = Array.from({ length: 80 }, (_, i) => ({ type: 'UnverifiedEntity', section: 'Methods', detail: `word${i} is not an intervention` }))
    renderWith([...many, { type: 'FabricatedStatisticalSynthesis', section: 'Abstract', detail: 'meta-analysis' }])

    expect(screen.getByText('Interventions not in the extracted data (80)')).toBeTruthy()
    expect(screen.getByText('Pooled results the review did not compute (1)')).toBeTruthy()
    expect(screen.getByText(/word4 is not/)).toBeTruthy()
    expect(screen.queryByText(/word5 is not/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Show all 80' }))
    expect(screen.getByText(/word79 is not/)).toBeTruthy()
  })

  it('names an unknown type in words', () => {
    renderWith([{ type: 'SomeNewCheck', section: 'Results', detail: 'x' }])
    expect(screen.getByText('Some New Check (1)')).toBeTruthy()
  })
})
