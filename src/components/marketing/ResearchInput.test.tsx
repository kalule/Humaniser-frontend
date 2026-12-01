// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { ResearchInput } from './ResearchInput'
import { GuestRoute } from '../auth/GuestRoute'
import { useAuthStore } from '../../store/authStore'
import { useTopicPrefill } from '../../hooks/useTopicPrefill'
import { readPendingIntent } from '../../lib/pendingIntent'

function Where() {
  const l = useLocation()
  return <p data-testid="where">{l.pathname + l.search}</p>
}

function PrefillProbe() {
  const topic = useTopicPrefill()
  const l = useLocation()
  return <><p data-testid="topic">{topic}</p><p data-testid="search">{l.search}</p></>
}

function signIn() {
  act(() => { useAuthStore.setState({ isAuthenticated: true, isLoading: false, user: { id: 'u1', role: 'User' } as never }) })
}

function renderAt(entry: string | { pathname: string; state: unknown }) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/" element={<ResearchInput />} />
        <Route element={<GuestRoute />}>
          <Route path="/register" element={<p>Register page</p>} />
          <Route path="/login" element={<p>Login page</p>} />
        </Route>
        <Route path="/app/proposal-studio" element={<><Where /><PrefillProbe /></>} />
        <Route path="/app/*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  sessionStorage.clear()
  useAuthStore.setState({ isAuthenticated: false, isLoading: false, user: null, token: null })
})
afterEach(cleanup)

describe('homepage research input', () => {
  it('signed out: keeps the topic through register and lands in the chosen tool with it', async () => {
    const user = userEvent.setup()
    renderAt('/')
    await user.type(screen.getByLabelText('Your research topic or question'), 'Remote work and employee wellbeing')
    await user.selectOptions(screen.getByLabelText('What do you want to do?'), 'proposal')
    await user.click(screen.getByRole('button', { name: /Start free/ }))

    expect(screen.getByText('Register page')).toBeTruthy()
    expect(readPendingIntent()?.target).toBe('/app/proposal-studio?topic=Remote%20work%20and%20employee%20wellbeing')

    signIn()
    // The tool opened with the topic, the address bar was cleaned, and the intent is used up.
    expect(screen.getByTestId('topic').textContent).toBe('Remote work and employee wellbeing')
    expect(screen.getByTestId('search').textContent).toBe('')
    expect(readPendingIntent()).toBeNull()
  })

  it('signed in: goes straight to the tool', async () => {
    const user = userEvent.setup()
    signIn()
    renderAt('/')
    await user.type(screen.getByLabelText('Your research topic or question'), 'Sleep and academic performance')
    await user.click(screen.getByRole('button', { name: /Continue/ }))
    expect(screen.getByTestId('where').textContent).toBe('/app/literature-search?q=Sleep%20and%20academic%20performance')
    expect(readPendingIntent()).toBeNull()
  })

  it('stops on a topic that is too short and says why', async () => {
    const user = userEvent.setup()
    renderAt('/')
    await user.type(screen.getByLabelText('Your research topic or question'), 'AI')
    await user.click(screen.getByRole('button', { name: /Start free/ }))
    expect(screen.getByRole('alert').textContent).toMatch(/at least 10 characters/)
    expect(screen.getByLabelText('Your research topic or question').getAttribute('aria-invalid')).toBe('true')
    expect(screen.queryByText('Register page')).toBeNull()
  })

  it('login returns the user to the protected page that sent them there', () => {
    renderAt({ pathname: '/login', state: { from: '/app/deep-research?session=abc' } })
    expect(screen.getByText('Login page')).toBeTruthy()
    signIn()
    expect(screen.getByTestId('where').textContent).toBe('/app/deep-research?session=abc')
  })
})
