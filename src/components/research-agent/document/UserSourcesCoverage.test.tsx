// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { UserSourcesCoverage, sourceLabel } from './UserSourcesCoverage'
import { researchApi } from '../../../api/research'

vi.mock('../../../api/research', () => ({ researchApi: { getUserSourceCoverage: vi.fn() } }))

const coverage = {
  supplied: 2, cited: 1,
  sources: [
    { literatureId: 'a', title: 'Beer in Belgium', authors: 'Peeters, J.', year: 2019, origin: 'CSV import', citedIn: [], reason: "Not relevant to the study's topic" },
    { literatureId: 'b', title: 'District autonomy', authors: 'Mokoena, T., Smith, J.', year: 2021, origin: 'Saved sources', citedIn: ['1.0', '2.0'], reason: null },
  ],
}

afterEach(cleanup)

describe('UserSourcesCoverage (R15)', () => {
  it('lists where each source is cited and why an uncited one is not, open when one is uncited', async () => {
    vi.mocked(researchApi.getUserSourceCoverage).mockResolvedValue(coverage)
    const onJump = vi.fn()
    render(<UserSourcesCoverage projectId="p" onJump={onJump} />)
    expect(await screen.findByText('· 1 of 2 cited')).toBeTruthy()
    expect(screen.getByText("Not relevant to the study's topic · CSV import")).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '2.0' }))
    expect(onJump).toHaveBeenCalledWith('2.0')
  })

  it('shows nothing when the student supplied no sources or the request fails', async () => {
    vi.mocked(researchApi.getUserSourceCoverage).mockRejectedValue(new Error('offline'))
    const { container } = render(<UserSourcesCoverage projectId="p" onJump={() => {}} />)
    await Promise.resolve()
    expect(container.textContent).toBe('')
  })

  it('labels a source by first author and year', () => {
    expect(sourceLabel({ title: 'T', authors: 'Mokoena, T., Smith, J.', year: 2021 })).toBe('Mokoena (2021)')
    expect(sourceLabel({ title: 'Untitled report', authors: null, year: null })).toBe('Untitled report')
  })
})
