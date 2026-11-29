// A quick, advisory read of a research question: does it name who (population), what (topic or relationship) and where
// (context)? Plain pattern matching, no model call, and it never blocks approval. It can be wrong, so every hint is phrased
// as a prompt to look, not a verdict.

export interface QuestionCheckItem { key: 'who' | 'what' | 'where'; label: string; ok: boolean; hint: string }

const WHO = /\b(students?|learners?|pupils?|children|child|adolescents?|adults?|women|men|patients?|nurses?|doctors?|teachers?|lecturers?|employees?|workers?|staff|managers?|leaders?|participants?|people|persons?|farmers?|graduates?|residents?|users?|consumers?|customers?|households?|families|firms?|companies|organi[sz]ations?|institutions?|universities|schools?|communities|youth|elderly|professionals?|practitioners?|entrepreneurs?|smes?|researchers?|citizens?|respondents?|players?|athletes?|clinicians?)\b/i
const WHAT = /\b(effects?|impacts?|influences?|relationships?|associations?|links?|role|roles|determinants?|factors?|drivers?|predictors?|barriers?|enablers?|challenges?|experiences?|perceptions?|attitudes?|outcomes?|effectiveness|use of|adoption|implementation|interventions?|styles?|performance|productivity|satisfaction|quality|access|prevalence|trends?|strategies|practices|approaches|methods?)\b/i
const WHERE_PHRASE = /\b(in|within|across|at|among|amongst|throughout|from)\s+(the\s+|a\s+|an\s+)?[\p{L}][\p{L}'’-]*(\s+[\p{L}][\p{L}'’-]*)?/iu
const WHERE_NOUN = /\b(sector|country|countries|region|province|state|city|district|hospital|clinic|school|university|campus|setting|context|industry|municipalit(y|ies)|africa|europe|asia|america|australia|uk|usa|nigeria|kenya|ghana|india|china|brazil)\b/i

/** Words that are not a place on their own ("in relation to", "in terms of", "in the literature"). */
const NOT_A_PLACE = /\b(in|within|across|at|among|amongst|throughout|from)\s+(the\s+)?(relation|terms|order|particular|general|addition|response|light|view|regard|contrast|support|line|favou?r|literature|studies|research|existing|published|previous|recent)\b/i

export function checkQuestion(question: string): QuestionCheckItem[] {
  const q = question.trim()
  const empty = q.length === 0
  const who = !empty && WHO.test(q)
  const what = !empty && (WHAT.test(q) || q.split(/\s+/).length >= 7)
  const where = !empty && (WHERE_NOUN.test(q) || (WHERE_PHRASE.test(q) && !NOT_A_PLACE.test(q.replace(WHERE_NOUN, 'sector'))))
  return [
    { key: 'who', label: 'Who', ok: who, hint: who ? 'A population is named.' : 'Name the people, groups or organisations the paper is about.' },
    { key: 'what', label: 'What', ok: what, hint: what ? 'A topic or relationship is named.' : 'Say what is being examined: an effect, relationship, experience or practice.' },
    { key: 'where', label: 'Where', ok: where, hint: where ? 'A setting or context is named.' : 'Say where: a country, sector, institution or setting.' },
  ]
}

/** Two entries are the same text for suggestion purposes when they differ only by case, spacing or end punctuation. */
export function sameText(a: string | null | undefined, b: string | null | undefined): boolean {
  const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim()
  return norm(a) === norm(b)
}

export function sameList(a: readonly string[], b: readonly string[]): boolean {
  const x = a.map(s => s.trim()).filter(Boolean)
  const y = b.map(s => s.trim()).filter(Boolean)
  return x.length === y.length && x.every((s, i) => sameText(s, y[i]))
}

export const MIN_SOURCES_MIN = 3
export const MIN_SOURCES_MAX = 200
