/**
 * Display and format-time title normalisation. The stored source title is never changed; callers
 * pass the stored title in and use the result for what a reader sees or what a reference prints.
 */

/** Acronyms that stay upper-case. Anything else with no vowel (ARDL, GDP, NGO) is also kept. */
const ACRONYMS = new Set([
  'sa', 'hiv', 'aids', 'ict', 'icts', 'ai', 'uk', 'usa', 'us', 'eu', 'un', 'who', 'oecd', 'sadc', 'brics', 'nsfas',
  'covid', 'covid-19', 'sars', 'stem', 'lms', 'mooc', 'moocs', 'ii', 'iii', 'iv', 'vi', 'vii', 'viii', 'ix',
  'ngo', 'ngos', 'smme', 'smmes', 'gdp', 'ardl', 'var', 'vecm', 'ols', 'arch', 'garch', 'ceo', 'it', 'tv',
])

/** Proper nouns that sentence case would otherwise lower. Multi-word entries are matched first. */
const PROPER_PHRASES = [
  'South Africa', 'North America', 'South America', 'Latin America', 'Sub-Saharan Africa', 'United States',
  'United Kingdom', 'New Zealand', 'Middle East', 'Western Cape', 'Eastern Cape', 'Northern Cape', 'Free State',
  'KwaZulu-Natal', 'World Bank',
]
const PROPER_WORDS = new Set([
  'africa', 'african', 'africans', 'south-african', 'europe', 'european', 'asia', 'asian', 'america', 'american',
  'australia', 'australian', 'britain', 'british', 'england', 'english', 'china', 'chinese', 'india', 'indian',
  'nigeria', 'nigerian', 'kenya', 'kenyan', 'ghana', 'ghanaian', 'zimbabwe', 'zimbabwean', 'botswana', 'namibia',
  'zambia', 'uganda', 'tanzania', 'ethiopia', 'egypt', 'brazil', 'brazilian', 'russia', 'russian', 'germany', 'german',
  'france', 'french', 'canada', 'canadian', 'japan', 'japanese', 'johannesburg', 'pretoria', 'gauteng', 'durban',
  'covid', 'zulu', 'xhosa', 'afrikaans', 'islam', 'islamic', 'christian', 'christianity', 'marxist', 'keynesian',
])

const LETTER = /\p{L}/u
const hasVowel = (w: string) => /[aeiouyàáâäèéêëìíîïòóôöùúûü]/i.test(w)

/** True only when the title has letters and none of them is lower-case. */
export function isAllCapsTitle(title: string): boolean {
  const letters = title.replace(/[^\p{L}]/gu, '')
  return letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()
}

function sentenceCase(title: string): string {
  let text = title.toLowerCase()
  for (const phrase of PROPER_PHRASES) {
    const escaped = phrase.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'gu'), phrase)
  }
  // Tokens are words with their punctuation; separators (space, en/em dash, slash) are kept as they were.
  let sentenceStart = true
  return text.split(/(\s+|[–—/])/).map(part => {
    if (part === '' || /^(\s+|[–—/])$/.test(part)) return part
    const bare = part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    const key = bare.toLowerCase()
    let out = part
    if (/[A-Z]/.test(bare) && bare !== key) out = part // a proper noun phrase restored above
    else if (ACRONYMS.has(key) || (key.length >= 2 && key.length <= 6 && LETTER.test(key) && !hasVowel(key) && /^\p{L}+$/u.test(key))) {
      out = part.replace(bare, bare.toUpperCase())
    } else if (PROPER_WORDS.has(key)) {
      out = part.replace(bare, bare.split('-').map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('-'))
    } else if (sentenceStart) {
      out = part.replace(/\p{L}/u, c => c.toUpperCase())
    }
    if (bare) sentenceStart = /[:?!.]$/.test(part)
    return out
  }).join('')
}

/**
 * Sentence case for an ALL-CAPS title; any other title is returned untouched, because a title with a
 * single lower-case letter was written by a person who chose its capitals.
 */
export function displayTitle(title: string | null | undefined): string {
  const t = (title ?? '').trim().replace(/\s+/g, ' ')
  return isAllCapsTitle(t) ? sentenceCase(t) : t
}
