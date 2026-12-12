// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// R7: the earlier Deep Research page with VITE_DEEP_RESEARCH_LEGACY_READONLY and the projects page both on.
vi.mock('../../config/features', async importOriginal => ({
  ...(await importOriginal<typeof import('../../config/features')>()),
  DEEP_RESEARCH_LEGACY_READONLY: true,
  DEEP_RESEARCH_PROJECTS: true,
}))
vi.mock('../../api/deepResearch', async orig => {
  const actual = await orig<typeof import('../../api/deepResearch')>()
  return {
    ...actual,
    deepResearchApi: {
      ...actual.deepResearchApi,
      list: vi.fn(async () => [{
        id: 's1', projectId: 'p1', researchQuestion: 'Does microfinance raise women’s income?', mode: 'standard', status: 'Stopped',
        isFinished: false, canResume: true, message: 'Interrupted', acceptedSources: 0, createdAt: new Date().toISOString(),
      }]),
      estimates: vi.fn(async () => []),
    },
  }
})
vi.mock('../../api/research', async orig => {
  const actual = await orig<typeof import('../../api/research')>()
  return { ...actual, researchApi: { ...actual.researchApi, list: vi.fn(async () => []) } }
})
import DeepResearchPage from './DeepResearchPage'

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('DeepResearchPage read-only (R7)', () => {
  it('shows earlier research to open, no start form and no Resume, and points to the projects page', async () => {
    render(<MemoryRouter initialEntries={['/app/deep-research?earlier=1']}><DeepResearchPage /></MemoryRouter>)

    expect(await screen.findByText('Does microfinance raise women’s income?')).toBeTruthy()
    expect(screen.getByTestId('legacy-notice')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Start new research in Deep Research projects/ }).getAttribute('href')).toBe('/app/deep-research/projects')
    expect(screen.queryByRole('button', { name: 'Resume' })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})
