import ctr12 from './styles/harvard-cite-them-right.csl?raw'
import ctr11 from './styles/harvard-cite-them-right-11th-edition.csl?raw'
import unisa from './styles/university-of-south-africa-harvard.csl?raw'
import uct from './styles/harvard-university-of-cape-town.csl?raw'
import stellenbosch from './styles/harvard-stellenbosch-university.csl?raw'
import nwu from './styles/harvard-north-west-university.csl?raw'
import cput from './styles/harvard-cape-peninsula-university-of-technology.csl?raw'
import dut from './styles/durban-university-of-technology-harvard.csl?raw'

/**
 * Harvard has no single rulebook: universities publish their own. Each variant is a CSL style from the
 * Citation Style Language repository (CC BY-SA 3.0; the attribution stays in each file's header).
 */
export type HarvardVariant = 'cite-them-right' | 'cite-them-right-11' | 'unisa' | 'uct' | 'stellenbosch' | 'nwu' | 'cput' | 'dut'

export const DEFAULT_HARVARD_VARIANT: HarvardVariant = 'cite-them-right'

export const HARVARD_VARIANTS: { id: HarvardVariant; label: string; csl: string }[] = [
  { id: 'cite-them-right', label: 'Cite Them Right (12th ed.)', csl: ctr12 },
  { id: 'cite-them-right-11', label: 'Cite Them Right (11th ed.)', csl: ctr11 },
  { id: 'unisa', label: 'UNISA', csl: unisa },
  { id: 'uct', label: 'University of Cape Town', csl: uct },
  { id: 'stellenbosch', label: 'Stellenbosch University', csl: stellenbosch },
  { id: 'nwu', label: 'North-West University', csl: nwu },
  { id: 'cput', label: 'Cape Peninsula University of Technology', csl: cput },
  { id: 'dut', label: 'Durban University of Technology', csl: dut },
]

export const isHarvardVariant = (v: unknown): v is HarvardVariant => HARVARD_VARIANTS.some(x => x.id === v)
export const harvardCsl = (v: HarvardVariant) => HARVARD_VARIANTS.find(x => x.id === v)!.csl
