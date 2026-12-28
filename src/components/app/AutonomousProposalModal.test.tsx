// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AutonomousProposalModal } from './AutonomousProposalTools'
import { researchApi, type MethodologySuggestion } from '../../api/research'

// The Automated flow must not ask again for the topic and level the student already gave in "Start your proposal".

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const TOPIC = 'The effect of load-shedding on small retailers in Gauteng'

describe('AutonomousProposalModal', () => {
  it('shows the carried-over topic and level as a summary instead of asking for them again', () => {
    render(<AutonomousProposalModal initialTitle={TOPIC} initialLevel="PHD" onClose={() => {}} onCreate={vi.fn()} />)

    expect(screen.getByTestId('carried-over-basics')).toBeTruthy()
    expect(screen.getByText(TOPIC)).toBeTruthy()
    expect(screen.getByText(/Level: PhD/)).toBeTruthy()
    expect(screen.queryByPlaceholderText(/Impact of AI on Healthcare/)).toBeNull()
  })

  it('lets the student change the carried-over topic', () => {
    render(<AutonomousProposalModal initialTitle={TOPIC} onClose={() => {}} onCreate={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Change' }))

    const input = screen.getByPlaceholderText(/Impact of AI on Healthcare/) as HTMLInputElement
    expect(input.value).toBe(TOPIC)
  })

  it('asks for the topic when nothing was carried over', () => {
    render(<AutonomousProposalModal onClose={() => {}} onCreate={vi.fn()} />)

    expect(screen.queryByTestId('carried-over-basics')).toBeNull()
    expect(screen.getByPlaceholderText(/Impact of AI on Healthcare/)).toBeTruthy()
  })

  it.each([['harvard' as const, 'harvard'], [undefined, 'apa7']])('starts with the citation style of the first dialog (%s)', (style, shown) => {
    render(<AutonomousProposalModal initialTitle={TOPIC} initialCitationStyle={style} onClose={() => {}} onCreate={vi.fn()} />)
    for (const name of ['Sources', 'Options', 'Location', 'Basic']) {
      const tab = screen.queryAllByRole('button').find(b => b.textContent?.startsWith(name))
      if (tab) fireEvent.click(tab)
      const select = screen.queryAllByRole('combobox').find(s => s.querySelector('option[value="ieee"]')) as HTMLSelectElement | undefined
      if (select) { expect(select.value).toBe(shown); return }
    }
    throw new Error('The dialog has no citation style field.')
  })

  it('searches online sources unless the student picks another source type', () => {
    render(<AutonomousProposalModal initialTitle={TOPIC} onClose={() => {}} onCreate={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Sources' }))

    expect(screen.getByRole('button', { name: /Online Sources/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: /Hybrid/ }).getAttribute('aria-pressed')).toBe('false')
  })

  describe('Suggest from my topic', () => {
    const SUGGESTION: MethodologySuggestion = {
      methodologyType: 'Quantitative', methodologySubType: 'Correlational', dataCollectionMethod: 'Questionnaire',
      hasHumanParticipants: true, geographicalArea: 'Gauteng', studyPopulation: 'Small retailers',
      rationale: 'The topic suggests measuring an association.', confidence: 'Moderate',
      warnings: ['Personal business records may need the owners\' permission.'],
    }
    const openOptions = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Options' }))
    }
    const select = (label: RegExp) => screen.getByLabelText(label) as HTMLSelectElement

    it('fills the blank fields, marks them, and shows why', async () => {
      const spy = vi.spyOn(researchApi, 'suggestMethodology').mockResolvedValue(SUGGESTION)
      render(<AutonomousProposalModal initialTitle={TOPIC} onClose={() => {}} onCreate={vi.fn()} />)
      openOptions()

      fireEvent.click(screen.getByRole('button', { name: /Suggest from my topic/ }))

      await waitFor(() => expect(select(/Research approach/).value).toBe('Quantitative'))
      expect(select(/How data will be collected/).value).toBe('Questionnaire')
      expect(screen.getAllByText('Suggested')).toHaveLength(2)
      expect(screen.getByText(/measuring an association/)).toBeTruthy()
      expect(screen.getByText('Correlational')).toBeTruthy()
      expect(screen.getByText(/owners' permission/)).toBeTruthy()
      expect(spy).toHaveBeenCalledWith(expect.objectContaining({ title: TOPIC, methodologyType: '', dataCollectionMethod: '' }))

      fireEvent.click(screen.getByRole('button', { name: 'Location' }))
      expect((screen.getByPlaceholderText(/Mulago Hospital/) as HTMLInputElement).value).toBe('Gauteng')
      expect((screen.getByPlaceholderText(/Healthcare workers/) as HTMLInputElement).value).toBe('Small retailers')
    })

    it('never replaces what the student chose, and sends it so the suggestion can flag a mismatch', async () => {
      const spy = vi.spyOn(researchApi, 'suggestMethodology').mockResolvedValue(SUGGESTION)
      render(<AutonomousProposalModal initialTitle={TOPIC} onClose={() => {}} onCreate={vi.fn()} />)
      openOptions()
      fireEvent.change(select(/Research approach/), { target: { value: 'Qualitative' } })

      fireEvent.click(screen.getByRole('button', { name: /Suggest from my topic/ }))

      await waitFor(() => expect(select(/How data will be collected/).value).toBe('Questionnaire'))
      expect(select(/Research approach/).value).toBe('Qualitative')
      expect(spy).toHaveBeenCalledWith(expect.objectContaining({ methodologyType: 'Qualitative' }))
    })

    it('takes the mark off a field the student changes, and creates with the suggested design', async () => {
      vi.spyOn(researchApi, 'suggestMethodology').mockResolvedValue(SUGGESTION)
      const onCreate = vi.fn().mockResolvedValue(undefined)
      render(<AutonomousProposalModal initialTitle={TOPIC} onClose={() => {}} onCreate={onCreate} />)
      openOptions()
      fireEvent.click(screen.getByRole('button', { name: /Suggest from my topic/ }))
      await waitFor(() => expect(screen.getAllByText('Suggested')).toHaveLength(2))

      fireEvent.change(select(/How data will be collected/), { target: { value: 'Interview' } })
      expect(screen.getAllByText('Suggested')).toHaveLength(1)

      fireEvent.click(screen.getByRole('button', { name: /Generate|Create|Start/ }))
      await waitFor(() => expect(onCreate).toHaveBeenCalled())
      expect(onCreate.mock.calls[0][0]).toMatchObject({ methodologyType: 'Quantitative', dataCollectionApproach: 'Interview', methodologySubType: 'Correlational' })
    })

    it('says so when no suggestion could be made', async () => {
      vi.spyOn(researchApi, 'suggestMethodology').mockRejectedValue({ response: { data: { error: 'The suggestion came back unreadable. Please try again.' } } })
      render(<AutonomousProposalModal initialTitle={TOPIC} onClose={() => {}} onCreate={vi.fn()} />)
      openOptions()

      fireEvent.click(screen.getByRole('button', { name: /Suggest from my topic/ }))

      expect((await screen.findByRole('alert')).textContent).toMatch(/unreadable/)
      expect(select(/Research approach/).value).toBe('')
    })
  })
})
