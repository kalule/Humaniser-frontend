// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ExtractionStatus, Paper, SynthesisTable } from '../../lib/researchPaper'

const api = vi.hoisted(() => ({
  synthesisTable: vi.fn(),
  synthesisRun: vi.fn(),
  synthesise: vi.fn(),
  extraction: vi.fn(),
  startExtraction: vi.fn(),
  updateGap: vi.fn(),
}))
vi.mock('../../api/researchPaper', () => ({ researchPaperApi: api }))
import { SynthesisStage } from './SynthesisStage'

const paper = (over: Partial<Paper> = {}): Paper => ({
  id: 'p1', title: 'T', paperType: 'LiteratureReview', topic: 'Sleep and learning', problemStatement: null,
  researchQuestions: ['How does sleep affect learning?'], objectives: [], scope: null, recommendedApproach: null,
  questionApproved: true, questionApprovedAt: '2026-12-09T00:00:00Z', academicLevel: 'Masters', discipline: null,
  citationStyle: 'harvard', targetWords: 4000, minSourceTarget: 10, status: 'Synthesis', progressPercent: 43,
  studentMode: true, evidenceReviewId: 'r1', researchProjectId: 'rp1', sourceCount: 12, revision: 2,
  createdAt: '', updatedAt: '2026-12-09T00:00:00Z', ...over,
})

const emptyTable: SynthesisTable = { themes: [], researchGaps: [], coverageLimits: [], sourcesInPool: 12, sourcesInAnyTheme: 0, notes: [] }
const ext = (over: Partial<ExtractionStatus> = {}): ExtractionStatus => ({
  matrixId: 'm1', matrixAvailable: true, poolSize: 12, inMatrix: 12, extracted: 0, notLinked: 0, consentAccepted: false, run: null, ...over,
})

beforeEach(() => {
  api.synthesisTable.mockResolvedValue(emptyTable)
  api.synthesisRun.mockResolvedValue(null)
  api.extraction.mockResolvedValue(ext())
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('SynthesisStage extraction and themes flow', () => {
  it('guides the user to extract evidence before enabling Find themes', async () => {
    render(<SynthesisStage paper={paper()} onNext={vi.fn()} />)
    await screen.findByText(/0 of 12 approved sources extracted/)
    const findThemes = screen.getByRole('button', { name: /Find themes/ }) as HTMLButtonElement
    expect(findThemes.disabled).toBe(true)
    const extractBtn = screen.getByRole('button', { name: 'Extract evidence' }) as HTMLButtonElement
    expect(extractBtn.disabled).toBe(true)

    fireEvent.click(screen.getByRole('checkbox'))
    expect(extractBtn.disabled).toBe(false)
    api.startExtraction.mockResolvedValue(ext({ consentAccepted: true, run: { id: 'run1', status: 'Running', studiesTotal: 12, studiesDone: 3, studiesSkipped: 0, studiesFailed: 0, message: null } }))
    fireEvent.click(extractBtn)
    await waitFor(() => expect(api.startExtraction).toHaveBeenCalledWith('p1', true))
    await screen.findByText(/Extracting evidence: 3 of 12 studies processed/)
  })

  it('enables Find themes once sources are extracted', async () => {
    api.extraction.mockResolvedValue(ext({ extracted: 12, consentAccepted: true }))
    render(<SynthesisStage paper={paper()} onNext={vi.fn()} />)
    await screen.findByText(/12 of 12 approved sources extracted/)
    const findThemes = screen.getByRole('button', { name: /Find themes/ }) as HTMLButtonElement
    expect(findThemes.disabled).toBe(false)
  })
})
