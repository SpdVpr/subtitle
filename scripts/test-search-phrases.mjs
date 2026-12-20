// Phrases typed like a web search ("wkrp in cincinnati show subtitles english").
// Pure parsing + the search route against a mocked provider. No network.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import crypto from 'node:crypto'
import ts from 'typescript'
import * as source from '../src/lib/opensubtitles-source.ts'
import * as tickets from '../src/lib/opensubtitles-import-server.ts'
// Newer route versions hide removed releases through this module.
const availability = await import('../src/lib/subtitle-availability.mjs').catch(() => ({removedRelease: () => false}))

const parse = query => {
  const p = source.sourceSearchParams(new URLSearchParams({query}).toString())
  return {query:p.get('query'), alternates:p.getAll('alternate'), year:p.get('year'), type:p.get('type'),
    season:p.get('season_number'), episode:p.get('episode_number')}
}
const reads = (query, title, alternates = [], extra = {}) => {
  const p = parse(query)
  assert.equal(p.query, title, query)
  assert.deepEqual(p.alternates, alternates, query + ' (alternates)')
  for (const [key, value] of Object.entries(extra)) assert.equal(p[key], value, query + ' (' + key + ')')
}

// 1. The reported search: words describing the request go, a possible title word stays as an alternate.
reads('wkrp in cincinnati show subtitles english', 'wkrp in cincinnati', ['wkrp in cincinnati show'])
reads('WKRP in Cincinnati - English subtitles', 'WKRP in Cincinnati')
reads('wkrp in cincinnati subtitles', 'wkrp in cincinnati')
reads('friends subtitles in english', 'friends')
reads('friends with english subtitles', 'friends')
reads('the office english and spanish subtitles', 'the office')
reads('inception subtitles download', 'inception')
reads('inception srt', 'inception')
reads('Dune Part Two closed captions', 'Dune Part Two')
reads('Movie.Name.2010.eng.srt', 'Movie Name', [], {year:'2010'})

// 2. Prefix form.
reads('english subtitles for the office', 'the office')
reads('download subtitles of Friends', 'Friends')
reads('subtitles for wkrp in cincinnati', 'wkrp in cincinnati')
reads('subtitles for English Patient', 'English Patient')
reads('subtitles for English Vinglish', 'English Vinglish')
reads('subtitles in english for Friends', 'Friends')
reads('download subtitles of Free Guy', 'Free Guy')

// 3. Real titles must survive as typed when nothing marks a request.
for (const title of ['The Truman Show', 'Best in Show', 'Scary Movie', 'The Lego Movie', 'Bee Movie', 'The English', 'Johnny English',
  'The English Patient', 'Born Free', 'Free Willy', 'Full Metal Jacket', 'Subtitles', 'English', 'Movie', 'The Movie', 'Series of Unfortunate Events',
  '1917', 'Blade Runner 2049', 'District 9', 'Airplane!', 'Kick-Ass', 'Spider-Man', 'Mr. Robot', 'Legenda', 'Friends with Benefits']) {
  assert.equal(parse(title).query, title, title)
}
// A title word next to "subtitles" is kept by the alternate, never lost.
reads('Best in Show subtitles', 'Best in', ['Best in Show'])
reads('The Truman Show subtitles', 'The Truman', ['The Truman Show'])
reads('Johnny English subtitles', 'Johnny', ['Johnny English'])
reads('The English subtitles', 'The English')
reads('English subtitles', 'English')
reads('Legenda subtitles', 'Legenda')
reads('Kick-Ass subtitles', 'Kick-Ass')
reads('Full Metal Jacket subtitles', 'Full Metal Jacket')
reads('Friends with Benefits subtitles', 'Friends with Benefits')
reads('Subtitles', 'Subtitles')

// 4. A media word without "subtitles" keeps the query; the short reading is only an alternate.
reads('friends tv show', 'friends tv show', ['friends'])
reads('inception movie', 'inception movie', ['inception'])
reads('Scary Movie', 'Scary Movie', ['Scary'])
reads('wkrp in cincinnati tv', 'wkrp in cincinnati tv', ['wkrp in cincinnati'])
reads('The Office (TV Series)', 'The Office (TV Series)', ['The Office'])
reads('Johnny English movie', 'Johnny English movie', ['Johnny', 'Johnny English'])

// 5. Year, episode and release tails still work with request words around them.
reads('Home Alone (1990) subtitles', 'Home Alone', [], {year:'1990'})
reads('Home Alone 1990 english subtitles', 'Home Alone', [], {year:'1990'})
reads('breaking bad s02e03 english subtitles', 'breaking bad', [], {type:'episode', season:'2', episode:'3'})
reads('english subtitles breaking bad s02e03', 'breaking bad', [], {type:'episode', season:'2', episode:'3'})
reads('breaking bad tv series season 2 english subtitles', 'breaking bad tv series', ['breaking bad'], {type:'episode', season:'2'})
reads('Friends S01E01 1080p english subtitles', 'Friends', [], {type:'episode', season:'1', episode:'1'})
reads('Home.Alone.1990.1080p.WEB-DL.mkv', 'Home Alone', [], {year:'1990'})
reads('Night.Season.2.Episode.12.1080p', 'Night', [], {type:'episode', season:'2', episode:'12'})

// 6. Idempotent: the route parses what the browser already parsed, and keeps its alternates.
for (const q of ['wkrp in cincinnati show subtitles english', 'inception movie', 'Johnny English movie', 'breaking bad s02e03 english subtitles']) {
  const once = source.sourceSearchParams(new URLSearchParams({query:q}).toString())
  const twice = source.sourceSearchParams(once.toString())
  const entries = p => [...p].map(e => e.join('=')).sort()
  assert.deepEqual(entries(twice), entries(once), q)
}
// Alternates are bounded and never repeat the query.
const crowded = source.sourceSearchParams('query=Dune&alternate=dune&alternate=Dune+One&alternate=Dune+Two&alternate=Dune+Three')
assert.deepEqual(crowded.getAll('alternate'), ['Dune One', 'Dune Two'])
assert.deepEqual(source.sourceSearchParams('query=Dune&alternate='+'x'.repeat(241)).getAll('alternate'), [])

// 7. The search route picks the longest reading the provider confirms.
const titles = {
  movie: {'best in show':[['Best in Show',2000,1]], 'the truman show':[['The Truman Show',1998,2]], 'inception':[['Inception',2010,3]],
    'scary movie':[['Scary Movie',2000,4]], 'scary':[['Scary',2014,5]], 'johnny english':[['Johnny English',2003,6]]},
  tvshow: {'wkrp in cincinnati':[['WKRP in Cincinnati',1978,77097]]},
}
let calls = [], offline = false, titleLookups = 0, inFlight = 0, peak = 0
const feature = ([title, year, imdb_id]) => ({attributes:{title, year, imdb_id}})
const titleOf = id => Object.values(titles).flatMap(t => Object.values(t)).flat().find(([, , imdb]) => String(imdb) === String(id))
const fetchMock = req => {
  const u = new URL(req), p = u.searchParams
  if (u.pathname.endsWith('/features')) {
    titleLookups++
    if (offline) return Promise.reject(new Error('timeout'))
    // Measure how many provider requests run at once (the provider limits requests per IP per second).
    inFlight++; peak = Math.max(peak, inFlight)
    return new Promise(resolve => setTimeout(resolve, 5)).then(() => {
      inFlight--
      return Response.json({data:(titles[p.get('type')][p.get('query').toLowerCase()] || []).map(feature)})
    })
  }
  calls.push(p)
  const id = p.get('imdb_id') || p.get('parent_imdb_id')
  const known = id ? titleOf(id) : undefined
  const episode = !!p.get('parent_imdb_id')
  // The provider's free-text search returns unrelated films for a phrase that is not a title.
  const item = known ? {title:known[0], year:known[1], feature_type:episode ? 'Episode' : 'Movie', ...(episode ?
    {parent_title:known[0], parent_imdb_id:known[2], season_number:1, episode_number:1} : {imdb_id:known[2]})}
    : {title:'The Cincinnati Kid', year:1965, feature_type:'Movie', imdb_id:59037}
  return Response.json({total_pages:1, total_count:1, data:[{id:'s-'+(id || 'text'), attributes:{feature_details:item, files:[{file_id:1}]}}]})
}
const mods = {'@/lib/subtitle-availability.mjs':availability, 'next/server':{NextResponse:Response}, 'node:crypto':crypto,
  './opensubtitles-source':source, '@/lib/opensubtitles-source':source, '@/lib/opensubtitles-import-server':tickets,
  './subtitle-catalog':{catalogSeeds:[]}}
const load = path => {
  const code = ts.transpileModule(readFileSync('src/'+path+'.ts','utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022}}).outputText
  const out = {}
  new Function('exports','require','process','fetch','console', code)(out, k => {
    if (!Object.hasOwn(mods, k)) throw Error('Unexpected import '+k)
    return mods[k]
  }, {env:{OPENSUBTITLES_API_KEY:'fake'}}, req => fetchMock(req), {log(){}, warn(){}, error(){}})
  return out
}
mods['@/lib/opensubtitles-title-search'] = load('lib/opensubtitles-title-search')
const route = load('app/api/opensubtitles/search/route')
// Same path as the browser: parse the typed text, then send the parameters.
const search = async typed => {
  calls = []; titleLookups = 0; peak = 0
  const params = source.sourceSearchParams(new URLSearchParams({query:typed, languages:'en'}).toString())
  return (await route.GET(new Request('https://local.test/?' + params))).json()
}
const shown = body => [...new Set(body.data.map(r => r.attributes.feature_details.parent_title || r.attributes.feature_details.title))]

let body = await search('wkrp in cincinnati show subtitles english')
assert.equal(body.query, 'wkrp in cincinnati')
assert.deepEqual(shown(body), ['WKRP in Cincinnati'])
assert.equal(calls[0].get('parent_imdb_id'), '77097')
assert.ok(calls.every(p => !p.has('alternate')), 'alternates never reach the provider')

body = await search('Best in Show subtitles')
assert.equal(body.query, 'Best in Show')
assert.deepEqual(shown(body), ['Best in Show'])
body = await search('The Truman Show')
assert.equal(body.query, 'The Truman Show')
assert.deepEqual(shown(body), ['The Truman Show'])
body = await search('inception movie')
assert.equal(body.query, 'inception')
assert.deepEqual(shown(body), ['Inception'])
// Both "Scary Movie" and "Scary" exist: the longer reading wins.
body = await search('Scary Movie')
assert.equal(body.query, 'Scary Movie')
assert.deepEqual(shown(body), ['Scary Movie'])
body = await search('Johnny English movie')
assert.equal(body.query, 'Johnny English')
assert.deepEqual(shown(body), ['Johnny English'])
// Rate limits: a typed title costs no extra lookups, alternates are tried one at a time.
for (const typed of ['Scary Movie', 'The Truman Show', 'Best in Show', 'wkrp in cincinnati']) {
  await search(typed)
  assert.equal(titleLookups, 2, typed + ' makes the same title lookups as before')
}
for (const typed of ['wkrp in cincinnati show subtitles english', 'inception movie', 'Johnny English movie', 'friends tv show']) {
  await search(typed)
  assert.ok(peak <= 2, typed + ' runs at most two title lookups at once')
  assert.ok(titleLookups <= 6, typed + ' makes at most three readings')
}
await search('wkrp in cincinnati show subtitles english')
assert.equal(titleLookups, 4, 'stops at the first confirmed reading')
// Browser matching uses the reading the server confirmed.
assert.ok(source.titleMatchesQuery('WKRP in Cincinnati', (await search('wkrp in cincinnati show subtitles english')).query))

// Keep a confirmed reading for subsequent pages and for subtitle translation offers.
const pagination = source.sourceSearchParams('query=inception+movie&languages=en')
const firstPage = await (await route.GET(new Request('https://local.test/?' + pagination))).json()
assert.equal(source.retainResolvedTitle(pagination, firstPage.query), 'inception')
assert.equal(pagination.has('alternate'), false)
for (const [key, value] of Object.entries(firstPage.scope)) pagination.set(key, value)
pagination.set('page', '2')
const secondPage = await (await route.GET(new Request('https://local.test/?' + pagination))).json()
assert.equal(secondPage.query, 'inception')
assert.ok(source.titleMatchesQuery('Inception', secondPage.query))

const fallback = source.sourceSearchParams('query=Best+in+Show+subtitles&languages=all')
const offer = await (await route.GET(new Request('https://local.test/?' + fallback))).json()
source.retainResolvedTitle(fallback, offer.query)
assert.deepEqual(source.matchingSources(offer.data, fallback, []), offer.data)

// 8. Without confirmation the query goes out as sent: a typed title never gets worse.
offline = true
body = await search('The Truman Show')
assert.equal(body.query, 'The Truman Show')
assert.equal(calls[0].get('query'), 'The Truman Show')
body = await search('wkrp in cincinnati show subtitles english')
assert.equal(body.query, 'wkrp in cincinnati')
assert.equal(calls[0].get('query'), 'wkrp in cincinnati')
offline = false

console.log('Search phrases: request words, prefixes, kept titles, alternates, year/episode tails and route reading choice passed')
