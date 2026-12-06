import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import remarkGfm from 'remark-gfm'

// Generated charts are embedded raster images. Other data URLs retain the
// renderer's default protection, including links and SVG content.
export function proposalUrlTransform(url: string, key: string): string {
  if (key === 'src' && /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z\d+/=\s]+$/i.test(url)) return url
  return defaultUrlTransform(url)
}

// Cross-reference tokens ({{ref:methodology.sampling}}) are resolved by the server when a section is saved, shown or exported
// (SectionReferenceRegistry). A draft that is still streaming can briefly hold one: name the section, without a number.
const REF_TITLES: Record<string, string> = {
  introduction: 'Introduction', background: 'Background', literature: 'Literature Review', problem: 'Problem Statement',
  justification: 'Justification', framework: 'Conceptual Framework', theory: 'Conceptual Framework', rq: 'Research Questions',
  'general-objective': 'General Objective', objectives: 'Specific Objectives', hypotheses: 'Hypotheses',
  'methodology.area': 'Study Area', design: 'Study Design', 'methodology.design': 'Study Design',
  'methodology.population': 'Study Population', 'methodology.eligibility': 'Inclusion/Exclusion Criteria',
  'methodology.samplesize': 'Sample Size', 'methodology.sampling': 'Sampling Procedure', variables: 'Study Variables',
  'methodology.variables': 'Study Variables', analysis: 'Data Analysis Plan', 'methodology.analysis': 'Data Analysis Plan',
  'methodology.datacollection': 'Data Collection', 'methodology.quality': 'Quality Assurance',
  'methodology.datamanagement': 'Data Management', ethics: 'Ethical Considerations', limitations: 'Study Limitations',
  timeline: 'Timeline', budget: 'Budget', dissemination: 'Dissemination',
}

export function resolveSectionRefs(content: string): string {
  if (!content.includes('{{')) return content
  return content.replace(/\{\{\s*ref\s*:\s*([A-Za-z0-9._-]+)\s*\}\}/g, (_, key: string) => {
    const title = REF_TITLES[key.toLowerCase()]
    return title ? `the ${title} section` : 'the relevant section'
  })
}

export function ProposalMarkdown({ content }: { content: string }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} urlTransform={proposalUrlTransform}>{resolveSectionRefs(content)}</ReactMarkdown>
}
