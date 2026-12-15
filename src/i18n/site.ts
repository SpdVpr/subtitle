export const LANGUAGES = {
  en: 'English', cs: 'Čeština', id: 'Bahasa Indonesia', ar: 'العربية',
  es: 'Español', fr: 'Français', 'pt-br': 'Português (Brasil)',
} as const
export type Locale = keyof typeof LANGUAGES
export const locales = Object.keys(LANGUAGES) as Locale[]
export const additionalLocales: Locale[] = locales.filter(lang => lang !== 'en' && lang !== 'cs')
export const publicPaths = [
  '/', '/subtitles-search', '/translate', '/generate-subtitles', '/pricing', '/video-tools', '/subtitle-editor',
  '/about', '/contact', '/tools', '/guides', '/live', '/subtitle-popup',
  '/privacy', '/terms', '/cookies', '/gdpr',
]
export const privatePaths = [
  '/batch', '/buy-credits', '/dashboard', '/login', '/register', '/forgot-password', '/verify-email',
  '/success', '/preview', '/feedback', '/my-feedback', '/cookie-settings', '/statistics',
]

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && Object.hasOwn(LANGUAGES, value)
}

export const languageTag = (locale: Locale) => locale === 'pt-br' ? 'pt-BR' : locale
export const direction = (locale: Locale) => locale === 'ar' ? 'rtl' : 'ltr'
export const prefix = (locale: Locale) => locale === 'en' ? '' : '/' + locale
const names = new Map<string, Intl.DisplayNames>()
export function languageName(code: string, locale: Locale, fallback = code.toUpperCase()) {
  try {
    if (!names.has(locale)) names.set(locale, new Intl.DisplayNames([languageTag(locale)], { type: 'language', fallback: 'none' }))
    return names.get(locale)?.of(code) || fallback
  } catch { return fallback }
}

export function pathLocale(path: string | null): Locale {
  const part = path?.split(/[/?#]/)[1]
  return isLocale(part) ? part : 'en'
}

export function barePath(path: string): string {
  const locale = pathLocale(path)
  return locale === 'en' ? path : path.slice(prefix(locale).length) || '/'
}

export function hasLocalizedRoute(path: string) {
  return publicPaths.includes(path) || privatePaths.includes(path) ||
    /^\/subtitles\/tv\/[a-z0-9-]+\/season-[1-9]\d*(?:\/episode-[1-9]\d*)?$/.test(path) ||
    /^\/(?:subtitles\/(?:(?:movie|tv)\/)?|guides\/|tools\/)[a-z0-9-]+$/.test(path)
}

/** Localize application routes only. Keep API paths, external URLs and signed query data intact. */
export function localizedPath(value: string, locale: Locale): string {
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return value
  const path = value.split(/[?#]/, 1)[0]
  const bare = barePath(path).replace(/\/$/, '') || '/'
  if (!hasLocalizedRoute(bare)) return value
  return (prefix(locale) + (bare === '/' ? '' : bare) || '/') + value.slice(path.length)
}

export function switchPath(value: string, locale: Locale) {
  const next = localizedPath(value, locale)
  const url = new URL(next, 'https://www.subtitlebot.com')
  const redirect = url.searchParams.get('redirect')
  if (redirect && redirect.startsWith('/') && !redirect.startsWith('//')) {
    url.searchParams.set('redirect', localizedPath(redirect, locale))
    return url.pathname + url.search + url.hash
  }
  return next
}

export function browserLocale(tags: readonly string[]): Locale | undefined {
  for (const tag of tags) {
    const base = tag.toLowerCase().split(/[-_]/)[0]
    if (base === 'pt') return 'pt-br'
    if (isLocale(base)) return base
  }
}

export function alternates(path: string, locale: Locale) {
  const en = path || '/'
  const variants = hasLocalizedRoute(en) ? locales : ['en', 'cs'] as const
  return {
    canonical: localizedPath(en, locale),
    languages: { ...Object.fromEntries(variants.map(lang => [languageTag(lang), localizedPath(en, lang)])), 'x-default': en },
  }
}

export type Messages = Record<string, string>
export function createSite(locale: Locale, messages: Messages) {
  const tr = (key: string, ...values: unknown[]): string => {
    const text = Object.hasOwn(messages, key) ? messages[key] : key
    return values.length ? text.replace(/%(\d+)/g, (_, index) => String(values[Number(index) - 1] ?? '')) : text
  }
  const localPath = (value: string) => value.includes('?redirect=') && value.startsWith('/') && !value.startsWith('//')
    ? switchPath(value, locale) : localizedPath(value, locale)
  return { tr, localPath, uiLocale: locale, uiPrefix: prefix(locale) }
}
