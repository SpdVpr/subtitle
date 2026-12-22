import { StructuredData } from '@/components/seo/structured-data'
import { serverSite } from '@/i18n/server'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'
import { TranslationInterface } from './translation-interface'
import { TranslationScreen } from './translation-screen'
import { TranslatorGuide } from './translator-guide'

export function TranslatorPage({ lang }: { lang?: string }) {
  const { tr, uiLocale } = serverSite(lang)
  const locale = uiLocale === 'cs' ? 'cs' : 'en'
  return <>
    <StructuredData uiLocale={uiLocale} locale={locale} page="translate" name={tr('AI subtitle translator')} />
    <TranslationScreen title={tr('Subtitle translator')}
      lead={tr('Translate SRT, VTT and ASS files online into %1 languages. The timing stays the same.', SUPPORTED_LANGUAGES.length)}>
      <TranslationInterface locale={locale} />
      <TranslatorGuide lang={uiLocale} />
    </TranslationScreen>
  </>
}
