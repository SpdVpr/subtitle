import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as core from '../src/lib/traffic/core.ts'
import * as site from '../src/i18n/site.ts'
import * as retention from '../src/lib/retention.ts'
import { episodeChoices, episodeInfo } from '../src/lib/episode-continuation.ts'
import { matchingSources } from '../src/lib/opensubtitles-source.ts'
import { packOptions } from '../src/lib/credit-purchase.ts'
import { CREDIT_PACKS } from '../src/lib/stripe-payment-links.ts'
import { getTranslationCredits } from '../src/lib/credit-policy.ts'

const episode = episodeInfo('Public Show (2008) S01E01')
assert.equal(episode.year, '2008')
assert.equal(episode.series, 'Public Show')
assert.equal(episode.local, false)
assert.equal(episodeInfo('Some.Show.S03E12.en.srt', true).local, true)
assert.equal(episodeInfo('Some.Show.S03E12.en.srt'), null)
assert.equal(episodeInfo('Film.2026.srt', true), null)
const result = (n, changes = {}, attributes = {}) => ({ attributes: {
  feature_details: { feature_type: 'Episode', season_number: 1, episode_number: n, parent_title: 'Public Show', ...changes },
  language: 'en', release: 'Release ' + n, files: [{ ticket: 'ticket' + n }], ...attributes,
} })
const matches = matchingSources([result(3), result(1), result(2), result(2), result(5, { season_number: 2 }),
  result(7, { parent_title: 'Other' }), result(9, {}, { files: [{ ticket: 'x' },{ ticket: 'y' }] }),
  result(6, {}, { language: 'de' }), result(8, {}, { foreign_parts_only: true })],
  new URLSearchParams({ query: 'Public Show', type: 'episode', season_number: '1' }), [])
assert.deepEqual(episodeChoices(matches, episode, ['en']).map(r => r.code), ['S01E02', 'S01E03'])
assert.equal(packOptions(CREDIT_PACKS, 0, getTranslationCredits(500, 'standard')).recommended.files, 40)
assert.equal(packOptions(CREDIT_PACKS, 0, getTranslationCredits(500, 'premium')).recommended.files, 13)

const { dayMs: D, surveyGroup, visitPatch, retentionReport, breakMs } = retention
const until = 100 * D
const base = { uid: 'one', first: 60 * D, device: 'mobile', locale: 'cs', country: 'CZ', segment: 'series' }
assert.equal(visitPatch(base, base.first + 3000), null)
assert.deepEqual(visitPatch(base, base.first + breakMs - 1), { last: base.first + breakMs - 1 })
assert.equal(visitPatch(base, base.first + breakMs).returned, base.first + breakMs)
assert.equal(visitPatch({ ...base, returned: 63 * D }, 70 * D), null)
const report = retentionReport([
  { ...base, second: 60.5 * D, returned: 64 * D, offered: 60 * D + 100, answer: 'price' },
  { ...base, uid: 'two', device: 'desktop', first: 95 * D, second: 95.1 * D, returned: 95.2 * D },
  { ...base, uid: 'fresh', first: until - 1000 },
  { ...base, uid: 'old', first: 30 * D },
], [
  { uid: 'one', at: 59 * D }, { uid: 'one', at: 62 * D }, { uid: 'one', at: 66 * D },
  { uid: 'two', at: 95 * D + 1 },
], [{ locale: 'cs', device: 'mobile', stars: 4, at: 80 * D }], until, [
  { uid: 'one', status:'completed', kind:'credits', at:61.5*D },
  { uid: 'one', status:'completed', kind:'credits', at:61.6*D },
  { uid: 'two', status:'failed', kind:'credits', at:95.6*D },
  { uid: 'two', status:'completed', kind:'free', at:95.6*D }
])
assert.equal(report.enrolled, 3)
assert.deepEqual(report.periods[0].total, { accounts: 2, measured: 2, seconds: 2, completed: 0, returns: 1, converted: 1, paidAfterSecond: 0 })
assert.deepEqual(report.periods[2].total, { accounts: 1, measured: 1, seconds: 1, completed: 1, returns: 1, converted: 1, paidAfterSecond: 1 })
assert.equal(report.periods[3].total.accounts, 1)
assert.equal(report.periods[2].groups['content/series'].converted, 1)
assert.equal(report.periods[0].groups['device/desktop'].returns, 1)
assert.equal(report.periods[2].groups['country/CZ'].accounts, 1)
assert.equal(report.breakdown['locale/cs'].answers[4], 1)
assert.deepEqual(report.feedback.stars, [0,0,0,1,0])
assert.ok(!JSON.stringify(report).includes('"uid"'))

// Exercise the real route with a closed set of fake dependencies. No Firebase writes.
const docs = new Map()
const uid = ['user-a', 'user-b'].find(surveyGroup)
let user = { uid }
const db = {
  collection: name => ({ doc: id => name === 'translation_ratings'
    ? { set: value => docs.set(name + '/' + id, value) } : name + '/' + id }),
  getAll: async id => [{ get: key => docs.get(id)?.[key] }],
  runTransaction: fn => fn({
    get: async id => ({ data: () => docs.get(id), get: key => docs.get(id)?.[key] }),
    create: (id, value) => docs.set(id, value),
    update: (id, value) => docs.set(id, { ...docs.get(id), ...value }),
  }),
}
const imports = {
  'next/server': { NextResponse: Response }, '@/lib/user-auth-server': { verifyUser: async () => user },
  '@/lib/firebase-admin': { getAdminDb: () => db }, '@/lib/retention': retention,
  '@/lib/traffic/core': core, '@/i18n/site': site, '@/lib/rate-limiter': { default: { isRateLimited: () => false } },
}
const source = readFileSync(new URL('../src/app/api/retention/route.ts', import.meta.url), 'utf8')
const module = {}
new Function('exports', 'require', ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText)(module, name => { assert.ok(Object.hasOwn(imports, name)); return imports[name] })
const send = async (action, extra = {}) => (await module.POST({
  headers: new Headers({ 'x-vercel-ip-country': 'CZ' }),
  json: async () => ({ uid: 'wrong', locale: 'cs', device: 'mobile', action, ...extra }),
})).status
const key = 'translation_retention/' + uid
assert.equal(await send('first', {segment:'series'}), 409)
docs.set('users/' + uid, { freeTranslationCompletedAt: { toMillis: () => Date.now() - 15000 } })
assert.equal(await send('first', { segment: 'series', filename: 'private' }), 200)
assert.equal(await send('first', { segment: 'movie' }), 200)
assert.equal(docs.get(key).segment, 'series')
assert.ok(!('filename' in docs.get(key)))
assert.equal(await send('second'), 200)
const second = docs.get(key).second
assert.equal(await send('second'), 200)
assert.equal(docs.get(key).second, second)
assert.equal(await send('answer', {answer:'bad'}), 400)
assert.equal(await send('offered'), 200)
assert.equal(await send('answer', {answer:'price'}), 200)
assert.equal(docs.get(key).answer, 'price')
docs.set('translation_jobs/job', { userId: 'other', status:'completed' })
assert.equal(await send('rating', {job:'job',stars:5}), 404)
docs.set('translation_jobs/job', { userId: uid, status:'completed' })
assert.equal(await send('rating', {job:'job',stars:6}), 400)
assert.equal(await send('rating', {job:'job',stars:2}), 200)
assert.equal(await send('rating', {job:'job',stars:5}), 200)
assert.equal(docs.get('translation_ratings/job').stars, 5)
user = null
assert.equal(await send('visit'), 401)
console.log('Episode selection, repeat visits, offer sizes, survey sampling and authenticated feedback passed')

const { cohortRows } = await import('../src/lib/retention.ts')
assert.equal(report.periods[1].days,2)
assert.equal(report.periods[1].total.completed,1)
assert.equal(report.periods[1].total.accounts,2)
assert.equal(cohortRows(new Map([['offline',10]]),[])[0].device,'unknown')

const mixed = cohortRows(new Map([['offline',base.first], [base.uid,base.first]]), [{...base,returned:base.first+breakMs}])
const totals = retentionReport(mixed,[{uid:'offline',at:base.first+100}],[],until,[
  {uid:'offline',at:base.first+500,status:'completed',kind:'credits'}
]).periods[0].total
assert.deepEqual([totals.accounts,totals.measured,totals.returns,totals.completed,totals.converted],[2,1,1,1,1])
