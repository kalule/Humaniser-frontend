// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'

afterEach(cleanup)
import { MethodologySuggestion } from './MethodologySuggestion'
import type { MethodologyRecommendation } from '../../lib/methodologyRecommendation'

const suggestion: MethodologyRecommendation = {
  approach: 'Quantitative', design: 'Correlational', dataCollection: [], analysis: [], timeFrame: 'Unspecified',
  rationale: 'The objectives relate two variables.', signals: ['relationship'], assumptions: [], missingInformation: [],
  confidence: 'High', confidenceReason: 'The title names a relationship between measurable variables.',
  inputFingerprint: 'x', version: 'methodology-recommendation-v1',
}

const base = { suggestion, loading: false, error: false, stale: false, onAccept: vi.fn(), onRerun: vi.fn() }

describe('MethodologySuggestion', () => {
  it('hides Accept and shows a Confirmed status when the confirmed approach equals the suggestion', () => {
    render(<MethodologySuggestion {...base} confirmed="Quantitative" />)
    expect(screen.queryByRole('button', { name: 'Accept suggestion' })).toBeNull()
    expect(screen.getByText('Confirmed: Quantitative')).toBeTruthy()
  })

  it('offers Accept when nothing is confirmed, and calls back with the approach', () => {
    const onAccept = vi.fn()
    render(<MethodologySuggestion {...base} onAccept={onAccept} />)
    fireEvent.click(screen.getByRole('button', { name: 'Accept suggestion' }))
    expect(onAccept).toHaveBeenCalledWith('Quantitative')
  })

  it('offers Accept and a neutral note when the confirmed approach differs', () => {
    render(<MethodologySuggestion {...base} confirmed="Qualitative" />)
    expect(screen.getByRole('button', { name: 'Accept suggestion' })).toBeTruthy()
    expect(screen.getByRole('note').textContent).toContain('Suggestion differs from your confirmed approach')
  })

  it('shows the design as read-only text, not a choice', () => {
    render(<MethodologySuggestion {...base} />)
    expect(screen.getByText('Suggested design: Correlational')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Correlational/ })).toBeNull()
  })

  it('Why expands the rationale with aria-expanded', () => {
    render(<MethodologySuggestion {...base} />)
    const why = screen.getByRole('button', { name: 'Why this suggestion?' })
    expect(why.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(why)
    expect(why.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('The objectives relate two variables.')).toBeTruthy()
    expect(screen.getByText(/Confidence basis:/).parentElement?.textContent).toContain('measurable variables')
  })

  it('drops the confidence label when there is no basis for it', () => {
    render(<MethodologySuggestion {...base} suggestion={{ ...suggestion, confidenceReason: '' }} />)
    expect(screen.queryByText(/High confidence/)).toBeNull()
  })

  it('has no "Choose another approach" button and re-runs from "Re-run suggestion"', () => {
    const onRerun = vi.fn()
    render(<MethodologySuggestion {...base} onRerun={onRerun} />)
    expect(screen.queryByRole('button', { name: 'Choose another approach' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Re-run suggestion' }))
    expect(onRerun).toHaveBeenCalled()
  })
})
