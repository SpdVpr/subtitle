// No external media, credentials, or live payments. Run with npm run test:generation.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'
import * as generation from '../src/lib/generation.ts'
import { CREDIT_PACKS } from '../src/lib/stripe-payment-links.ts'
import { locales, localizedPath, barePath } from '../src/i18n/site.ts'

const {plan, captions, timecode, toSrt, generationPath, generationCapacity} = generation
assert.deepEqual(CREDIT_PACKS.map(pack=>generationCapacity(pack.credits)),[
  {minutes:333,movies:2,episodes:7},
  {minutes:800,movies:6,episodes:17},
  {minutes:1666,movies:13,episodes:37},
])
for (const pack of CREDIT_PACKS) {
  const {movies,episodes}=generationCapacity(pack.credits)
  for (const [n,min] of [[movies,generation.exampleFilmMinutes],[episodes,generation.exampleEpisodeMinutes]]) {
    const cost=plan(min*60).reduce((sum,c)=>sum+c.cost,0)
    assert(cost*n<=pack.credits && cost*(n+1)>pack.credits)
  }
}
for(const locale of locales) {
  const href=localizedPath(generationPath('cs'),locale)
  assert.equal(barePath(href),'/generate-subtitles?targetLanguage=cs')
  const target=localizedPath('/buy-credits#pack-1200',locale)
  const login=localizedPath('/login?redirect='+encodeURIComponent(target),locale)
  assert.equal(new URL(login,'https://example.test').searchParams.get('redirect'),target)
}
for(const invalid of ['cs&name=film','../movie','',null]) assert.equal(generationPath(invalid),'/generate-subtitles')
for(const [duration, credits] of [[.5,1.5],[60,1.5],[60.02,1.5],[60.5,3],[300.02,7.5],[301,9],[2049.696,52.5],[2616.384,66],[2700,67.5],[7200,180]]){
  const clips = plan(duration)
  assert.equal(clips.reduce((a,b)=>a+b.cost,0),credits)
  assert.equal(clips.at(-1).end,duration)
  assert.equal(plan(duration,true)[0].cost,0)
  assert(plan(duration,true)[0].until<=60)
}
for(const bad of [NaN,-1,0,Infinity,86401]) assert.throws(()=>plan(bad))
const [a,b]=plan(600)
const edge = {word:'cut',start:299.8,end:300.2}
assert.deepEqual(captions({words:[edge]},a),[])
assert.deepEqual(captions({words:[{text:'cut',start:.8,end:1.2}]},b),[{text:'cut', start:300,end:300.8}])
assert.equal(timecode(3661.123),'01:01:01,123')
const spoken = captions({words:[{word:'A',start:0,end:.3},{word:'train.',start:.4,end:1.5}]},a)
assert.equal(toSrt(spoken),'1\n00:00:00,000 --> 00:00:01,500\nA train.\n')
assert.deepEqual(captions({segments:[{text:'noise',start:1,end:3,no_speech_prob:.9,avg_logprob:-1.3}]},a),[])
assert.throws(()=>captions({text:'missing timestamps'},a))
const simultaneous = captions({words:[
  {word:'Wait.',start:3,end:3},{word:'Here.',start:3,end:3.1},
  {word:'Next.',start:8,end:9},{word:'Last.',start:295,end:296},
]},a)
assert.deepEqual(simultaneous.map(c=>c.text),['Wait. Here.','Next.','Last.'])
assert.equal(simultaneous.at(-1).end,296)
const fast = captions({words:[
  {word:'Wait!',start:1,end:1.04},{word:'Okay.',start:1.04,end:2},
  {word:'Next.',start:4,end:5},
]},a)
assert.deepEqual(fast,[{start:1,end:2,text:'Wait!\nOkay.'},{start:4,end:5,text:'Next.'}])

const require = createRequire(import.meta.url)
const records=new Map()
const collection = name=>({doc:(id=crypto.randomUUID())=>name+'/'+id})
const db = {
  collection,
  async runTransaction(fn) {
    const changes=[]
    const result=await fn({
      get: async k=>({data:()=>records.get(k), get:field=>records.get(k)?.[field]}),
      create:(k,r)=>{assert(!records.has(k));changes.push([k,r])},
      update:(k,r)=>changes.push([k,{...records.get(k),...r}]),
      set:(k,r)=>changes.push([k,r]),
    })
    for(const [k,r] of changes) {
      if(r.expires instanceof Date) { const ms=r.expires.getTime();r.expires={toMillis:()=>ms} }
      records.set(k,r)
    }
    return result
  },
}
function compile(path,dependencies) {
  const code=ts.transpileModule(readFileSync('src/'+path+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  const obj={}
  new Function('exports','require',code)(obj,k=>dependencies[k]??require(k))
  return obj
}
// Probe the same track again after loading the decoder. A blocked lazy
// import must not disable an unrelated native track in a multi-track file.
for (const [codecs,canLoad,expected] of [
  [['aac'],false,[true]], [['ac3'],true,[true]], [['eac3','aac'],true,[true,true]],
  [['eac3','aac'],false,[false,true]],
]) {
  let registered=false, loads=0
  const tracks=codecs.map((codec,id)=>({
    id,getCodec:async()=>codec,getLanguageCode:async()=>'und',
    canDecode:async()=>codec==='aac'||registered,
  }))
  const media=compile('lib/generation-media',{
    '@/lib/generation':generation,
    mediabunny:{Input:class { getAudioTracks(){return tracks} dispose(){} },BlobSource:class {},canEncodeAudio:async()=>true},
    get '@mediabunny/ac3'() {
      loads++
      if(!canLoad) throw Error('offline')
      return {registerAc3Decoder(){ registered=true }}
    },
  })
  const source=await media.inspectFile({})
  assert.deepEqual(source.audio.map(t=>t.supported),expected)
  assert.equal(loads,codecs[0]==='aac'?0:1)
  source.close()
}
const server=compile('lib/generation-server',{'server-only':{},'@/lib/generation':generation,'@/lib/firebase-admin':{getAdminDb:()=>db}})
const {runPart}=server
records.set('users/one',{creditsBalance:7.5})
records.set('users/two',{creditsBalance:0})
const balance=()=>records.get('users/one').creditsBalance
const never=()=>{throw Error('must not run')}
await assert.rejects(runPart('one','a',a,()=>{throw Error('timeout')}),/timeout/)
assert.equal(balance(),7.5)
let release
const waiting = new Promise(resolve=>{release=resolve})
const job=runPart('one','a',a,()=>waiting)
await new Promise(r=>setImmediate(r))
await assert.rejects(runPart('one','a',a,never),/busy/)
const transcript={cues:spoken,language:'en'}
release(transcript)
assert.equal((await job).charged,7.5)
assert.equal(balance(),0)
assert.deepEqual(await runPart('one','a',a,never),{charged:0,...transcript,recovered:true})
await assert.rejects(runPart('two','a',a,never),/credits/)
const preview=plan(60,true)[0]
const previewKey='a'.repeat(64)
assert.equal((await runPart('one',previewKey,preview,()=>transcript)).charged,0)
await assert.rejects(runPart('one','q',preview,never),/preview/)
assert.equal([...records.keys()].filter(k=>k.startsWith('credit_transactions/')).length,1)
// A repeat of the same preview uses the existing transcript, even if it
// predates the preview translation endpoint. Never accept arbitrary SRT.
const accountBefore=structuredClone(records.get('users/one'))
const legacy=await runPart('one',previewKey,preview,never)
assert.equal(legacy.recovered,true)
const {previewState,translatePreview}=compile('lib/generation-preview',{})
const sample={...legacy,previewKey}
const standard={model:'standard',variant:'',target:'cs'}
const premium={...standard,model:'premium'}
let translations=0
let fail=false
let latch
const previewEndpoint=compile('app/api/generate-subtitles/preview/route',{
  '@/lib/generation':generation,'@/lib/generation-server':server,
  '@/lib/user-auth-server':{verifyUser:async r=>r.user},
  '@/lib/firebase-admin':{getAdminDb:()=>db},
  '@/lib/translation-variants':compile('lib/translation-variants',{}),
  '@/lib/llm':{isLlmConfigured:()=>true},
  '@/lib/ai-usage-server':{measureTranslation:()=>({})},
  '@/types/subtitle':compile('types/subtitle',{}),
  '@/lib/rate-limiter':{default:{isRateLimited:()=>false},RATE_LIMITS:{TRANSLATION:{}}},
  '@/lib/series-store':{openSeries:async()=>({notes:'context',save:never})},
  '@/lib/premium-translation-service':{PremiumTranslationService:class {
    constructor(model){this.model=model}
    async translateSubtitles(entries,target,source,title,progress,series) {
      translations++
      assert.equal(series.notes,'context')
      assert.equal(source,'en')
      assert.equal(entries[0].text,'A train.')
      if(fail) throw Error('provider')
      if(latch) await latch
      return entries.map(e=>({...e,text:target==='cs'?(this.model==='premium'?'Ten vlak.':'Vlak.'):'Un tren.'}))
    }
  }},
})
const postPreview=(body,user={uid:'one',emailVerified:true})=>previewEndpoint.POST({
  user,headers:new Headers(),json:async()=>body,
})
const sendPreview=(path,init)=>{
  assert.equal(path,'/api/generate-subtitles/preview')
  const body=JSON.parse(init.body)
  assert.equal(body.cues,undefined)
  return postPreview(body)
}
const signal=new AbortController().signal
const requestPreview=(choice)=>translatePreview(sample,choice,'Test',signal,sendPreview)
const payload={previewKey,...standard,text:'untrusted'}
assert.equal((await postPreview(payload,null)).status,401)
assert.equal((await postPreview(payload,{uid:'one',emailVerified:false})).status,403)
assert.equal((await postPreview(payload,{uid:'two',emailVerified:true})).status,410)
assert.equal((await postPreview({...payload,previewKey:'b'.repeat(64)})).status,410)
assert.equal((await postPreview({...payload,target:'bogus'})).status,400)
assert.equal((await postPreview({...payload,variant:'en-GB'})).status,400)
assert.equal((await postPreview({...payload,model:'bogus'})).status,400)
assert.equal(previewState(sample,standard).ready,false)
for(const target of ['en','']) assert.equal(await requestPreview({...standard,target}),sample)
assert.equal(await translatePreview({cues:[]},standard,'',signal,never).then(x=>x.cues.length),0)
assert.equal(translations,0)
const translatedSample=await requestPreview(standard)
assert.equal(translatedSample.translation.text,toSrt([{...spoken[0],text:'Vlak.'}]))
assert.equal(translatedSample.translation.charged,0)
assert.equal(previewState(translatedSample,standard).ready,true)
assert.equal(previewState(translatedSample,premium).ready,false)
assert.equal(previewState(translatedSample,{...standard,target:'en'}).translated,undefined)
assert.deepEqual(await requestPreview(standard),translatedSample)
assert.equal(translations,1)
fail=true
await assert.rejects(requestPreview(premium),/translation/)
fail=false
latch=new Promise(resolve=>{release=resolve})
const concurrent=requestPreview(premium)
await new Promise(r=>setImmediate(r))
await assert.rejects(requestPreview(premium),/busy/)
release()
assert.match((await concurrent).translation.text,/Ten vlak/)
assert.equal(translations,3)
assert.equal((await requestPreview({...standard,target:'es',variant:'es-419'})).translation.variant,'es-419')
assert.deepEqual(records.get('users/one'),accountBefore)
assert.equal([...records.keys()].filter(k=>k.startsWith('credit_transactions/')).length,1)
const receipt=records.get('transcription_cache/'+server.partReceiptId('one',previewKey,0,0))
receipt.expires={toMillis:()=>0}
await assert.rejects(requestPreview(standard),/expired/)
console.log('Translated previews passed: verified audio only, timing, Standard, Premium, variants, retries and no charge.')
await assert.rejects(server.inspectAudio(new ArrayBuffer(16),a))
const endpoint = compile('app/api/generate-subtitles/route',{
  '@/lib/generation':generation,'@/lib/generation-server':server,
  '@/lib/first-video-server':{firstVideoPart:never},
  '@/lib/user-auth-server':{verifyUser:async r=>r.user},
})
const input = {headers:new Headers({'content-type':'audio/webm','content-length':'10','x-part':'0','x-duration':'301','x-credits':'0','x-mode':'full'}),user:{uid:'one',emailVerified:true}}
delete process.env.DEEPINFRA_API_KEY
assert.equal((await endpoint.POST(input)).status,503)
process.env.DEEPINFRA_API_KEY='local-test'
assert.equal((await endpoint.POST({})).status,401)
assert.equal((await endpoint.POST(input)).status,400)
globalThis.fetch=async (url,{body})=>{
  assert.equal(url,'https://api.deepinfra.com/v1/openai/audio/transcriptions')
  assert.equal(body.get('file').type,'audio/webm')
  assert.equal(body.get('model'),'openai/whisper-large-v3-turbo')
  assert.deepEqual(body.getAll('timestamp_granularities[]'),['word','segment'])
  if (body.has('language')) assert.equal(body.get('language'),'en')
  return Response.json({language:body.get('language') || 'cs',words:[{word:'A train.',start:0,end:1.5}]})
}
assert.deepEqual(await server.recognize(new ArrayBuffer(8),a),{cues:spoken,language:'cs'})
assert.deepEqual(await server.recognize(new ArrayBuffer(8),a,'en'),transcript)
// A provider without funds must not prompt the customer to buy credits.
globalThis.fetch=async ()=>Response.json({detail:{error:'No provider balance'}},{status:402})
const before=records.size
records.set('users/one',{creditsBalance:7.5})
const log=console.error
try {
  console.error=(msg,code)=>assert.equal(code,402)
  await assert.rejects(runPart('one','billing',a,()=>server.recognize(new ArrayBuffer(8),a)),/offline/)
} finally { console.error=log }
assert.equal(balance(),7.5)
assert.equal(records.size,before)
assert.equal((await runPart('one','billing',a,()=>transcript)).charged,7.5)
records.set('users/one',{creditsBalance:66})
const episode=plan(43*60+36)
for(const clip of episode) {
  const receipt=await runPart('one','episode',clip,()=>transcript)
  assert.equal(receipt.charged,clip.cost)
  assert.equal((await runPart('one','episode',clip,never)).charged,0)
}
assert.equal(balance(),0)
records.set('users/one',{creditsBalance:7.5})
assert.equal((await runPart('one','quiet',a,()=>({cues:[],language:''}))).charged,0)
assert.equal(balance(),7.5)
console.log('Generation checks passed: timing, preview, protocol, billing, retry and isolation.')
