/**
 * Display-only title tidy-up for lists that show paper titles (collection previews now; the Saved
 * papers list and the cite/drawer views can adopt it later). It never touches stored data or citation
 * output: a title that is not entirely upper case is returned exactly as it came.
 */

// Acronyms kept upper case when an all-caps title is converted. Words that are also ordinary English
// ("IT", "US", "WHO", "ART") are left out on purpose: lower-casing them is the lesser harm.
const ACRONYMS = new Set([
  'AI', 'ML', 'NLP', 'LLM', 'LLMS', 'ICT', 'ICTS', 'STEM', 'DNA', 'RNA', 'GDP', 'NGO', 'NGOS', 'SME', 'SMES', 'SMME', 'SMMES',
  'HIV', 'AIDS', 'UNAIDS', 'COVID', 'SARS', 'MERS', 'TB', 'HPV', 'STI', 'STIS', 'PTSD', 'ADHD', 'BMI', 'COPD', 'MRI', 'ICU', 'RCT', 'RCTS', 'NHS',
  'USA', 'UK', 'UN', 'EU', 'UNICEF', 'UNESCO', 'OECD', 'SADC', 'BRICS', 'ANC', 'WTO', 'IMF', 'SDG', 'SDGS', 'SHG', 'SHGS', 'CEO', 'HR',
])

// Proper nouns that sentence case would otherwise flatten. Deliberately small; anything missing
// simply renders in lower case after the first word.
const PROPER_NOUNS = new Set([
  'africa', 'african', 'africans', 'america', 'american', 'americans', 'europe', 'european', 'asia', 'asian', 'australia', 'australian',
  'india', 'indian', 'china', 'chinese', 'japan', 'japanese', 'brazil', 'brazilian', 'canada', 'canadian', 'britain', 'british', 'england', 'english',
  'nigeria', 'nigerian', 'kenya', 'kenyan', 'uganda', 'ugandan', 'ghana', 'ghanaian', 'zimbabwe', 'zimbabwean', 'zambia', 'zambian',
  'malawi', 'botswana', 'namibia', 'mozambique', 'lesotho', 'eswatini', 'tanzania', 'ethiopia', 'rwanda', 'egypt', 'morocco',
])
const DIRECTION_PHRASE = /\b(south|north|east|west)(?= (?:africa|african|korea|korean|asia|asian|america|american|london)\b)/gi

/** True when every letter is upper case (digits and punctuation ignored) and there are enough letters to judge. */
export function isAllCapsTitle(title: string): boolean {
  const letters = title.match(/\p{L}/gu) ?? []
  if (letters.length < 4) return false
  return letters.every(l => l === l.toUpperCase()) && letters.some(l => l !== l.toLowerCase())
}

const upperFirst = (s: string) => s.replace(/\p{L}/u, c => c.toUpperCase())

export function formatPaperTitle(title: string | null | undefined): string {
  if (!title) return ''
  if (!isAllCapsTitle(title)) return title

  let out = title.toLowerCase().replace(/[\p{L}\p{N}]+/gu, token => {
    const upper = token.toUpperCase()
    if (ACRONYMS.has(upper)) return upper
    if (/\d/.test(token) && /\p{L}/u.test(token)) return upper // "5G", "B12"
    return PROPER_NOUNS.has(token) ? upperFirst(token) : token
  })
  out = out.replace(DIRECTION_PHRASE, w => upperFirst(w))
  out = upperFirst(out)
  // A subtitle starts like a new sentence: "...: a scoping review" -> "...: A scoping review".
  return out.replace(/([:?!]\s+)(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase())
}
