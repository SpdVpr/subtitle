import { serverSite } from '@/i18n/server'
import { pageMetadata } from '@/lib/seo'
import { TRANSLATOR_DESCRIPTION, TRANSLATOR_TITLE } from '@/lib/translator-seo'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'

const { tr } = serverSite('cs')

export const metadata = pageMetadata({
  locale: 'cs',
  path: '/translate',
  absoluteTitle: true,
  title: tr(TRANSLATOR_TITLE),
  description: tr(TRANSLATOR_DESCRIPTION, SUPPORTED_LANGUAGES.length),
  keywords: ['překladač titulků', 'překlad titulků', 'AI překladač titulků', 'přeložit SRT', 'přeložit titulky do češtiny', 'online překlad titulků'],
})

export default function CzechTranslateLayout({ children }: { children: React.ReactNode }) {
  return children
}
