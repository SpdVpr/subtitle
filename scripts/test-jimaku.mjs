import assert from 'node:assert/strict'
import { jimakuFile, canImportAnime, rankAnime, readAnimeFile } from '../src/lib/jimaku.ts'

const episode = {
  name: '灯台 01.srt',
  url: 'https://jimaku.cc/entry/729/download/' + encodeURIComponent('灯台 01.srt'),
  size: 105,
}
assert(jimakuFile(episode, 729))
assert(!jimakuFile(episode, 123))
assert(!jimakuFile({ ...episode, url: episode.url.replace('jimaku.cc', 'example.com') }, 729))
assert(!jimakuFile({ ...episode, name: '../01.srt' }, 729))
assert(canImportAnime(episode))
for (const ext of ['ASS', 'ssa', 'vtt']) assert(canImportAnime({ ...episode, name: '01.' + ext }))
for (const ext of ['zip', 'sup', '7z', 'mkv']) assert(!canImportAnime({ ...episode, name: '01.' + ext }))
assert(!canImportAnime({ ...episode, size: 2097153 }))
const rows = [
  { id: 8, name: 'Other', flags: { anime: true } },
  { id: 10, name: '灯台', english_name: 'Lighthouse 2', flags: { anime: true } },
  { id: 13, name: 'Lighthouse', flags: { anime: false } },
  { id: 5, name: 'Light × House', flags: { anime: true } },
  { id: 1, name: 'Toudai', english_name: 'Lighthouse', flags: { anime: true } },
]
assert.deepEqual(rankAnime(rows, 'lighthouse').map(x => x.id), [1,10,8,5])
assert.equal(rankAnime(rows, '灯台')[0].id, 10)
assert.equal(rankAnime(rows, 'Light x House')[0].id, 5)

const original = globalThis.fetch
const signal = new AbortController().signal
try {
  globalThis.fetch = async (url, options) => {
    assert.equal(url, episode.url)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.equal(options.headers, undefined)
    return new Response('テスト')
  }
  assert.equal(await readAnimeFile(episode, 729, signal), 'テスト')
  globalThis.fetch = async () => new Response('<html>error</html>')
  await assert.rejects(readAnimeFile(episode, 729, signal), /Invalid text/)
  globalThis.fetch = async () => new Response('x'.repeat(2097153))
  await assert.rejects(readAnimeFile(episode, 729, signal), /too large/)
} finally {
  globalThis.fetch = original
}
console.log('Jimaku search ranking, file validation, format support and import checks passed')
