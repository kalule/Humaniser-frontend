/**
 * The Abstract's guidance line, by document type. It used to read, for every document:
 *   "Summarize the study's purpose, method, and — once the thesis is complete — findings and contribution;
 *    before then, the intended design and significance. No citations."
 * which spoke of a thesis and of findings to a student writing a proposal. A proposal has no findings yet.
 */
export function abstractGuidance(isProposal: boolean): string {
  return isProposal
    ? 'Summarise the study’s purpose, planned method and expected significance. Describe the intended design, not results. No citations.'
    : 'Summarise the study’s purpose, method, findings and contribution. No citations.'
}
