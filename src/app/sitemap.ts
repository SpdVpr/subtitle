import { MetadataRoute } from 'next'
import { getGuides } from '@/content/guides'
import { getTools } from '@/content/tools'
import { catalogLanguages, catalogSeeds, catalogParts, catalogPath } from '@/lib/subtitle-catalog'
import { TRANSLATOR_UPDATED } from '@/lib/translator-seo'
import { languageTag, locales, localizedPath } from '@/i18n/site'

const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.subtitlebot.com').replace(/\/$/, '')
const contentLastModified = new Date('2026-12-14')

type Frequency = NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>

interface LocalizedPage {
  path: string
  changeFrequency: Frequency
  priority: number
  updated?: Date
}

const localizedPages: LocalizedPage[] = [
  { path: '', changeFrequency: 'weekly', priority: 1 },
  { path: '/translate', changeFrequency: 'weekly', priority: 0.9, updated: new Date(TRANSLATOR_UPDATED) },
  { path: '/generate-subtitles', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/subtitles-search', changeFrequency: 'weekly', priority: 1 },
  { path: '/live', changeFrequency: 'daily', priority: 0.8 },
  { path: '/subtitle-editor', changeFrequency: 'monthly', priority: 0.8 },
  { path: '/video-tools', changeFrequency: 'monthly', priority: 0.8 },
  { path: '/subtitle-popup', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/pricing', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/about', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/contact', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/guides', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/tools', changeFrequency: 'monthly', priority: 0.9 },
  { path: '/subtitles/movies', changeFrequency: 'daily', priority: 0.9 },
  { path: '/subtitles/tv', changeFrequency: 'daily', priority: 0.9 },
  { path: '/subtitles/popular', changeFrequency: 'daily', priority: 0.8 },
  { path: '/subtitles/latest', changeFrequency: 'daily', priority: 0.8 },
  { path: '/privacy', changeFrequency: 'yearly', priority: 0.2 },
  { path: '/terms', changeFrequency: 'yearly', priority: 0.2 },
  { path: '/cookies', changeFrequency: 'yearly', priority: 0.2 },
  { path: '/gdpr', changeFrequency: 'yearly', priority: 0.2 },
]

const generatedPages: LocalizedPage[] = [
  ...getGuides('en').map((guide) => ({ path: `/guides/${guide.slug}`, changeFrequency: 'monthly' as const, priority: 0.75 })),
  ...getTools('en').map((tool) => ({ path: `/tools/${tool.slug}`, changeFrequency: 'monthly' as const, priority: 0.8 })),
  ...catalogLanguages.map((language) => ({ path: `/subtitles/${language.slug}`, changeFrequency: 'daily' as const, priority: 0.75 })),
  ...[...catalogSeeds, ...catalogParts].map(media => ({ path: catalogPath(media), changeFrequency: 'daily' as const, priority: 0.7 })),
]

export default function sitemap(): MetadataRoute.Sitemap {
  return [...localizedPages, ...generatedPages].flatMap(({ path, changeFrequency, priority, updated = contentLastModified }) => {
    const url = (lang: typeof locales[number]) => baseUrl + localizedPath(path || '/', lang)
    const alternates = {
      languages: {
        ...Object.fromEntries(locales.map(lang => [languageTag(lang), url(lang)])),
        'x-default': url('en'),
      },
    }

    return locales.map(lang => ({ url: url(lang), lastModified: updated, changeFrequency, priority, alternates }))
  })
}
