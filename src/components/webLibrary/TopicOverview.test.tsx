// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { TopicOverview } from './TopicOverview'
import { activeFilterLabels, withoutFilter } from '../../lib/findPapersChips'

const topics = [
  { name: 'Artificial intelligence in education', field: 'Social Sciences', count: 34 },
  { name: 'Educational assessment and feedback', field: 'Social Sciences', count: 21 },
]

afterEach(cleanup)

describe('TopicOverview', () => {
  it('lists each topic with its count and picks one', () => {
    const onPick = vi.fn()
    render(<TopicOverview topics={topics} onPick={onPick} />)
    expect(screen.getByRole('group', { name: 'Topics in these results' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Educational assessment and feedback · 21/ }))
    expect(onPick).toHaveBeenCalledWith('Educational assessment and feedback')
  })

  it('marks the picked topic and clears it when pressed again', () => {
    const onPick = vi.fn()
    render(<TopicOverview topics={topics} active="artificial intelligence in education" onPick={onPick} />)
    const picked = screen.getByRole('button', { name: /Artificial intelligence in education/ })
    expect(picked.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(picked)
    expect(onPick).toHaveBeenCalledWith(undefined)
  })

  it('says nothing when the results fall under one topic and none is picked', () => {
    const { container } = render(<TopicOverview topics={[topics[0]]} onPick={() => {}} />)
    expect(container.innerHTML).toBe('')
  })
})

describe('title and topic filter chips', () => {
  it('names both filters and removes each on its own', () => {
    const f = { titleContains: 'assessment', topic: 'Artificial intelligence in education' }
    expect(activeFilterLabels(f).map(c => c.label)).toEqual(['Title: "assessment"', 'Topic: Artificial intelligence in education'])
    expect(withoutFilter(f, 'titleContains')).toEqual({ topic: 'Artificial intelligence in education' })
    expect(withoutFilter(f, 'topic')).toEqual({ titleContains: 'assessment' })
  })
})
