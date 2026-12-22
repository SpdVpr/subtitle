import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { additionalLocales, alternates, isLocale, languageName, localizedPath, privatePaths } from '@/i18n/site'
import { serverSite } from '@/i18n/server'
import { catalogMetadata } from '@/components/catalog/catalog-detail-route'
import { catalogLanguages, fetchLanguageCatalogTitles } from '@/lib/subtitle-catalog'
import { toOpenSubtitlesLanguageCodes } from '@/lib/subtitle-catalog-languages'
import { getGuide } from '@/content/guides'
import { getTool } from '@/content/tools'
import { TRANSLATOR_DESCRIPTION, TRANSLATOR_TITLE } from '@/lib/translator-seo'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'

type Props = { params: Promise<{ locale: string; segments?: string[] }> }

const titles: Record<string, string> = {
  '/': 'AI Subtitle Translation', '/translate': TRANSLATOR_TITLE, '/subtitles-search': 'Find Subtitles',
  '/pricing': 'Pricing', '/register': 'Create Account', '/login': 'Sign In', '/buy-credits': 'Buy Credits',
  '/dashboard': 'Dashboard', '/preview': 'Preview', '/batch': 'Batch Translation', '/feedback': 'Feedback',
  '/my-feedback': 'My Feedback', '/statistics': 'Statistics', '/verify-email': 'Verify your email',
  '/forgot-password': 'Reset Password', '/success': 'Payment successful', '/video-tools': 'Video Tools',
  '/subtitle-editor': 'Subtitle Editor', '/subtitle-popup': 'Subtitle Overlay', '/guides': 'Subtitle Guides',
  '/tools': 'Subtitle Tools', '/live': 'Movie Quiz', '/cookies': 'Cookie Policy', '/cookie-settings': 'Cookie Settings',
  '/privacy': 'Privacy Policy', '/gdpr': 'GDPR Compliance', '/terms': 'Terms of Service',
  '/contact': 'Contact Us', '/about': 'About Us', '/subtitles/movies': 'Movie subtitles',
  '/subtitles/tv': 'TV series subtitles', '/subtitles/latest': 'Latest titles in the subtitle catalog',
  '/subtitles/popular': 'Popular movie and TV subtitles',
}

export async function internationalMetadata({ params }: Props): Promise<Metadata> {
  const { locale, segments = [] } = await params
  if (!isLocale(locale) || !additionalLocales.includes(locale)) notFound()
  const { tr } = serverSite(locale)
  const path = '/' + segments.join('/')
  const [section, type] = segments
  let title = titles[path] ? tr(titles[path]) : ''
  let description = tr('Find film and TV subtitles in 94 languages. Download a free 5-minute translation sample.')
  let index = !privatePaths.includes(path)
  if (path === '/') description = tr('Find subtitles for a film or series, translate a file into one of 94 languages or create timed subtitles from the audio in your video.')
  if (path === '/translate') description = tr(TRANSLATOR_DESCRIPTION, SUPPORTED_LANGUAGES.length)
  if (path === '/pricing' || path === '/buy-credits') description = tr('Credits for transcription and translation') + ' · ' + tr('5 minutes free · Full files use credits')
  if (section === 'subtitles' && (type === 'movie' || type === 'tv') && segments.length >= 3) {
    return catalogMetadata(type, segments.slice(2).join('/'), locale)
  } else if (section === 'subtitles' && !title && segments.length === 2) {
    const lang = catalogLanguages.find(entry => entry.slug === type)
    if (!lang) notFound()
    const name = languageName(lang.code, locale, lang.name)
    title = tr('Subtitles in %1', name)
    description = tr('Browse movies and TV shows with %1 subtitles. Compare versions and translate other files when needed.', name)
    index = (await fetchLanguageCatalogTitles(toOpenSubtitlesLanguageCodes(lang.code))).length >= 3
  } else if ((section === 'tools' || section === 'guides') && segments.length === 2) {
    const item = section === 'tools' ? getTool(type, 'en') : getGuide(type, 'en')
    if (!item) notFound()
    title = tr(item.title)
    description = tr(item.description)
  }
  if (!title) notFound()
  const meta = { title, description, url: localizedPath(path, locale), siteName: 'SubtitleBot' }
  return {
    // The translator title is already long and Google shows the site name separately.
    title: path === '/translate' ? { absolute: title } : title,
    description, alternates: alternates(path, locale), keywords: null,
    robots: { index, follow: !privatePaths.includes(path) },
    openGraph: { ...meta, type: 'website', images: ['/og-image-en.png'] },
    twitter: { title, description, card: 'summary_large_image', images: ['/og-image-en.png'] },
  }
}

export function fixedMetadata(segments: string[]) {
  return async ({ params }: { params: Promise<{ locale: string }> }) =>
    internationalMetadata({ params: Promise.resolve({ locale: (await params).locale, segments }) })
}
