import { alternates } from '@/i18n/site'
import { Metadata } from 'next'
import { FinderWorkspace } from '@/components/subtitles/finder-workspace'
import { PopularShelf } from '@/components/catalog/popular-shelf'
import { StructuredData } from '@/components/seo/structured-data'
import { SubtitleSearchGuide } from '@/components/subtitles/subtitle-search-guide'
import { SubtitleHubLinks } from '@/components/subtitles/subtitle-hub-links'

export const metadata: Metadata = {
  // Obecná stránka nástroje: slovo "stáhnout" je tu bezpečné. Nikdy ho nepoužívat
  // na katalogových stránkách konkrétních filmů (DMCA 2026-11-18).
  title: 'Titulky ke stažení k filmům, seriálům a anime',
  description: 'Stáhněte titulky k filmům, seriálům a anime v češtině, angličtině a 60+ dalších jazycích. Vyhledejte podle názvu, stáhněte SRT a případně ho přeložte nebo synchronizujte.',
  keywords: [
    'titulky ke stažení',
    'stáhnout titulky',
    'české titulky',
    'hledání titulků',
    'stahování titulků',
    'OpenSubtitles',
    'Jimaku titulky',
    'filmové titulky',
    'TV seriálové titulky',
    'anime titulky',
    'SRT stahování',
    'databáze titulků',
    'zdarma titulky'
  ],
  openGraph: {
    title: 'Titulky ke stažení k filmům, seriálům a anime | SubtitleBot',
    description: 'Vyhledávejte a stahujte titulky z databází OpenSubtitles a Jimaku. Najděte titulky pro filmy, TV seriály a anime.',
    url: '/cs/subtitles-search',
    images: [
      {
        url: '/og-image-cs.png',
        width: 1200,
        height: 630,
        alt: 'SubtitleBot Vyhledávání - Najděte a Stáhněte Titulky',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Titulky ke stažení k filmům, seriálům a anime | SubtitleBot',
    description: 'Vyhledávejte a stahujte titulky z databází OpenSubtitles a Jimaku.',
    images: ['/og-image-cs.png'],
  },
  alternates: alternates('/subtitles-search', 'cs'),
}

export default function CzechSubtitlesSearchPage() {
  return (
    <div className="sb-width sb-search-page">
      <StructuredData locale="cs" page="search" />
      <FinderWorkspace guide={<SubtitleSearchGuide locale="cs" />} locale="cs">
        <PopularShelf />
        <SubtitleHubLinks locale="cs" />
      </FinderWorkspace>
    </div>
  )
}
