// Homepage search and sharing metadata. One place, used by the prerender (home.html) and by the page itself
// when reached through in-app navigation. Target intent: an AI research assistant for students.

export const SEO = {
  siteUrl: 'https://humaniseai.co.za',
  title: 'Humaniser: AI research assistant for students',
  description:
    "Find scholarly sources, write with them and check every citation against its source. One research workspace for Master's, Doctoral and Honours students.",
  ogImage: '/og-home.png',
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt: 'The Humaniser homepage: Research smarter. Write with confidence.',
} as const
