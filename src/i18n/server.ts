import 'server-only'
import { createSite, isLocale, type Locale, type Messages } from './site'
import id from './messages/id.json'
import ar from './messages/ar.json'
import es from './messages/es.json'
import fr from './messages/fr.json'
import pt from './messages/pt-br.json'
import cs from './messages/cs.json'
import browserKeys from './messages/browser.json'

export const dictionaries: Record<Locale, Messages> = { en: {}, cs, id, ar, es, fr, 'pt-br': pt }
export function browserMessages(locale: Locale) {
  const all = dictionaries[locale]
  return Object.fromEntries(browserKeys.map(key => [key, all[key] ?? key]))
}
export function serverSite(language?: string) {
  const locale = isLocale(language) ? language : 'en'
  return createSite(locale, dictionaries[locale])
}

/** Translate authored content only, leaving slugs, modes, dates, examples and links intact. */
export function translatedContent<T>(item: T, language?: string): T {
  const { tr } = serverSite(language)
  function visit(value: unknown): unknown {
    if (typeof value === 'string') return tr(value)
    if (Array.isArray(value)) return value.map(visit)
    if (!value || typeof value !== 'object') return value
    return Object.fromEntries(Object.entries(value).map(([key, v]) =>
      [key, ['slug','mode','locale','category','updated','content','href'].includes(key) ? v : visit(v)]))
  }
  return visit(item) as T
}
