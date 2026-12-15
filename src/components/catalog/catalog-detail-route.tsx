import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { alternates, localizedPath, type Locale } from '@/i18n/site'
import { serverSite } from '@/i18n/server'
import { catalogPath, catalogTitle, fetchCatalogResult, getCatalogSeed } from '@/lib/subtitle-catalog'
import { CatalogMediaPage } from './catalog-media-page'

// Metadata and the visible page must use exactly the same sample.
const load = cache(async (type: string, slug: string) => {
  if (type !== 'movie' && type !== 'tv') notFound()
  const media = getCatalogSeed(type, slug)
  if (!media) notFound()
  return fetchCatalogResult(media)
})

export async function catalogMetadata(type: string, slug: string, locale: Locale): Promise<Metadata> {
  const { media, fetched, subtitles } = await load(type, slug)
  const { tr } = serverSite(locale)
  const path = catalogPath(media)
  const name = catalogTitle(media)
  const title = name + ' · ' + tr('Subtitles')
  const description = tr('Check subtitle languages and timing for %1, compare versions and translate a matching file.', name)
  const url = localizedPath(path, locale)
  return {
    title, description,
    robots: { index: fetched && subtitles.length >= 2, follow: true },
    alternates: alternates(path, locale),
    openGraph: { title: title + ' | SubtitleBot', description, url, images: [locale === 'cs' ? '/og-image-cs.png' : '/og-image-en.png'] },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export async function renderCatalogDetail(type: string, slug: string, locale: Locale) {
  return <CatalogMediaPage result={await load(type, slug)} locale={locale === 'cs' ? 'cs' : 'en'} lang={locale} />
}
