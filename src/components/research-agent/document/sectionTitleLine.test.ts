import { describe, expect, it } from 'vitest'
import { stripTitleLine } from './sectionEditorExtensions'

describe('stripTitleLine', () => {
  it.each([
    ['5.5 Sample Size\n\nBody.', '5.5', 'Sample Size', 'Body.'],
    ['**1.2 Background**\n\nBody.', '1.2', 'Background', 'Body.'],
    ['\nHypotheses:\nBody.', '4.4', 'Hypotheses', 'Body.'],
    ['5.12 Study Limitations\nBody.', '5.12', 'Limitations', 'Body.'],
    ['3.3 Conceptual Framework\n\nBody.', '3.3', '3.3 Conceptual Framework', 'Body.'],
  ])('drops a first line that repeats the title (%s)', (text, code, title, expected) => {
    expect(stripTitleLine(text, code, title)).toBe(expected)
  })

  it.each([
    ['The general objective of this study is to examine.\n\nMore.', '4.2', 'General Objective'],
    ['5.5 participants were too few for the pilot, so the size was raised\n\nMore.', '5.5', 'Sample Size'],
    ['RQ1: What is the level of literacy?', '4.3', 'Specific Objectives'],
  ])('keeps a first line that is text (%s)', (text, code, title) => {
    expect(stripTitleLine(text, code, title)).toBe(text)
  })
})
