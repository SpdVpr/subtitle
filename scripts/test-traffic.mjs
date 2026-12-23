import assert from 'node:assert/strict'
import {
  activityOf, aggregateDay, catalogTitleOf, deviceOf, isBot, mergeDays, pageTemplate, parseEvents,
  pragueDay, pragueDayStart, refHostOf, shiftDay, sourceOf, visitorId,
} from '../src/lib/traffic/core.ts'

// Intake keeps only known events and cleans their fields.
const events = parseEvents([
  { t: 'page_view', p: '/subtitles/movie/inception-2010?x=1', r: 'https://www.google.co.in/search?q=x', s: 'Newsletter!' },
  { t: 'translation_done', p: '/translate', props: { to: 'cs', sec: 61.237, lines: 812, free: true, Bad: 1, nested: { a: 1 } } },
  { t: 'drop_table', p: '/' },
  { t: 'page_view', p: 'https://evil.example/' },
  'junk',
])
assert.equal(events.length, 3)
assert.deepEqual(events[0], { type: 'page_view', path: '/subtitles/movie/inception-2010', refHost: 'google.co.in', utm: 'newsletter', props: {}, age: 0 })
assert.deepEqual(events[1].props, { to: 'cs', sec: 61.24, lines: 812, free: true })
assert.equal(events[2].path, null)

// The time an event waited in the browser is kept, but junk and sleeping tabs are capped.
assert.deepEqual(parseEvents([12_345.6, -5, '9', undefined, 9e9].map((o) => ({ t: 'ping', p: '/', o }))).map((event) => event.age), [12_346, 0, 0, 0, 60_000])

// Own hosts are not referrers; bots and devices.
assert.equal(refHostOf('https://www.subtitlebot.com/translate'), null)
assert.equal(refHostOf('https://subtitle-abc.vercel.app/'), null)
assert.equal(refHostOf('https://opensubtitles.org/en'), 'opensubtitles.org')
assert.equal(refHostOf('not a url'), null)
assert.equal(isBot('Mozilla/5.0 (compatible; Googlebot/2.1)'), true)
assert.equal(isBot('Mozilla/5.0 (Windows NT 10.0) HeadlessChrome/120'), true)
assert.equal(isBot(''), true)
assert.equal(isBot('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/605.1'), false)
assert.equal(deviceOf('mobile'), 'mobile')
assert.equal(deviceOf('fridge'), null)

// Sources group search engines.
assert.equal(sourceOf('google.co.in', null), 'google')
assert.equal(sourceOf('com.google.android.googlequicksearchbox', null), 'google')
assert.equal(sourceOf('com.google.android.gm', null), 'android app')
assert.equal(sourceOf('chatgpt.com', null), 'chatgpt')
assert.equal(sourceOf('opensubtitles.org', null), 'opensubtitles.org')
assert.equal(sourceOf(null, null), '(direct)')
assert.equal(sourceOf('google.com', 'newsletter'), 'utm:newsletter')

// Pages, catalog titles and the live activity.
assert.equal(pageTemplate('/subtitles/movie/inception-2010'), '/subtitles/movie/…')
assert.equal(pageTemplate('/cs/subtitles/tv/dark-2017/'), '/cs/subtitles/tv/…')
assert.equal(pageTemplate('/subtitles/czech'), '/subtitles/czech')
assert.equal(pageTemplate('/tools/srt-to-vtt'), '/tools/srt-to-vtt')
assert.equal(pageTemplate('/'), '/')
assert.equal(catalogTitleOf('/cs/subtitles/movie/inception-2010'), 'movie/inception-2010')
assert.equal(catalogTitleOf('/subtitles/czech'), null)
assert.deepEqual(activityOf('/cs/subtitles/movie/inception-2010'), { activity: 'catalog_title', detail: 'movie/inception-2010' })
assert.deepEqual(activityOf('/translate', 'translating', 'CS'), { activity: 'translating', detail: 'cs' })
assert.deepEqual(activityOf('/translate', 'hacking', 'x'), { activity: 'translator', detail: null })
assert.equal(activityOf('/cs').activity, 'home')
assert.equal(activityOf('/cs/buy-credits').activity, 'pricing')
assert.deepEqual(activityOf('/tools/srt-to-vtt'), { activity: 'tool', detail: 'srt-to-vtt' })
assert.equal(activityOf('/something-else').activity, 'browsing')

// Visitor id: stable within a day, different the next day or from another IP.
const a = visitorId('1.2.3.4', 'UA', '2026-12-03', 'secret')
assert.equal(a.length, 16)
assert.equal(visitorId('1.2.3.4', 'UA', '2026-12-03', 'secret'), a)
assert.notEqual(visitorId('1.2.3.4', 'UA', '2026-12-04', 'secret'), a)
assert.notEqual(visitorId('1.2.3.5', 'UA', '2026-12-03', 'secret'), a)

// Prague days (winter +1 h, summer +2 h).
assert.equal(pragueDay(new Date('2026-12-03T23:30:00Z')), '2026-12-04')
assert.equal(pragueDayStart('2026-12-04').toISOString(), '2026-12-03T23:00:00.000Z')
assert.equal(pragueDayStart('2026-07-01').toISOString(), '2026-06-30T22:00:00.000Z')
assert.equal(shiftDay('2026-12-31', 1), '2027-01-01')
assert.equal(shiftDay('2026-03-01', -1), '2026-02-28')

// Day aggregation: three visitors.
const ts = Date.parse('2026-12-03T09:15:00Z') // 10:15 in Prague
const ev = (visitor, type, path, props = {}) => ({ visitor, type, path, ts, props })
const day = aggregateDay('2026-12-03', [
  ev('v1', 'page_view', '/subtitles/movie/inception-2010'),
  ev('v1', 'catalog_check', '/subtitles/movie/inception-2010', { title: 'inception-2010', lang: 'cs', status: 'missing' }),
  ev('v1', 'catalog_translate', '/subtitles/movie/inception-2010', { title: 'inception-2010', lang: 'cs', status: 'missing' }),
  ev('v1', 'page_view', '/translate'),
  ev('v1', 'file_upload', '/translate', { ext: 'srt', kb: 40 }),
  ev('v1', 'translation_start', '/translate', { from: 'en', to: 'cs' }),
  ev('v1', 'signup', '/translate', { method: 'google' }),
  ev('v2', 'page_view', '/'),
  ev('v3', 'page_view', '/cs/tools/srt-to-vtt'),
  ev('v3', 'tool_use', '/cs/tools/srt-to-vtt', { tool: 'convert' }),
  ev('v3', 'search', '/cs/subtitles-search', { lang: 'cs', results: 0 }),
], [
  { visitor: 'v1', uid: 'abc', device: 'desktop', country: 'CZ', blang: 'cs', landing: '/subtitles/movie/inception-2010', ref: 'google.com', utm: null, active: 240, visits: 1 },
  { visitor: 'v2', uid: null, device: 'mobile', country: 'IN', blang: 'en', landing: '/', ref: null, utm: null, active: 3, visits: 1 },
  { visitor: 'v3', uid: null, device: 'mobile', country: 'CZ', blang: 'cs', landing: '/cs/tools/srt-to-vtt', ref: 'seznam.cz', utm: null, active: 50000, visits: 2 },
])
assert.equal(day.visitors, 3)
assert.equal(day.pageViews, 4)
assert.equal(day.visits, 4)
assert.equal(day.logged, 1)
assert.equal(day.acted, 2)
assert.equal(day.bounced, 1)
assert.equal(day.engaged, 2)
assert.equal(day.activeSec, 240 + 3 + 3 * 3600)
assert.equal(day.uniq.translation_start, 1)
assert.equal(day.counts.page_view, 4)
assert.deepEqual(day.sources.google, { v: 1, act: 1, tr: 1, su: 1 })
assert.deepEqual(day.sources['(direct)'], { v: 1, act: 0, tr: 0, su: 0 })
assert.deepEqual(day.landings['/subtitles/movie/…'], { v: 1, act: 1, tr: 1, su: 1 })
assert.deepEqual(day.langs, { en: 2, cs: 1 })
assert.deepEqual(day.pages['/subtitles/movie/…'], { n: 1, v: 1 })
assert.equal(day.titles['movie/inception-2010'], 1)
assert.equal(day.catalogMissing['inception-2010 · cs'], 1)
assert.equal(day.targets.cs, 1)
assert.equal(day.searchEmpty, 1)
assert.equal(day.hours[10], 4)
assert.equal(day.activeBuckets['0–10 s'], 1)
assert.equal(day.activeBuckets['2–5 min'], 1)

// Range totals add days up, nested records included.
const merged = mergeDays([day, day])
assert.equal(merged.visitors, 6)
assert.deepEqual(merged.sources.google, { v: 2, act: 2, tr: 2, su: 2 })
assert.equal(merged.hours[10], 8)
assert.equal(merged.db, null)
const withDb = mergeDays([{ ...day, db: { signups: 2, jobsDone: 3, jobsFailed: 0, freeJobs: 1, translators: 2, purchases: 1, buyers: 1, revenue: 5.5 } }, day])
assert.equal(withDb.db.signups, 2)
assert.equal(withDb.db.revenue, 5.5)

console.log('Traffic analytics tests passed.')
