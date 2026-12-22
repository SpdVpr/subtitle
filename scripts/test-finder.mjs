import * as availability from '../src/lib/subtitle-availability.mjs'
// Pure matching + isolated handlers. No live billing, downloads or database writes.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import crypto from 'node:crypto'
import * as source from '../src/lib/opensubtitles-source.ts'
import * as finder from '../src/lib/traffic/finder.ts'
import * as tickets from '../src/lib/opensubtitles-import-server.ts'
import * as purchase from '../src/lib/credit-purchase.ts'
import * as packs from '../src/lib/stripe-payment-links.ts'
const mods={'@/lib/subtitle-availability.mjs':availability, 'next/server':{NextResponse:Response}, 'node:crypto':crypto, './opensubtitles-source':source,
  '@/lib/opensubtitles-source':source,'@/lib/opensubtitles-import-server':tickets, './finder':finder,
  './subtitle-catalog':{catalogSeeds:[]}, '@/lib/credit-purchase':purchase, '@/lib/stripe-payment-links':packs}
const load=path=>{
  const code=ts.transpileModule(readFileSync('src/'+path+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  const out={}
  new Function('exports','require','process','fetch','console',code)(out,k=>{
    if(!Object.hasOwn(mods,k)) throw Error('Unexpected import '+k)
    return mods[k]
  },{env:{OPENSUBTITLES_API_KEY:'fake',ANALYTICS_SALT:'fake'}},req=>fetchMock(req),{log(){},warn(){},error(){}})
  return out
}
for(const q of ['Dune 2','Dune Part Two','Dune II','Dune part 2','Dune: Part II']){
  assert(source.exactTitle('Dune: Part Two',q))
  assert(!source.titleMatchesQuery('Dune',q))
  assert(!source.titleMatchesQuery('Dune 2000',q))
}
for(const q of ['1917','2001: A Space Odyssey','Blade Runner 2049','Wonder Woman 1984','District 9']){
  assert.equal(source.sourceSearchParams(new URLSearchParams({query:q}).toString()).get('query'),q)
}
for(const q of ['Home Alone 1990','Home Alone (1990)','Home.Alone.1990.1080p.WEB-DL.mkv']){
  let p=source.sourceSearchParams(new URLSearchParams({query:q}).toString())
  assert.deepEqual([p.get('query'),p.get('year')],['Home Alone','1990'])
}
const formatted=source.sourceSearchParams('query=Night.Season.2.Episode.12.1080p')
assert.deepEqual(['query','season_number','episode_number'].map(k=>formatted.get(k)),['Night','2','12'])
assert.equal(source.closestTitle('alice in boderland',['Alice in Wonderland','Alice in Borderland']),'Alice in Borderland')
assert.equal(source.closestTitle('Dune 2',['Dune 3']),undefined)
assert.equal(source.closestTitle('Titanic',['Avatar']),undefined)
let calls=[]
const feature=(title,year,imdb_id)=>({attributes:{title,year,imdb_id}})
const fetchMock=req=>{
  const u=new URL(req),p=u.searchParams
  if(u.pathname.endsWith('/features')){
    if(p.get('type')==='tvshow') return Response.json({data:[feature('home alone',2017,4)]})
    if(p.get('query')==='harry potter') return Response.json({data:[feature('harry potter and the second',2002,6),feature('harry potter and the first',2001,5)]})
    return Response.json({data:[feature('home alone?',2022,1),feature('home alone',1990,2)]})
  }
  assert.ok(u.pathname.endsWith('/subtitles'))
  calls.push(p)
  assert.equal(p.get('trusted_sources'),'only')
  assert.equal(p.get('languages'),'cs')
  const ok=p.get('imdb_id')==='2'||p.get('type')==='movie'&&!p.get('imdb_id')
  return Response.json({total_pages:1,total_count:ok?1:0,data:ok?[{id:'sample',attributes:{feature_details:{title:'Home Alone',year:1990,feature_type:'Movie',imdb_id:2},files:[{file_id:11}]}}]:[]})
}
mods['@/lib/opensubtitles-title-search']=load('lib/opensubtitles-title-search')
const route=load('app/api/opensubtitles/search/route')
const search=async(query)=>{
  calls=[]
  return (await route.GET(new Request('https://local.test/?trusted_sources=only&languages=cs&'+query))).json()
}
const home=await search('query=home+alone')
assert.equal(calls[0].get('imdb_id'),'2')
assert.equal(home.data.length,1)
assert.ok(home.data[0].attributes.files[0].ticket)
assert.equal((await search('query=home+alone&type=episode')).data.length,0)
assert.ok(calls.every(p=>p.get('type')==='episode'))
assert.equal((await search('query=home+alone&year=2022')).data.length,0)
assert.ok(calls.every(p=>p.get('year')==='2022'))
const choice=await search('query=harry+potter')
assert.deepEqual(choice.choices.map(c=>c.year),[2001,2002])
await search('query=random')
assert.deepEqual(calls.map(p=>p.get('type')),[null,'movie','episode'])
await search('query=home+alone&imdb_id=2&type=movie&page=2')
assert.equal(calls.length,1)
assert.equal(calls[0].get('page'),'2')
assert.equal(calls[0].has('query'),false)

for(const q of ['user@example.com','+420 123 456 789','https://foo.org','C:\\Users\\Me\\Movie.srt','Subtitles.720p.mkv','Password foo','key=12345','<script>','555-555-555']) assert.equal(finder.safePhrase(q),'')
for(const q of ['dune 2','الحياة','1917','pokémon','進撃の巨人']) assert.equal(finder.safePhrase(q),q)
const docs=new Map()
const snap=ref=>({ref,data:()=>docs.get(ref),get:k=>docs.get(ref)?.[k]})
const db={collection:name=>({doc:id=>name+'/'+id}),runTransaction:fn=>fn({
  get:async ref=>snap(ref),getAll:async(...refs)=>refs.map(snap),
  set:(ref,value,options)=>docs.set(ref,options?.merge?{...docs.get(ref),...value}:value)
})}
mods['@/lib/firebase-admin']={getAdminDb:()=>db}
const store=load('lib/traffic/finder-store')
const ids=[crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()]
const input={stage:'search',origin:'typed',medium:'movie',query:'dune 2',title:'Dune Part Two',language:'en',matched:1,displayed:1,email:'private',uid:'private'}
const metric=(id,stage,extra)=>store.saveSearchMetric({...input,id,stage,...extra},1000)
await metric(ids[0],'imported')
await metric(ids[0],'search')
await metric(ids[0],'search')
await metric(ids[1],'search')
assert.ok(!JSON.stringify([...docs]).includes('dune 2'))
await metric(ids[2],'search')
await metric(ids[0],'signup')
await metric(ids[0],'done')
await metric(ids[0],'done')
await metric(ids[0],'download')
assert.ok(!JSON.stringify([...docs]).includes('private'))
const labels=new Map([...docs].filter(([k])=>k.includes('/term-')).map(([k,v])=>[k.split('/term-')[1],v.label]))
const rows=ids.map(id=>({...docs.get('traffic_events/find-'+id),id,at:1000}))
const sale={id:'receipt',finder:ids[0],at:2000,cents:500}
const report=finder.finderReport(rows,labels,[sale,sale,{...sale,id:'late',at:90001000},{...sale,id:'early',at:900}])
assert.deepEqual([report.total.searches,report.total.imported,report.total.done,report.total.downloaded,report.total.signups,report.total.orders,report.total.cents],[3,1,1,1,1,1,500])
assert.equal(report.terms[0].label,'dune 2')
assert.equal(report.variants[0].label,'dune 2 → dune part two')
assert.equal(finder.finderReport(rows.slice(0,2),labels,[]).terms.length,0)
assert.ok(!JSON.stringify(report).includes(ids[0]))
assert.ok(!JSON.stringify(report).includes('receipt'))
assert.equal(finder.parseFinder({...input,id:ids[1],stage:'purchase'}),undefined)
console.log('Finder matching, remakes, filters, pagination, isolated metrics, privacy threshold and verified sale attribution passed')
