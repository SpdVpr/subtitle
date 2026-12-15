'use client'

import { useSite } from '@/i18n/client'
import { TranslationInterface } from '@/components/translation/translation-interface'
import { TranslationScreen } from '@/components/translation/translation-screen'
import { StructuredData } from '@/components/seo/structured-data'

export default function TranslatePage() {
  const { uiLocale } = useSite()
  return <>
    <StructuredData uiLocale={uiLocale} locale="en" page="translate" />
    <TranslationScreen>
      <TranslationInterface locale="en" />
    </TranslationScreen>
  </>
}
