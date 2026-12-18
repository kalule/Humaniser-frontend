// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReviewQuality } from '../../../types/reviewQuality'

const api = vi.hoisted(() => ({ get: vi.fn(), sample: vi.fn(), label: vi.fn() }))
vi.mock('../../../api/reviewQuality', () => ({ reviewQualityApi: api }))

import { ReviewQualityPanel, verificationLine } from './ReviewQualityPanel'

const quality = (over: Partial<ReviewQuality> = {}): ReviewQuality => ({
  protocolVersion: 1, protocolFrozenAt: '2026-12-18T07:00:00Z', protocolSha256: 'abcdef0123456789',
  agreement: [{ stage: 'TitleAbstract', records: 120, kappa: 0.62, kappaLabel: 'substantial', percentAgreement: 88.3, adjudicated: 14, changedByAdjudication: 5,
    passAModel: 'deepseek/deepseek-v4.1-flash', passBModel: 'google/gemini-2.5-flash', adjudicatorModel: 'deepseek/deepseek-v4-pro' }],
  verification: { sampleSize: 18, labelled: 0, recall: null, precision: null, pending: true },
  studies: [{ paperId: 'p1', title: 'Mobile money in Mukono', sourceType: 'Thesis', textUsed: 'Abstract only', appraisalTool: 'JBI analytical cross-sectional checklist',
    overallRiskOfBias: 'Not assessable (abstract only)', journalListFlag: null, possibleOverlapWith: 'Mobile money services in Mukono', eligibilityPassed: true }],
  synthesisMarkdown: '| Outcome | Positive |\n|---|---|\n| Financial inclusion | 8 |',
  summaryOfFindingsMarkdown: '| Outcome | Certainty (GRADE) |\n|---|---|\n| Financial inclusion | Low |',
  acceptance: [
    { id: 'A1', name: 'Database list equals databases with n > 0', status: 'Pass', detail: 'No issue of this kind in any section.' },
    { id: 'A4', name: 'Second screener ran; kappa reported', status: 'Fail', detail: 'No independent second screening pass has run.' },
    { id: 'H1', name: 'Human verification sample (recall and precision)', status: 'Pending', detail: '0 of 18 labelled.' },
  ],
  ...over,
})

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('ReviewQualityPanel', () => {
  it('lists every acceptance check with its status, failures included', async () => {
    api.get.mockResolvedValue(quality())
    render(<ReviewQualityPanel reviewId="r1" />)
    expect(await screen.findByText('1 passed, 1 failed, 1 pending.', { exact: false })).toBeTruthy()
    expect(screen.getByText('Second screener ran; kappa reported')).toBeTruthy()
    expect(screen.getByText('Fail')).toBeTruthy()
  })

  it('shows kappa per stage, the per-study tool and the abstract-only rating', async () => {
    api.get.mockResolvedValue(quality())
    render(<ReviewQualityPanel reviewId="r1" />)
    expect(await screen.findByText('0.62 (substantial)')).toBeTruthy()
    expect(screen.getByText('JBI analytical cross-sectional checklist')).toBeTruthy()
    expect(screen.getByText('Not assessable (abstract only)')).toBeTruthy()
    expect(screen.getByText(/may share a sample with/)).toBeTruthy()
    expect(screen.getByText('Low')).toBeTruthy() // SoF table rendered
  })

  it('labels a sampled record and updates recall and precision', async () => {
    api.get.mockResolvedValue(quality())
    api.sample.mockResolvedValue([{ paperId: 'p9', stage: 'TitleAbstract', title: 'Record nine', abstract: 'Text', humanInclude: null }])
    api.label.mockResolvedValue({ sampleSize: 1, labelled: 1, recall: 1, precision: 0.5, pending: false })
    render(<ReviewQualityPanel reviewId="r1" />)
    fireEvent.click(await screen.findByText('Label the sample'))
    fireEvent.click(await screen.findByText('Include'))
    await waitFor(() => expect(api.label).toHaveBeenCalledWith('r1', 'p9', 'TitleAbstract', true))
    expect(await screen.findByText(/Recall 100%, precision 50%/)).toBeTruthy()
  })

  it('says recall and precision are pending until every record is labelled', () => {
    expect(verificationLine({ sampleSize: 18, labelled: 3, recall: null, precision: null, pending: true })).toContain('pending')
    expect(verificationLine({ sampleSize: 0, labelled: 0, recall: null, precision: null, pending: true })).toContain('No verification sample')
  })
})
