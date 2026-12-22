import assert from 'node:assert/strict'
import { titleMatchesQuery, sourcePage, matchingSources, sourceSearchParams, sourceTitle, resumeSource } from '../src/lib/opensubtitles-source.ts'
import { issueFileTicket, readFileTicket, fetchSourceFile, createImportGate } from '../src/lib/opensubtitles-import-server.ts'

const page = 'https://www.opensubtitles.com/en/subtitles/example-2026'
assert.equal(sourcePage({ download_url: 'null', url: page }), page)
assert.equal(sourcePage({ url: null, slug: 'example-2026' }), page)
for (const url of [null, 'null', '/null', 'https://www.opensubtitles.com/en/subtitles/null',
  'https://opensubtitles.com.example.com/en/subtitles/title', 'javascript:void(0)', 'https://example.com/']) {
  assert.equal(sourcePage({ url, slug: 'undefined' }), null)
}

const at = 1800000000000
const ticket = issueFileTicket(51, 'test', at)
assert.equal(readFileTicket(ticket, 'test', at), 51)
assert.equal(readFileTicket(ticket.replace('51.', '52.'), 'test', at), null)
assert.equal(readFileTicket(ticket, 'test', at + 7200000), null)
assert.equal(readFileTicket(ticket, 'other', at), null)
assert.equal(readFileTicket(null, 'test'), null)
assert.equal(issueFileTicket(-1, 'test'), undefined)

const movie = { feature_type: 'Movie', title: 'The Example', year: 2026 }
const tv = { feature_type: 'Episode', parent_title: 'The Example', season_number: 1, episode_number: 4 }
const row = (details, extra) => ({ id: '1', attributes: {
  language: 'en', files: [{ ticket }], feature_details: details, ...extra,
} })
const params = new URLSearchParams('query=The+Example&type=movie&year=2026')
const match = row(movie)
const episode = row(tv)
const rows = [match, episode, row({ ...movie, year: 2025 }), row({ ...movie, title: 'The Example II' }),
  row(movie, { language: 'cs' }), row(movie, { foreign_parts_only: true }), row(movie, { files: [], url: null }),
  row({ ...tv, episode_number: undefined })]
assert.deepEqual(matchingSources(rows, params, ['cs']), [match])
params.set('type', 'episode')
assert.deepEqual(matchingSources(rows, params, ['cs']), [episode])
assert.equal(sourceTitle(episode), 'The Example S01E04')
const firstSeason = sourceSearchParams('query=The+Example+S01&type=episode')
assert.equal(firstSeason.get('season_number'), '1')
assert.equal(firstSeason.get('episode_number'), null)
assert.equal(firstSeason.get('query'), 'The Example')
for (const suffix of ['S01E04', '1x04']) {
  const requested = sourceSearchParams('query=The+Example+' + suffix + '&trusted_sources=only')
  assert.equal(requested.get('trusted_sources'), 'only')
  assert.deepEqual(matchingSources([...rows, row({ ...tv, episode_number: 5 })], requested, ['cs']), [episode])
}

const srt = '1\n00:00:00,000 --> 00:00:02,000\nHello!\n'
const mock = (content, link = 'https://www.opensubtitles.com/download/temporary') => async (url, init) => {
  assert.equal(init.redirect, 'error')
  assert.equal(init.cache, 'no-store')
  if (init.method === 'POST') {
    assert.equal(url, 'https://api.opensubtitles.com/api/v1/download')
    assert.deepEqual(JSON.parse(init.body), { file_id: 51, sub_format: 'srt' })
    return Response.json({ link, file_name: 'Example.srt' })
  }
  assert.equal(init.headers, undefined)
  return new Response(content)
}
assert.deepEqual(await fetchSourceFile(51, 'test', mock(srt)), { name: 'Example.srt', content: srt })
await assert.rejects(fetchSourceFile(51, 'test', mock('<html>Missing</html>')), /Expected SRT/)
await assert.rejects(fetchSourceFile(51, 'test', mock(srt, 'https://example.com/download/1')), /Invalid download URL/)
await assert.rejects(fetchSourceFile(51, 'test', mock('x'.repeat(2097153))), /File too large/)
for (const status of [406, 429]) {
  assert.deepEqual(await fetchSourceFile(51, 'test', async () => new Response(null, { status })), { error: status===406?'refused':'quota' })
}
const raw = JSON.stringify({ sourceFileId: 51, importedAt: at, name: 'a.srt', content: srt })
assert.equal(resumeSource(raw, 51, at + 100).content, srt)
assert.equal(resumeSource(raw, 52, at), null)
assert.equal(resumeSource(raw, 51, at + 7200001), null)
assert.equal(resumeSource('broken', 51, at), null)
let calls = 0
const gated = createImportGate(async (url, opts) => {
  if (opts.method === 'POST') calls++
  return mock(srt)(url, opts)
})
await Promise.all([gated(51, 'test'), gated(51, 'test')])
assert.equal(calls, 1)
await gated(51, 'test')
assert.equal(calls, 2, 'Completed files must not be stored on the server')
let quotaCalls = 0
const exhausted = createImportGate(async () => {
  quotaCalls++
  return Response.json({ remaining: 0, reset_time_utc: new Date(Date.now() + 600000).toISOString() }, { status: 406 })
})
assert.equal((await exhausted(51, 'test')).error, 'quota')
assert.equal((await exhausted(52, 'test')).error, 'quota')
assert.equal(quotaCalls, 1)

assert.equal(titleMatchesQuery('The Avengers', 'avangers', ['Avangers']), true)
assert.equal(titleMatchesQuery('The Avengers', 'avengers'), true)
assert.equal(titleMatchesQuery('The Avenger', 'avengers', ['unrelated']), false)
console.log('Subtitle import checks passed')

assert.equal(titleMatchesQuery('La casa de papel', 'La cása'), true)
assert.equal(titleMatchesQuery('El año', 'El ano'), false)
assert.equal(titleMatchesQuery('الحياة 2', 'الْحَيَاة ٢'), true)
const arabic=sourceSearchParams('query='+encodeURIComponent('الحياة.S٠١.E٠٢'))
assert.deepEqual([arabic.get('query'),arabic.get('season_number'),arabic.get('episode_number')],['الحياة','1','2'])
const remake=sourceSearchParams('query=The+Example+(2026)')
assert.deepEqual([remake.get('query'),remake.get('year')],['The Example','2026'])
assert.equal(sourceSearchParams('query=1917').get('query'),'1917')
assert.equal(sourceSearchParams('query=The+Example+(2026)&year=2020').get('year'),'2020')
