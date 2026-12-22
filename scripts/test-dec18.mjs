import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import crypto from 'node:crypto'
import * as purchase from '../src/lib/credit-purchase.ts'
import * as pricing from '../src/lib/stripe-payment-links.ts'
import {parseEvents} from '../src/lib/traffic/core.ts'
import {checkoutReport,checkoutMarker,paymentInfo,stripeDestination} from '../src/lib/traffic/checkout.ts'
function compile(path,deps){
 const js=ts.transpileModule(readFileSync('src/'+path+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 const out={}
 new Function('exports','require',js)(out,k=>{assert(Object.hasOwn(deps,k),'Unknown dependency '+k);return deps[k]})
 return out
}
const {createSession}=compile('lib/traffic/checkout-client',{'./checkout':{checkoutMarker},'./client':{}})
const base={flow:'0f002211aa00bbcc',source:'translator',credits:500,separate:false}
const raw=JSON.stringify({...base,uid:'own',at:10})
assert.equal(checkoutMarker(raw,'other',20),null)
assert.equal(checkoutMarker(raw,'own',86400015),null)
assert.deepEqual(checkoutMarker(raw,'own',300),base)
assert(stripeDestination('https://checkout.stripe.com/c/pay/abc'))
for(const s of ['https://checkout.stripe.com.example.org','data:text/html,hi','https://checkout.stripe.com@evil.example','http://checkout.stripe.com/'])assert(!stripeDestination(s))
const calls=[]
const response=await createSession(async (url,options)=>{
 calls.push(options.body)
 if(calls.length===1)throw new TypeError('network')
 return Response.json({ok:true})
},'same-id',()=>{})
assert.deepEqual(calls,['same-id','same-id'])
assert.equal(response.ok,true)
let failures=0
await assert.rejects(createSession(async()=>{failures++;return new Response(null,{status:401})},'blocked',()=>{}))
assert.equal(failures,1)
const step=stage=>({at:1,device:'mobile',props:{...base,stage}})
const report=checkoutReport([step('intent'),step('intent'),step('confirmed'),step('departed'),step('cancel'),{at:2,device:'mobile',checkout:base,paid:false}])
assert.equal(report.total.paid,0)
assert.equal(report.total.intent,1)
assert.equal(report.devices[0].cancel,1)
assert.equal(checkoutReport([{at:2,device:'mobile',checkout:base,paid:true}]).total.paid,1)
assert.equal(paymentInfo({...base,source:'evil'}),null)
const clean=parseEvents([{t:'payment_step',props:{...base,stage:'redirect',email:'private',url:'forbidden',session_id:'secret'}}])[0].props
assert.deepEqual(clean,{...base,stage:'redirect'})
assert.deepEqual(pricing.CREDIT_PACKS.map(x=>[x.credits,x.price]),[[500,5],[1200,10],[2500,20]])
console.log('Checkout: retry identity, destination validation, return ownership, origin segmentation and verified receipts passed')

import {publicRelease} from '../src/lib/subtitle-availability.mjs'
import {releasePath,parseLinkReport} from '../src/lib/result-feedback.ts'
import {premieres,recentPremieres,identifyPremiere,premierePath} from '../src/lib/premieres.ts'
import {parseFinder} from '../src/lib/traffic/finder.ts'
import {generationReport} from '../src/lib/traffic/generation.ts'
import * as mediaConfig from '../src/lib/generation.ts'
assert.equal(publicRelease('https://www.opensubtitles.com/en/subtitles/name-only',12345678),'12345678')
assert.equal(publicRelease('https://www.opensubtitles.com/en/subtitles/2026-title',9876543),'9876543')
assert.equal(publicRelease('https://www.opensubtitles.com/en/subtitles/2026-title'),'2026')
const publicPath='/en/subtitles/14227715-official-public-detail'
assert.equal(releasePath('https://www.opensubtitles.com'+publicPath),publicPath)
for(const page of ['https://malicious.test'+publicPath,'//bad.invalid/redirect','/en/subtitles/12345','/en/subtitles/..%2fother','/en/subtitles/a?secret=1234','/en/subtitles/abc%40test','https://www.opensubtitles.com/download/foo']){
 assert.equal(releasePath(page),undefined)
}
assert.equal(parseLinkReport({ref:'123',language:'en',place:'results',answer:'ok',page:publicPath}).page,publicPath)
assert.equal(recentPremieres(new Map([[premieres[3].imdbId,15]]),2026)[0],premieres[3])
assert.equal(recentPremieres(new Map(),2030).length,0)
for (const movie of premieres){
 const rules=new URL(premierePath(movie),'https://example.test').searchParams
 assert.equal(identifyPremiere(rules).imdbId,String(movie.imdbId))
 rules.set('year','1984')
 assert(!identifyPremiere(rules))
}
assert.equal(parseFinder({stage:'search',origin:'premiere',id:crypto.randomUUID(),language:'cs',displayed:1,matched:1}).flags.origin,'premiere')
const events=['continue_selected','continue_cancel','continue_media','continue_invalid','continue_archive','continue_visible','purchase_visible']
for(const type of events){
 const item=parseEvents([{t:type,props:{reason:'invalid',name:'secret.mp4',email:'private'}}])[0]
 assert.equal(item.type,type)
 assert.equal(item.props.name,undefined)
}
console.log('Public IDs, trusted release paths, new file telemetry and exact premiere matching passed')
const steps=['select','ready','start','step','done','download'].map((type,order)=>{
 const [e]=parseEvents([{t:'generation_'+type,props:{order,flow:base.flow,step:type==='step'?'first_part':undefined,sec:type==='step'?8:12,speech:true,complete:true,format:'mov'}}])
 return {...e,device:'mobile',visitor:'v',ts:order*1000}
})
const stats=generationReport(steps)
assert.equal(stats.videoSteps.mobile_firstTime,8)
assert.equal(stats.videoSteps.mobile_firstN,1)
assert.equal(stats.videoSteps.mobile_downloaded,1)
assert.equal(stats.videoSteps.mobile_finishTime,12)
let probes=[]
const media=compile('lib/generation-media',{
 '@/lib/generation':mediaConfig,'@/lib/video-recovery':{},
 mediabunny:{QTFF:'mov',BlobSource:class{constructor(file,opts){this.opts=opts}},
  Input:class{constructor(o){assert(o.formats.includes('mov'));this.src=o.source}async getAudioTracks(){
   probes.push(this.src.opts.useStreamReader)
   if(this.src.opts.useStreamReader)throw Error('stream')
   return [{id:1,getCodec:async()=>'aac',canDecode:async()=>true,getLanguageCode:async()=>'en'}]
  }dispose(){}},canEncodeAudio:async()=>true}
})
const movie=await media.inspectFile({size:45000},true)
assert(movie.safeReader)
assert.deepEqual(probes,[true,false])
await assert.rejects(media.inspectFile({size:0},true),/empty/)
console.log('QuickTime, alternative mobile file reader and first-part timing passed')

// Read-only reporting must distinguish a return to the site from verified fulfillment.
const dataSets={payments:new Map(),creditTransactions:new Map(),traffic_events:new Map()}
const db18={collection(name){
 const bag=dataSets[name]
 const q={where(){return q},select(){return q},limit(){return q},async get(){
 const docs=[...bag].map(([id,input])=>({id,data:()=>input,get:f=>input[f]}))
 return {docs,size:docs.length}
 },doc(id){return {async create(row){if(bag.has(id))throw {code:6};bag.set(id,{...row,checkoutAt:{toMillis:()=>1}})}}}}
 return q
}}
const store=compile('lib/traffic/checkout-store',{'server-only':{},'node:crypto':crypto,'@/lib/firebase-admin':{getAdminDb:()=>db18},
  '@/lib/credit-purchase':purchase,'@/lib/stripe-payment-links':pricing,'./checkout':{paymentInfo,checkoutReport},'./core':{deviceOf:v=>v}})
const example='cs_live_fixtureonly123456789'
const order={userId:'example',stripeSessionId:example,credits:500,amount:500,status:'completed',currency:'usd'}
await store.indexCheckout(example,base.flow+'1'.repeat(16),'translator',500,false,'mobile')
await store.indexCheckout(example,base.flow+'1'.repeat(16),'translator',500,false,'mobile')
assert.equal(dataSets.traffic_events.size,1)
dataSets.payments.set('payment',order)
assert.equal((await store.paymentReport(7)).total.paid,0)
dataSets.creditTransactions.set('credit',{...order,type:'credit',amountPaid:500})
const snapshot=await store.paymentReport(7)
assert.equal(snapshot.total.paid,1)
assert.equal(snapshot.devices[0].paid,1)
assert.equal(snapshot.sources[1].paid,1)
assert(!JSON.stringify(snapshot).includes('fixtureonly'))
console.log('Signed server receipt, mobile report, duplicate sessions, credit ledger and aggregation passed.')
