import { StartPage } from '@/components/layout/start-page'
import type { Metadata } from 'next'
import { alternates } from '@/i18n/site'

export const metadata: Metadata = {
  title: { absolute: "SubtitleBot – Hledání, překlad a tvorba titulků" },
  description: "Najděte titulky, přeložte je do jednoho z 94 jazyků nebo je vytvořte ze zvuku videa. První soubor zdarma, ať už vyberete titulky nebo video.",
  keywords: [
    "AI překlad titulků",
    "SRT překladač",
    "video titulky",
    "Google AI překlad",
    "vícejazyčné titulky",
    "převodník titulků",
    "překlad titulků zdarma",
    "profesionální překladač titulků",
    "přeložit titulky do češtiny",
    "přeložit titulky do angličtiny",
    "kontextový překlad",
    "AI titulky",
    "automatický překlad titulků"
  ],
  openGraph: {
    title: "SubtitleBot – Hledání, překlad a tvorba titulků",
    description: "Najděte titulky, přeložte je nebo je vytvořte přímo ze zvuku videa.",
    url: '/cs',
    siteName: "SubtitleBot",
    images: [
      {
        url: '/og-image-cs.png',
        width: 1200,
        height: 630,
        alt: "SubtitleBot - AI Překlad Titulků s podporou 94 jazyků",
      },
    ],
    locale: 'cs_CZ',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: "SubtitleBot – Hledání, překlad a tvorba titulků",
    description: "Najděte titulky, přeložte je nebo je vytvořte přímo ze zvuku videa.",
    images: ['/og-image-cs.png'],
    creator: '@SubtitleBot',
    site: '@SubtitleBot',
  },
  alternates: alternates('/', 'cs'),
};

export default function CzechHome() {
  return <StartPage lang="cs" />
}
