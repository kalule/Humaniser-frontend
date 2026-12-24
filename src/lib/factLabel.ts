const LABELS: Record<string, string> = {
  SampleSizeTotal: 'Sample size',
  InstitutionCount: 'Number of institutions',
  LanguageTechnologyList: 'Languages and technologies',
  CompensationRecord: 'Payment to participants',
  PrimaryExposureDefinition: 'Definition of the primary exposure',
  PrimaryOutcomeDefinition: 'Definition of the primary outcome',
  PrimaryExposureOperationalisation: 'How the primary exposure is measured',
  PrimaryOutcomeOperationalisation: 'How the primary outcome is measured',
  PrimaryExposureCanonicalName: 'Name of the primary exposure',
  PrimaryOutcomeCanonicalName: 'Name of the primary outcome',
}

/** What a study fact is called on screen. The server's keys ("PilotSampleSize") are its own names (PS-15). */
export function factLabel(key: string): string {
  if (LABELS[key]) return LABELS[key]
  const words = key.replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
