import type { RiskOfBiasTool } from '../types/systematicReview'
import { ROB_SYMBOLS, type RobLevel } from './robFigures'

/** One rating level of an appraisal tool: its name on the wire, what the student reads, and how it is drawn (always a word and a symbol, never a colour alone). */
export interface AppraisalLevel {
  value:  string
  label:  string
  level:  RobLevel
  symbol: string
  /** Tailwind classes for the chip; text is always >= 4.5:1 on its fill. */
  cls:    string
}

const CHIP = {
  low: 'bg-green-100 text-green-950 border-green-300',
  some: 'bg-amber-100 text-amber-950 border-amber-300',
  high: 'bg-red-100 text-red-950 border-red-300',
  critical: 'bg-red-200 text-red-950 border-red-400',
  noinfo: 'bg-sky-100 text-sky-950 border-sky-300',
  na: 'bg-slate-100 text-slate-900 border-slate-300',
} as const

const lv = (value: string, label: string, level: RobLevel): AppraisalLevel =>
  ({ value, label, level, symbol: ROB_SYMBOLS[level], cls: CHIP[level] })

export const PENDING_LEVEL: AppraisalLevel = lv('Pending', 'Not assessed', 'na')

export interface AppraisalToolInfo {
  id:       RiskOfBiasTool
  name:     string
  fitsFor:  string
  /** The levels a rating can be set to, best first. */
  levels:   AppraisalLevel[]
  /** The level that means the text did not say enough to judge. */
  unclear:  string
  /** Number of domains, for sentences. */
  domains:  number
}

export const APPRAISAL_TOOLS: Record<RiskOfBiasTool, AppraisalToolInfo> = {
  RobTwo: {
    id: 'RobTwo', name: 'RoB 2', fitsFor: 'randomised trials', unclear: 'SomeConcerns', domains: 5,
    levels: [lv('Low', 'Low', 'low'), lv('SomeConcerns', 'Some concerns', 'some'), lv('High', 'High', 'high')],
  },
  RobinsI: {
    id: 'RobinsI', name: 'ROBINS-I', fitsFor: 'non-randomised studies', unclear: 'NoInformation', domains: 7,
    levels: [lv('Low', 'Low', 'low'), lv('Moderate', 'Moderate', 'some'), lv('Serious', 'Serious', 'high'), lv('Critical', 'Critical', 'critical'),
      lv('NoInformation', 'No information', 'noinfo')],
  },
  JbiCrossSectional: {
    id: 'JbiCrossSectional', name: 'JBI Cross-Sectional', fitsFor: 'surveys, finance, business & social science studies', unclear: 'Unclear', domains: 8,
    levels: [lv('Yes', 'Yes', 'low'), lv('Unclear', 'Unclear', 'some'), lv('No', 'No', 'high'), lv('NotApplicable', 'N/A', 'na')],
  },
  CaspQualitative: {
    id: 'CaspQualitative', name: 'CASP Qualitative', fitsFor: 'qualitative & interview studies', unclear: 'CantTell', domains: 10,
    levels: [lv('Yes', 'Yes', 'low'), lv('CantTell', "Can't tell", 'some'), lv('No', 'No', 'high')],
  },
  Mmat: {
    id: 'Mmat', name: 'MMAT (Mixed Methods)', fitsFor: 'mixed-methods studies', unclear: 'CantTell', domains: 5,
    levels: [lv('Yes', 'Yes', 'low'), lv('CantTell', "Can't tell", 'some'), lv('No', 'No', 'high')],
  },
}

const OVERALL_CHECKLIST: Record<string, AppraisalLevel> = {
  HighQuality: lv('HighQuality', 'High quality', 'low'),
  ModerateQuality: lv('ModerateQuality', 'Moderate quality', 'some'),
  LowQuality: lv('LowQuality', 'Low quality', 'high'),
}

export function levelOf(tool: RiskOfBiasTool, value: string): AppraisalLevel {
  return APPRAISAL_TOOLS[tool].levels.find(l => l.value === value) ?? OVERALL_CHECKLIST[value] ?? PENDING_LEVEL
}
