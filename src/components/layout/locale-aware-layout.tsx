'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { Header } from './header'
import { Footer } from './footer'
import { additionalLocales, direction, languageTag, pathLocale } from '@/i18n/site'
import { LanguageSuggestion } from '@/components/ui/language-switcher'
import { CheckoutFeedback } from '@/components/credits/checkout-feedback'

interface LocaleAwareLayoutProps {
  children: React.ReactNode
  translated?: boolean
}

export function LocaleAwareLayout({ children, translated = false }: LocaleAwareLayoutProps) {
  const pathname = usePathname()
  const locale = pathLocale(pathname)
  useEffect(() => {
    document.documentElement.lang = languageTag(locale)
    document.documentElement.dir = direction(locale)
  }, [locale])

  // The translated layout supplies its own server-loaded dictionary and chrome.
  if (!translated && (locale === 'cs' || additionalLocales.includes(locale))) return children
  return (
    <div lang={languageTag(locale)} dir={direction(locale)} className="relative flex min-h-screen flex-col bg-background">
      <Header />
      <CheckoutFeedback key={pathname} />
      <LanguageSuggestion />
      <main className="flex-1 bg-background">{children}</main>
      <Footer locale={locale === 'cs' ? 'cs' : 'en'} />
    </div>
  )
}
