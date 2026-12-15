'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useExposure } from '@/hooks/use-translator-trace'
import { track, flush } from '@/lib/traffic/client'
import { useEffect, useRef, useState } from 'react'
import { Globe, X } from 'lucide-react'
import { LANGUAGES, barePath, browserLocale, hasLocalizedRoute, isLocale, languageTag, locales, pathLocale, switchPath, type Locale } from '@/i18n/site'
import { useSite } from '@/i18n/client'

const preference = 'subtitlebot.interface-language'

function changeLanguage(locale: Locale, suggested = false) {
  track(suggested ? 'locale_accept' : 'locale_select', { from: pathLocale(location.pathname), to: locale })
  flush()
  try { localStorage.setItem(preference, locale) } catch {}
  return switchPath(location.pathname + location.search + location.hash, locale)
}

export function LanguageSwitcher() {
  const pathname = usePathname()
  const router = useRouter()
  const { tr } = useSite()
  const locale = pathLocale(pathname)
  if (!hasLocalizedRoute(barePath(pathname))) return null
  return (
    <label className="relative inline-flex h-11 min-w-16 items-center justify-center gap-1 rounded-lg border px-2 text-sm focus-within:ring-2 focus-within:ring-primary">
      <Globe className="h-4 w-4" aria-hidden="true" />
      <span className="uppercase xl:hidden" aria-hidden="true">{locale === 'pt-br' ? 'PT' : locale}</span>
      <span className="hidden xl:inline" lang={languageTag(locale)} dir="auto" aria-hidden="true">{LANGUAGES[locale]}</span>
      <select aria-label={tr('Website language')} className="absolute inset-0 h-full w-full cursor-pointer text-base opacity-0"
        value={locale} onChange={event => {
          const value = event.target.value
          if (isLocale(value)) router.push(changeLanguage(value))
        }}>
        {locales.map(lang => <option key={lang} value={lang} lang={languageTag(lang)} dir="auto">{LANGUAGES[lang]}</option>)}
      </select>
    </label>
  )
}

const invitations: Record<Locale, string> = {
  en: 'Switch to English', cs: 'Přepnout do češtiny', id: 'Gunakan bahasa Indonesia',
  es: 'Cambiar a español', fr: 'Passer au français', ar: 'التبديل إلى العربية', 'pt-br': 'Mudar para português do Brasil',
}

export function LanguageSuggestion() {
  const path = usePathname()
  const router = useRouter()
  const { tr } = useSite()
  const [suggested, setSuggested] = useState<Locale>()
  const control = useRef<HTMLButtonElement>(null)
  const visible = suggested && pathLocale(path) === 'en' && hasLocalizedRoute(path)
  useExposure(control, visible ? suggested : '', () => track('locale_view', { from: 'en', to: suggested }))
  useEffect(() => {
    if (pathLocale(path) !== 'en' || !hasLocalizedRoute(path)) { setSuggested(undefined); return }
    try {
      if (sessionStorage.getItem('subtitlebot.dismiss-language')) return
      const saved = localStorage.getItem(preference)
      const language = isLocale(saved) ? saved : browserLocale(navigator.languages?.length ? navigator.languages : [navigator.language])
      setSuggested(language === 'en' ? undefined : language)
    } catch {}
  }, [path])
  if (!visible || !suggested) return null
  return <div className="flex items-center justify-center gap-2 border-b bg-muted/60 px-3 py-1 text-sm">
    <button ref={control} lang={languageTag(suggested)} dir="auto"
      className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-semibold text-foreground underline decoration-primary decoration-2 underline-offset-4 hover:bg-background" onClick={() => {
      router.push(changeLanguage(suggested, true))
      setSuggested(undefined)
    }}><Globe className="h-4 w-4 shrink-0 text-primary" aria-hidden="true"/>{invitations[suggested]}</button>
    <button className="grid h-11 w-11 place-items-center" aria-label={tr('Close')} onClick={() => {
      track('locale_dismiss', { from: 'en', to: suggested })
      try { sessionStorage.setItem('subtitlebot.dismiss-language', '1') } catch {}
      setSuggested(undefined)
    }}><X className="h-4 w-4" /></button>
  </div>
}
