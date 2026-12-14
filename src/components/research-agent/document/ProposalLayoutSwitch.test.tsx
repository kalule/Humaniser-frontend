// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ProposalLayoutSwitch } from './ProposalLayoutSwitch'
import { useResearchStore } from '../../../store/researchStore'

describe('ProposalLayoutSwitch', () => {
  const setProposalLayout = vi.fn(async (_projectId: string, _layout: 'Compact' | 'Detailed') => {})
  afterEach(() => cleanup())
  beforeEach(() => {
    setProposalLayout.mockReset()
    setProposalLayout.mockImplementation(async () => {})
    useResearchStore.setState({ setProposalLayout })
  })

  it('shows Compact as chosen when the project has no layout yet', () => {
    render(<ProposalLayoutSwitch projectId="p1" layout={undefined} />)
    expect(screen.getByRole('radio', { name: 'Compact' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('radio', { name: 'Detailed' }).getAttribute('aria-checked')).toBe('false')
  })

  it('saves the other layout when it is chosen, and nothing when the current one is clicked', async () => {
    render(<ProposalLayoutSwitch projectId="p1" layout="Compact" />)
    fireEvent.click(screen.getByRole('radio', { name: 'Compact' }))
    expect(setProposalLayout).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'Detailed' }))
    await waitFor(() => expect(setProposalLayout).toHaveBeenCalledWith('p1', 'Detailed'))
  })

  it('says so when the layout could not be saved', async () => {
    setProposalLayout.mockRejectedValueOnce(new Error('offline'))
    render(<ProposalLayoutSwitch projectId="p1" layout="Detailed" />)
    fireEvent.click(screen.getByRole('radio', { name: 'Compact' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Could not change the layout')
  })
})
