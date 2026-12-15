import { notFound } from 'next/navigation'
import { SiteProvider } from '@/i18n/client'
import { additionalLocales, direction, isLocale, languageTag } from '@/i18n/site'
import { browserMessages } from '@/i18n/server'
import { LocaleAwareLayout } from '@/components/layout/locale-aware-layout'
import { CookieBannerEN } from '@/components/cookie-banner-en'

export const generateStaticParams = () => additionalLocales.map(locale => ({ locale }))

export default async function InternationalLayout({ children, params }: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale) || !additionalLocales.includes(locale)) notFound()
  return (
    <SiteProvider locale={locale} messages={browserMessages(locale)}>
      <div lang={languageTag(locale)} dir={direction(locale)}>
        <LocaleAwareLayout translated>{children}</LocaleAwareLayout>
        <CookieBannerEN />
      </div>
    </SiteProvider>
  )
}
