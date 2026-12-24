import { describe, expect, it } from 'vitest'
import { factLabel } from './factLabel'

describe('factLabel (PS-15)', () => {
  it.each([
    ['SampleSizeTotal', 'Sample size'],
    ['PilotSampleSize', 'Pilot sample size'],
    ['PrimaryOutcomeCanonicalName', 'Name of the primary outcome'],
    ['PrimaryExposureOperationalisation', 'How the primary exposure is measured'],
    ['compensation_record', 'Compensation record'],
  ])('shows %s as "%s"', (key, label) => expect(factLabel(key)).toBe(label))
})
