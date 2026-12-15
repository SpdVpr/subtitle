import { alternates } from '@/i18n/site'
import { serverSite } from '@/i18n/server'
import { Metadata } from 'next'
import { FinderWorkspace } from '@/components/subtitles/finder-workspace'
import { PopularShelf } from '@/components/catalog/popular-shelf'
import { StructuredData } from '@/components/seo/structured-data'
import { SubtitleSearchGuide } from '@/components/subtitles/subtitle-search-guide'
import { SubtitleHubLinks } from '@/components/subtitles/subtitle-hub-links'

export const metadata: Metadata = {
  // Generic, title-agnostic tool page: "download" wording is safe and carries the
  // biggest GSC queries ("subtitles download", "subtitle downloader"). Never use it on
  // per-title catalog pages (DMCA notice 2026-11-18, see src/lib/subtitle-release-label.ts).
  title: 'Subtitles Download: Movie, TV & English Subtitle Downloader',
  description: 'Download subtitles for movies, TV shows and anime in English and 60+ languages. Free subtitle downloader: search by title, get the SRT, then translate or sync it.',
  keywords: [
    'subtitles download',
    'subtitle downloader',
    'download subtitles',
    'download subtitles for movies',
    'english subtitles',
    'subtitle search',
    'OpenSubtitles',
    'Jimaku subtitles',
    'movie subtitles',
    'TV show subtitles',
    'anime subtitles',
    'SRT download',
    'subtitle database',
    'free subtitles'
  ],
  openGraph: {
    title: 'Subtitles Download: Free Subtitle Downloader for Movies, TV & Anime | SubtitleBot',
    description: 'Download movie, TV, anime and English subtitles by title, year and language, then translate or sync the SRT file.',
    url: '/subtitles-search',
    images: [
      {
        url: '/og-image-en.png',
        width: 1200,
        height: 630,
        alt: 'SubtitleBot Search - Find and Download Subtitles',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Subtitles Download: Free Subtitle Downloader for Movies, TV & Anime | SubtitleBot',
    description: 'Download movie, TV, anime and English subtitles by title, year and language.',
    images: ['/og-image-en.png'],
  },
  alternates: alternates('/subtitles-search', 'en'),
}

export default async function SubtitlesSearchPage({ params }: { params: Promise<{ locale?: string }> }) {
  const { uiLocale } = serverSite((await params).locale)

  return (
    <div className="sb-width sb-search-page">
      <StructuredData uiLocale={uiLocale} locale="en" page="search" />
      <FinderWorkspace guide={<SubtitleSearchGuide lang={uiLocale} locale="en" />} locale="en">
        <PopularShelf />
        <SubtitleHubLinks lang={uiLocale} locale="en" />
      </FinderWorkspace>
    </div>
  )
}
