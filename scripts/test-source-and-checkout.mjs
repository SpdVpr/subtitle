// Local fixtures only. No provider downloads, checkout sessions or writes.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import {unavailableSourcePage, obsoleteImport} from '../src/lib/subtitle-availability.mjs'
import {anotherSource, sourcePage, matchingSources} from '../src/lib/opensubtitles-source.ts'
import {parseSubtitles, fetchCatalogLanguageAvailability} from '../src/lib/subtitle-catalog.ts'
import {CREDIT_PACKS} from '../src/lib/stripe-payment-links.ts'
import {packOptions} from '../src/lib/credit-purchase.ts'
import * as checkout from '../src/lib/traffic/checkout.ts'
import {parseEvents} from '../src/lib/traffic/core.ts'

const film = {type:'movie', imdbId:1160419, slug:'dune-2021'}
const attrs = {
  feature_details:{feature_type:'Movie',feature_id:1275717,imdb_id:1160419,title:'Dune',year:2021},
  legacy_subtitle_id:13779705, slug:'dune-2021-2160p-bluray', language:'en',
  files:[{file_id:12554537,ticket:'fixture'}],
}
const item = {id:'1',attributes:attrs}
assert.equal(sourcePage(attrs),null)
assert.equal(sourcePage({url:'https://www.opensubtitles.com/en/subtitles/13266960-example'}),null)
assert.equal(sourcePage({slug:'14264887-dune-part-three-2026-1080p-camrip-eng-v-2'}),
  'https://www.opensubtitles.com/en/subtitles/14264887-dune-part-three-2026-1080p-camrip-eng-v-2')
assert(obsoleteImport(13123161))
assert(!obsoleteImport(13128639))
assert(!unavailableSourcePage({legacy_subtitle_id:14263340}))
assert.deepEqual(matchingSources([item],new URLSearchParams('query=Dune&year=2021'),[]),[item])
const parsed = parseSubtitles({data:[item]},film)
assert.equal(parsed[0].sourceUrl,'')
assert.deepEqual(parsed[0].fileIds,[12554537])
assert.deepEqual(parseSubtitles({data:[{id:'2',attributes:{...attrs,files:[]}}]},film),[])
const originalFetch=globalThis.fetch
const originalKey=process.env.OPENSUBTITLES_API_KEY
try {
  process.env.OPENSUBTITLES_API_KEY='fixture'
  globalThis.fetch=async()=>Response.json({total_count:1,data:[item]})
  const unavailable=await fetchCatalogLanguageAvailability(film,['en'])
  assert.equal(unavailable.importOnly,true)
  assert.equal(unavailable.best,null)
  assert.equal(unavailable.total,0)
} finally {
  globalThis.fetch=originalFetch
  if(originalKey===undefined)delete process.env.OPENSUBTITLES_API_KEY
  else process.env.OPENSUBTITLES_API_KEY=originalKey
}
const current={language:'en',feature_details:{feature_id:92},slug:'first',legacy_subtitle_id:21}
const alternative={...current,slug:'second',legacy_subtitle_id:22}
const others=[current,{...alternative,language:'cs'},{...alternative,feature_details:{feature_id:93}},
  {...alternative,legacy_subtitle_id:13266960},{...alternative,legacy_subtitle_id:21}]
assert.equal(anotherSource(current,others.map(attributes=>({attributes}))),undefined)
assert.equal(anotherSource(current,[...others,alternative].map(attributes=>({attributes}))).id,22)

const pack=packOptions(CREDIT_PACKS,0,33).recommended
assert.deepEqual([pack.credits,pack.price,pack.files,pack.remaining],[500,5,15,467])
assert.equal(pack.price*33/pack.credits,0.33)
const info={flow:'0123456789abcdef',source:'translator',credits:500,separate:false}
const session={at:1,device:'mobile',checkout:info,paid:false}
const event=stage=>({at:2,device:'mobile',props:{...info,stage}})
const exits=['unload_back','exit_view','exit_price','exit_method'].map(event)
const report=checkout.checkoutReport([session,...exits])
assert.equal(report.total.surveyed,1)
assert.equal(report.devices[0].reasons.exit_price,1)
assert.equal(report.devices[0].reasons.exit_method,0)
assert.equal(checkout.checkoutReport([{...session,paid:true},...exits]).total.surveyed,0)
assert.equal(checkout.checkoutReport([event('session'),...exits]).total.surveyed,0)
for(const stage of ['exit_view',...checkout.exitReasons]){
  const [clean]=parseEvents([{t:'payment_step',props:{...info,stage,email:'x',session_id:'private'}}])
  assert.deepEqual(clean.props,{...info,stage})
}
assert.equal(parseEvents([{t:'payment_step',props:{...info,stage:'untrusted'}}])[0].props.stage,undefined)

const client=ts.transpileModule(readFileSync('src/lib/traffic/checkout-client.ts','utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
function simulate(path,search,nav,persisted,owner='owner') {
  const memory=new Map()
  const sessionStorage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}
  const win=new EventTarget()
  win.sessionStorage=sessionStorage
  const out={},steps=[]
  const tracker={track:(_,props)=>steps.push(props.stage),flush(){}}
  new Function('exports','require','sessionStorage','window','location','performance',client)(
    out,key=>key==='./checkout'?checkout:tracker,sessionStorage,win,{pathname:path,search},{getEntriesByType:()=>[{type:nav}]})
  out.saveReturn(info,owner,win)
  const cleanup=out.onCheckoutReturn('owner',()=>steps.push('prompt'))
  if(persisted)win.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}))
  cleanup?.()
  return steps
}
assert.deepEqual(simulate('/cs/translate','','back_forward',true),['unload_back','prompt'])
assert.deepEqual(simulate('/translate','','navigate',true),['unload_back','prompt'])
assert.deepEqual(simulate('/fr/translate','?cancelled=1','navigate',false),['cancel','prompt'])
assert.deepEqual(simulate('/success','?success=true','back_forward',true),[])
assert.deepEqual(simulate('/buy-credits','','navigate',false),[])
assert.deepEqual(simulate('/translate','','back_forward',true,'other'),[])
console.log('Verified public links, preserved imports, alternative selection, sample pricing and checkout feedback passed')
