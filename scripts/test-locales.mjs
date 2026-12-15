import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { locales, additionalLocales, alternates, localizedPath, barePath, pathLocale, browserLocale, switchPath, createSite, languageTag, direction, publicPaths, privatePaths } from '../src/i18n/site.ts'
import { langOfPath, activityOf, pageTemplate } from '../src/lib/traffic/core.ts'

const dictionary = name => JSON.parse(readFileSync(new URL('../src/i18n/messages/' + name + '.json', import.meta.url), 'utf8'))
const client = dictionary('browser')
const keys = Object.keys(dictionary('cs')).sort()
const placeholders = s => (s.match(/%\d+/g) || []).sort()
for (const locale of locales) {
  for (const path of [...publicPaths, ...privatePaths, '/subtitles/movie/example', '/tools/srt-validator',
    '/subtitles/tv/chernobyl/season-1', '/subtitles/tv/breaking-bad/season-1/episode-7']) {
    const route = localizedPath(path, locale)
    assert.equal(barePath(route), path)
    assert.equal(pathLocale(route), locale)
    assert.equal(langOfPath(route), locale)
    assert.equal(localizedPath(route, locale), route)
    const metadata = alternates(path, locale)
    assert.equal(metadata.canonical, route)
    assert.equal(metadata.languages[languageTag(locale)], route)
    assert.equal(Object.keys(metadata.languages).length, locales.length + 1)
  }
  assert.equal(activityOf(localizedPath('/subtitles/tv/sample', locale)).activity, 'catalog_title')
  assert.equal(pageTemplate(localizedPath('/subtitles/movie/sample', locale)), localizedPath('/subtitles/movie/example', locale).replace('example', '…'))
  if (locale === 'en') continue
  const messages = dictionary(locale)
  assert.deepEqual(Object.keys(messages).sort(), keys)
  for (const key of keys) {
    assert.ok(messages[key]?.trim(), locale + ' missing ' + key)
    assert.deepEqual(placeholders(messages[key]), placeholders(key), locale + ' parameters in ' + key)
  }
  for (const key of client) assert.ok(messages[key], locale + ' missing UI text ' + key)
  const { tr } = createSite(locale, messages)
  assert.match(tr('Results: %1', 42), /42/)
  assert.equal(tr('Unknown message'), 'Unknown message')
}
assert.equal(additionalLocales.length, 5)
assert.equal(browserLocale(['pt-BR']), 'pt-br')
assert.equal(browserLocale(['ko', 'es-MX']), 'es')
assert.equal(direction('ar'), 'rtl')
assert.equal(direction('fr'), 'ltr')
assert.equal(switchPath('/ar/translate?targetLanguage=id&sourceLanguage=en#preview', 'fr'), '/fr/translate?targetLanguage=id&sourceLanguage=en#preview')
assert.equal(switchPath('/cs/register?redirect=%2Fcs%2Ftranslate%3FtargetLanguage%3Did', 'pt-br'), '/pt-br/register?redirect=%2Fpt-br%2Ftranslate%3FtargetLanguage%3Did')
for (const path of ['/admin', '/api/translate', 'https://example.org/', '//example.org', '#preview', 'mailto:info@example.org']) {
  assert.equal(localizedPath(path, 'id'), path)
}
console.log('Locale checks passed for', locales.length, 'languages and', keys.length, 'messages')
