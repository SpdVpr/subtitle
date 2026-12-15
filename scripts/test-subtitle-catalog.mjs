import assert from 'node:assert/strict'
import {
  catalogSeeds, getOpenSubtitlesSourceUrl, pickBestSubtitle, catalogFileAllowed, catalogParts, catalogPath,
  catalogTitle, catalogSearchTitle, getCatalogSeed, buildSearchUrl, parseSubtitles, catalogLanguages,
  featuredTitles, popularCatalogTitles, relatedCatalogSeeds, fetchCatalogLanguageAvailability,
} from '../src/lib/subtitle-catalog.ts'
import { detectPreferredLanguage, fromOpenSubtitlesLanguageCode, toOpenSubtitlesLanguageCodes } from '../src/lib/subtitle-catalog-languages.ts'

assert.equal(
  getOpenSubtitlesSourceUrl({
    url: 'https://www.opensubtitles.com/es/subtitles/13913612-dune-2021-bluray-2160p-proper-es-srt',
    slug: 'dune-2021-bluray-2160p-proper-es-srt',
  }),
  'https://www.opensubtitles.com/es/subtitles/13913612-dune-2021-bluray-2160p-proper-es-srt',
)

assert.equal(
  getOpenSubtitlesSourceUrl({ slug: 'dune-2021-1080p-hmax-web-dl-ddp5-1-atmos-x264-evo' }),
  'https://www.opensubtitles.com/en/subtitles/dune-2021-1080p-hmax-web-dl-ddp5-1-atmos-x264-evo',
)

assert.equal(getOpenSubtitlesSourceUrl(), 'https://www.opensubtitles.com/')
const catalog = { fetched: true, subtitles: [{ fileIds: [17, 18] }] }
assert.equal(catalogFileAllowed(catalog, 18), true)
assert.equal(catalogFileAllowed(catalog, 19), false)
assert.equal(catalogFileAllowed(catalog, '18'), false)
assert.equal(catalogFileAllowed({ ...catalog, fetched: false }, 18), false)
assert.equal(getOpenSubtitlesSourceUrl({ url: 'https://example.org/', slug: 'null' }), 'https://www.opensubtitles.com/')

const slugs = catalogSeeds.map((seed) => `${seed.type}/${seed.slug}`)
const imdbIds = catalogSeeds.map((seed) => `${seed.type}/${seed.imdbId}`)

assert.equal(new Set(slugs).size, slugs.length, 'Catalog routes must be unique')
assert.equal(new Set(imdbIds).size, imdbIds.length, 'Catalog IMDb IDs must be unique within each media type')
assert.ok(catalogSeeds.some((seed) => seed.slug === 'dune-part-two-2024'))
assert.ok(catalogSeeds.some((seed) => seed.slug === '3-idiots-2009'))
assert.equal(catalogSeeds.filter(seed => seed.type === 'movie').length, 74)
assert.equal(catalogSeeds.filter(seed => seed.type === 'tv').length, 25)
assert.equal(catalogParts.length, 14)
assert.equal(catalogParts.filter(part => part.episode).length, 12)
assert.equal(catalogLanguages.length, 14)
assert.equal(featuredTitles.length, 12)
assert.equal(new Set([...catalogSeeds, ...catalogParts].map(catalogPath)).size, 113)
for (const item of [...catalogSeeds, ...catalogParts]) {
  assert.equal(getCatalogSeed(item.type, item.slug), item)
  assert.ok(item.imdbId > 0 && item.title && item.year && item.description)
  assert.ok(!relatedCatalogSeeds(item).some(other => other.slug === (item.seriesSlug || item.slug)))
}
assert.ok(relatedCatalogSeeds(getCatalogSeed('movie', 'dune-2021')).some(item => item.slug === 'dune-1984'))
assert.ok(relatedCatalogSeeds(getCatalogSeed('tv', 'breaking-bad')).some(item => item.slug === 'better-call-saul'))
assert.equal(getCatalogSeed('movie', 'breaking-bad/season-1/episode-1'), undefined)
assert.equal(getCatalogSeed('tv', 'breaking-bad/season-1/episode-8'), undefined)
assert.equal(getCatalogSeed('tv', 'chernobyl/season-01'), undefined)
const pilot = getCatalogSeed('tv', 'breaking-bad/season-1/episode-1')
assert.equal(catalogTitle(pilot), 'Breaking Bad S01E01 · Pilot')
assert.equal(catalogSearchTitle(pilot), 'Breaking Bad S01E01')
const query = buildSearchUrl(pilot, 'en').searchParams
assert.equal(query.get('season_number'), '1')
assert.equal(query.get('episode_number'), '1')
assert.equal(query.get('parent_imdb_id'), '903747')
const available = (id, fields = {}, language = 'en') => ({ id, attributes: {
  language, slug: 'example', files: [{ file_id: id }],
  feature_details: { feature_type: 'Episode', season_number: 1, episode_number: 1, parent_imdb_id: 903747, imdb_id: 959621, ...fields },
} })
const data = { data: [available(1), available(1), available(2, { episode_number: 2 }), available(3, { parent_imdb_id: 42 }),
  available(4, { season_number: 2 }), available(5, { imdb_id: 77 }), available(6, {}, 'fr'), { id: 7, attributes: {} }] }
assert.deepEqual(parseSubtitles(data, pilot, 'en').map(item => item.id), ['1'])
assert.deepEqual(parseSubtitles(data, pilot).map(item => item.id), ['1', '6'])
const popularity = popularCatalogTitles([{ 'tv/breaking-bad/season-1': 40, 'movie/tenet-2020': 6, 'movie/unknown': 500 }])
assert.deepEqual(popularity.slice(0, 2).map(item => item.slug), ['breaking-bad', 'tenet-2020'])
assert.equal(new Set(popularity).size, 12)
for (const lang of catalogLanguages) assert.ok(toOpenSubtitlesLanguageCodes(lang.code).length)

assert.deepEqual(toOpenSubtitlesLanguageCodes('pt'), ['pt-pt', 'pt-br'])
assert.deepEqual(toOpenSubtitlesLanguageCodes('zh'), ['zh-cn', 'zh-tw'])
assert.deepEqual(toOpenSubtitlesLanguageCodes('SK'), ['sk'])
assert.deepEqual(toOpenSubtitlesLanguageCodes('qu'), [], 'Languages missing from OpenSubtitles map to no codes')
assert.deepEqual(fromOpenSubtitlesLanguageCode('pt-br'), { code: 'pt', variant: 'BR' })
assert.deepEqual(fromOpenSubtitlesLanguageCode('en'), { code: 'en' })

const supported = new Set(['en', 'sk', 'tl', 'no', 'pt'])
assert.equal(detectPreferredLanguage(['sk-SK', 'en-US'], supported), 'sk')
assert.equal(detectPreferredLanguage(['fil-PH'], supported), 'tl')
assert.equal(detectPreferredLanguage(['nb-NO'], supported), 'no')
assert.equal(detectPreferredLanguage(['pt-BR'], supported), 'pt')
assert.equal(detectPreferredLanguage(['xx', 'yy-ZZ'], supported), null)

const sample = (overrides) => ({ id: '1', language: 'en', release: 'r', fps: null, trusted: false, hearingImpaired: false, aiTranslated: false, machineTranslated: false, downloadCount: 0, sourceUrl: 'https://www.opensubtitles.com/', uploadDate: null, ...overrides })
assert.equal(pickBestSubtitle([]), null)
assert.equal(pickBestSubtitle([sample({ id: 'a', downloadCount: 900, machineTranslated: true }), sample({ id: 'b', downloadCount: 10 }), sample({ id: 'c', trusted: true, downloadCount: 1 })]).id, 'c', 'Trusted files win')
assert.equal(pickBestSubtitle([sample({ id: 'a', downloadCount: 900, machineTranslated: true }), sample({ id: 'b', downloadCount: 10 })]).id, 'b', 'Human-made files beat machine translations')

// A 429 on a cold language page must produce a fresh request, not a cached error.
const originalFetch = globalThis.fetch
const savedKey = process.env.OPENSUBTITLES_API_KEY
const signals = []
try {
  process.env.OPENSUBTITLES_API_KEY = 'test'
  globalThis.fetch = async (_, options) => {
    signals.push(options.signal)
    if (signals.length === 1) return new Response(null, { status: 429, headers: { 'Retry-After': '1' } })
    return Response.json({ total_count: 0, data: [] })
  }
  const availability = await fetchCatalogLanguageAvailability(featuredTitles[0], ['de'])
  assert.equal(availability.fetched, true)
  assert.equal(signals.length, 2)
  assert.ok(signals[0] instanceof AbortSignal)
  assert.notEqual(signals[0], signals[1])
} finally {
  globalThis.fetch = originalFetch
  if (savedKey === undefined) delete process.env.OPENSUBTITLES_API_KEY
  else process.env.OPENSUBTITLES_API_KEY = savedKey
}
console.log('Subtitle catalog tests passed.')
