import { pageMetadata } from '@/lib/seo'
import { TRANSLATOR_DESCRIPTION, TRANSLATOR_TITLE } from '@/lib/translator-seo'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'

export const metadata = pageMetadata({
  locale: 'en',
  path: '/translate',
  absoluteTitle: true,
  title: TRANSLATOR_TITLE,
  description: TRANSLATOR_DESCRIPTION.replace('%1', String(SUPPORTED_LANGUAGES.length)),
  keywords: ['subtitle translator', 'AI subtitle translator', 'SRT translator', 'translate subtitles', 'translate SRT file', 'VTT translator', 'ASS subtitle translator'],
})

export default function TranslateLayout({ children }: { children: React.ReactNode }) {
  return children
}
