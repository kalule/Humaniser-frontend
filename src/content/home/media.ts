// Every image and clip on the homepage, captured from the real app with a seeded demo account by
// scripts/capture-home-media.mjs (2026-12-01). A slot with no entry renders its marked placeholder; nothing here
// may be mocked up or edited to show behaviour the product does not have. Alt text and captions describe what
// the recording actually shows; re-check them whenever a clip is re-captured.

export interface MediaAsset {
  /** Served from public/home/. `*Small` are 640px-wide copies for narrow screens. */
  poster: { webp: string; avif?: string; webpSmall?: string; avifSmall?: string }
  video?: { webm: string; mp4: string }
  width: number
  height: number
  /** Says what the picture shows, including any text that matters. */
  alt: string
  caption?: string
}

export type MediaSlot =
  | 'hero'
  | 'group-find' | 'group-write' | 'group-verify' | 'group-improve' | 'group-analyse' | 'group-study'

const W = 1280
const H = 800

function clip(name: string, alt: string, caption?: string): MediaAsset {
  return {
    poster: { webp: `/home/${name}.webp`, avif: `/home/${name}.avif`, webpSmall: `/home/${name}-640.webp`, avifSmall: `/home/${name}-640.avif` },
    video: { webm: `/home/${name}.webm`, mp4: `/home/${name}.mp4` },
    width: W, height: H, alt, caption,
  }
}

export const MEDIA: Partial<Record<MediaSlot, MediaAsset>> = {
  hero: clip('hero',
    'Literature Search: the topic "remote work and employee wellbeing" is typed in and returns 75 scholarly results from OpenAlex, each with authors, journal, year, citation count and DOI.',
    'A real search: a topic in, scholarly sources out, each with its DOI and a link to the source.'),
  'group-find': clip('group-find',
    'Three papers from a Literature Search are added to the Research Library, which then lists them with authors, year and journal.',
    'Save papers from a search into your Research Library.'),
  'group-write': clip('group-write',
    'Citation Generator: a DOI is pasted and resolved via Crossref into an APA 7 reference for Perry, Rubino and Hunter (2018), with parenthetical and narrative in-text citations.',
    'Paste a DOI, get a formatted reference and in-text citations.'),
  'group-verify': clip('group-verify',
    'Verify Citations: a pasted draft with three citations is checked. The result for Perry (2020) is "Supported" and also notes "Year does not match your list", because the reference list says 2018, with a quote from the source that supports the claim.',
    'Each citation is checked against its source. Here a claim is supported, but the year in the text does not match the reference list.'),
  'group-improve': clip('group-improve',
    'Paraphraser: a sentence with grammar mistakes is rewritten side by side; the paraphrased version reads "The shift towards remote work has altered how employees experience stress…".',
    'Original and paraphrased text side by side.'),
  'group-analyse': clip('group-analyse',
    'Study Design sample size: for a correlation of 0.25 at a significance level of 0.05 and power of 0.80, it calculates a minimum of 123 completed responses and shows the formula, inputs and assumptions.',
    'A sample-size calculation that shows its inputs, formula and assumptions.'),
  'group-study': clip('group-study',
    'Document Chat: a PDF of lecture notes on sampling is uploaded and opens beside the chat, which offers suggested questions such as "Methods used" and "Limitations".',
    'Upload a PDF and ask questions about it beside the document.'),
}
