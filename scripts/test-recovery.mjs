import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import crypto from 'node:crypto'
import { readAttempt, recoverTranslation, requestId } from '../src/lib/recover-translation.ts'
import { automaticTranslationLimit, getTranslationCredits } from '../src/lib/credit-policy.ts'
import { toSrt } from '../src/lib/generation.ts'
import * as variants from '../src/lib/translation-variants.ts'
import * as context from '../src/lib/translation-context.ts'
import * as series from '../src/lib/series-context.ts'
import { SUPPORTED_LANGUAGES } from '../src/types/subtitle.ts'

const modules = { 'server-only': {}, crypto, '@/lib/credit-policy': { getTranslationCredits } }
modules['@/lib/registration-server']={serverTrialDecision:async uid=>uid!=='duplicate'}
function load(path) {
  const result = {}
  const code = ts.transpileModule(readFileSync('src/' + path + '.ts','utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText
  new Function('exports','require','console',code)(result, key => {
    if (!(key in modules)) throw Error('Unexpected dependency ' + key)
    return modules[key]
  }, { log(){}, warn(){}, error(){} })
  return result
}
let uid = 'first'
const docs = new Map()
const ref = (col,id = crypto.randomUUID()) => ({
  id, key:col+'/'+id,
  get: async () => ({ exists:docs.has(col+'/'+id), data:()=>docs.get(col+'/'+id), get:k=>docs.get(col+'/'+id)?.[k] }),
  set: async value => docs.set(col+'/'+id,value)
})
const db = {
  collection: col => ({doc:id=>ref(col,id)}),
  async runTransaction(fn) {
    const writes=[]
    const result=await fn({
      get:r=>r.get(), create:(r,value)=>{ assert(!docs.has(r.key)); writes.push([r,value]) },
      update:(r,value)=>writes.push([r,{...docs.get(r.key),...value}]),
      set:(r,value,options)=>writes.push([r,options?.merge?{...docs.get(r.key),...value}:value]),
    })
    for (const [r,v] of writes) await r.set(v)
    return result
  },
}
modules['@/lib/firebase-admin'] = { getAdminDb:()=>db }
modules['firebase-admin/firestore'] = { FieldValue:{serverTimestamp:()=>new Date(),delete:()=>undefined} }
const payment = modules['@/lib/free-translation-server'] = load('lib/free-translation-server')
const token = crypto.randomUUID(), pending = JSON.stringify({uid,token,at:400,selection:'fileA'})
assert.equal(readAttempt(pending,uid,'fileA',500).token,token)
assert.equal(readAttempt(pending,'other','fileA',500),null)
assert.equal(readAttempt(pending,uid,'fileB',500),null)
assert.equal(readAttempt(pending,uid,'fileA',86400400),null)
assert.equal(payment.attemptKey(uid,'oops'),null)
const tasks = []
modules['next/server'] = { NextResponse:Response, after:cb=>tasks.push(cb()) }
modules['@/lib/user-auth-server'] = {verifyUser:async()=>uid ? {uid,emailVerified:true} : null}
modules['@/lib/database-admin'] = {
  TranslationJobService:{
    createJob:async (job,id)=>{assert(id);docs.set('translation_jobs/'+id,job);return id},
    getTranslatedContent:async id=>docs.get('translation_jobs/'+id)?.translatedContent,
  },UserService:{updateUsage:async()=>{}},AnalyticsService:{recordDailyUsage:async()=>{}},
}
modules['@/lib/series-store']={openSeries:async()=>undefined}
modules['@/lib/ai-usage-server']={measureTranslation:()=>({})}
modules['@/lib/translation-variants']={translatedName:()=> 'demo.cs.srt',targetVariantFor:()=>''}
modules['@/lib/translation-review']={reviewTranslation:()=>({count:0,indices:[]})}
modules['@/lib/subtitle-processor']={SubtitleProcessor:{parseSubtitleFile:()=>[{}],generateSRT:()=>'timed content'}}
modules['@/lib/llm']={isLlmConfigured:()=>true}
let release
const gate = new Promise(resolve=>{release=resolve})
modules['@/lib/premium-translation-service']={PremiumTranslationService:class {
 async translateSubtitles(records,to,from,title,progress) {
   await gate
   progress('translating',50)
   return records
 }
}}
const api = load('app/api/translation-history/recover/route')
modules['node:crypto']=crypto
modules['@/lib/subtitle-sample']=load('lib/subtitle-sample')
modules['@/lib/subtitle-sample-server']=load('lib/subtitle-sample-server')
const stream = load('app/api/translate-stream/route')
const probe = () => api.POST(new Request('https://example.test',{method:'POST',body:JSON.stringify({attempt:token})}))
const form = new FormData()
form.set('file',new File(['test'],'test.srt'))
form.set('attempt',token)
docs.set('users/first',{creditsBalance:5})
const r=await stream.POST(new Request('https://example.test',{method:'POST',body:form}))
const reader=r.body.getReader()
await reader.read()
await reader.read()
await reader.read()
assert.equal((await probe()).status,202)
await reader.cancel()
release()
await Promise.all(tasks)
const restored = await (await probe()).json()
assert.equal(restored.translatedContent,'timed content')
assert.equal(restored.paymentKind,'free')
assert.equal(docs.get('users/first').freeTranslationUsed,true)
assert.equal(docs.get('users/first').creditsBalance,5)
const reserve = attempt => payment.reserveTranslationPayment({userId:'first',attempt,model:'standard',subtitleCount:401,description:'fixture'})
await assert.rejects(reserve(token),/ATTEMPT_EXISTS/)
await assert.rejects(reserve(crypto.randomUUID()),/INSUFFICIENT/)
const paid = crypto.randomUUID()
docs.set('users/first',{creditsBalance:20,freeTranslationUsed:true})
await reserve(paid)
await assert.rejects(reserve(paid),/ATTEMPT_EXISTS/)
assert.equal(docs.get('users/first').creditsBalance,9.5)
uid='different'
assert.equal((await probe()).status,404)
uid=''
assert.equal((await probe()).status,401)
const signal=new AbortController().signal
let step=0
const result=await recoverTranslation(token,async(path,init)=>{
  assert.equal(path,'/api/translation-history/recover')
  assert.deepEqual(JSON.parse(init.body),{attempt:token})
  if (!step++) throw Error('offline')
  return step===2 ? Response.json({status:'processing'},{status:202}) : Response.json(restored)
},signal,async()=>{})
assert.equal(result.status,'completed')
assert.equal(step,3)
console.log('Real route with fixture dependencies: lost stream, resume, replay, ownership and charge checks passed')

// Exercise the actual streaming endpoint from a generated English SRT.
// Only the provider and persistence are fixtures. No Stripe or model calls.
modules['@/lib/recover-translation']={recoverTranslation,requestId}
modules['@/lib/series-context']=series
Object.assign(modules['@/lib/translation-variants'],variants)
modules['./language-characteristics']=load('lib/language-characteristics')
modules['@/lib/subtitle-processor'].SubtitleProcessor=load('lib/subtitle-processor').SubtitleProcessor
let invocations=0
modules['@/lib/premium-translation-service'].PremiumTranslationService=class {
  async translateSubtitles(records,to,from) {
    invocations++
    assert.equal(from,'en')
    assert.equal(to,'ar')
    return records.map(entry=>({...entry,text:'وصل القطار.'}))
  }
}
const {translateGenerated}=load('lib/generated-translation')
const memory=new Map()
globalThis.sessionStorage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}
uid='generation'
docs.set('users/'+uid,{creditsBalance:20})
const job={source:'en',target:'ar',signal,uid,limit:0,count:1,progress:()=>{},
  model:'standard',variant:'',title:'',
  text:toSrt([{start:1.55,end:4.15,text:'The train has arrived.'}])}
const send=(path,init)=>{
  const req=new Request('https://example.test'+path,init)
  if(path==='/api/translation-history/recover') return api.POST(req)
  assert.equal(path,'/api/translate-stream')
  assert.equal(init.body.get('file').name,'subtitles.srt')
  assert.ok(['standard','premium'].includes(init.body.get('translationModel')))
  return stream.POST(req)
}
const arabic=await translateGenerated(job,send)
assert.equal(arabic.charged,0)
assert.equal(arabic.target,'ar')
assert.match(arabic.text,/00:00:01,550 --> 00:00:04,150/)
assert.match(arabic.text,/وصل القطار/)
assert.equal(docs.get('users/'+uid).creditsBalance,20)
await assert.rejects(translateGenerated({...job,target:'en'},send),/translation/)
assert.equal(automaticTranslationLimit(44,false,'standard'),44)
assert.equal(automaticTranslationLimit(44,false,'premium'),132)
assert.equal(automaticTranslationLimit(44,true,'premium'),0)
assert.equal(automaticTranslationLimit(35,false,'standard'),35)
assert.equal(automaticTranslationLimit(35,false,'premium'),105)
assert.equal(getTranslationCredits(895,'standard'),22.5)
assert.equal(getTranslationCredits(895,'premium'),67.5)
assert.equal(getTranslationCredits(1297,'standard'),32.5)
const second={...job,text:job.text.replace('arrived','left')}
// Free entitlement has already been used. A zero ceiling must fail closed.
await assert.rejects(translateGenerated(second,send),/limit/)
assert.equal(docs.get('users/'+uid).creditsBalance,20)
assert.equal(invocations,1)
assert.equal((await translateGenerated({...second,limit:1},send)).charged,.5)
assert.equal(docs.get('users/'+uid).creditsBalance,19.5)
assert.match((await translateGenerated({...second,limit:1},send)).text,/وصل القطار/)
assert.equal(docs.get('users/'+uid).creditsBalance,19.5)
assert.equal(invocations,2)
console.log('Generated English SRT → Arabic: timestamps, credit cap, free claim, exact price and retry passed')

// Use the real Premium planner and batch logic. Substitute only the external
// model responses and the persistent episode store.
const calls=[]
modules['@/lib/translation-context']=context
modules['@/types/subtitle']={SUPPORTED_LANGUAGES}
Object.assign(modules['@/lib/llm'],{
  LlmUnavailableError: class extends Error {},
  generate:async({model,prompt})=>{
    calls.push({model,prompt})
    return model==='pro'
      ? {text:JSON.stringify({title:'Night Train',plot:'A late arrival',characters:['Conductor'],style:'dry humour'})}
      : {text:'1. El tren llegó.'}
  },
})
Object.assign(modules['@/lib/premium-translation-service'],load('lib/premium-translation-service'))
const opens=[]
modules['@/lib/series-store'].openSeries=async(user,title,language,id,enabled)=>{
  opens.push({user,title,language,enabled})
  if(enabled) return {episode:2003,previous:1,save:async()=>({previous:1,saved:true})}
}
const title=context.recordingTitle('Night.Train.S02E03.Some.Title.720p.HEVC.x265-Group.mkv')
assert.equal(title,'Night Train S02E03')
assert.equal(context.recordingTitle('family-video.mp4'),'')
assert.equal(context.recordingTitle('Dune.2021.1080p.WEB-DL.mp4'),'Dune (2021)')
const premium={...second,model:'premium',target:'es',variant:'es-419',title,limit:3}
await assert.rejects(translateGenerated({...premium,limit:1},send),/limit/)
assert.equal(docs.get('users/'+uid).creditsBalance,19.5)
const spanish=await translateGenerated(premium,send)
assert.match(spanish.text,/El tren llegó/)
assert.equal(spanish.charged,1.5)
assert.equal(spanish.model,'premium')
assert.equal(spanish.variant,'es-419')
assert.equal(spanish.contextFallback,false)
assert.equal(spanish.seriesContext.previous,1)
assert.deepEqual(opens,[{user:uid,title,language:'es-419',enabled:true}])
assert.deepEqual(calls.map(c=>c.model),['pro','flash'])
assert.match(calls[0].prompt,/Night Train/)
assert.match(calls[1].prompt,/dry humour/)
assert.equal(docs.get('users/'+uid).creditsBalance,18)
await translateGenerated(premium,send)
assert.equal(docs.get('users/'+uid).creditsBalance,18)
await translateGenerated({...premium,title:'Night Train (2021)'},send)
assert.equal(opens.at(-1).enabled,false)
await translateGenerated({...premium,model:'standard',title:''},send)
assert.equal(opens.at(-1).enabled,false)
assert.equal(docs.get('users/'+uid).creditsBalance,16)
assert.deepEqual(calls.map(c=>c.model),['pro','flash','pro','flash','flash'])
await translateGenerated({...premium,model:'standard'},send)
assert.deepEqual(opens.at(-1),{user:uid,title,language:'es-419',enabled:true})
assert.equal(docs.get('users/'+uid).creditsBalance,15.5)
console.log('Generated SRT → Premium scene planning, episode memory, variant, model-specific billing and retry passed')

// Video has already consumed the first file. Only its original transcript
// can finish the included translation, including for a zero-credit account.
uid='new-video'
const included={...premium,uid,firstVideo:true,limit:0}
docs.set('users/'+uid,{creditsBalance:0,freeTranslationUsed:true})
const grantKey='transcription_cache/first-video-'+uid
docs.set(grantKey,{complete:true,hash:payment.transcriptHash(included.text),expires:{toMillis:()=>Date.now()+600000}})
await assert.rejects(translateGenerated({...included,text:job.text},send),/limit/)
assert.equal((await translateGenerated(included,send)).charged,0)
assert.equal(docs.get(grantKey).translated,true)
assert.equal(docs.get('users/'+uid).creditsBalance,0)
await assert.rejects(translateGenerated({...included,model:'standard'},send),/limit/)
assert.equal(docs.get('users/'+uid).creditsBalance,0)
console.log('First video → exact transcript → one free Premium translation with zero balance passed')

// Paid and preview requests go through the real routes, credit reservation,
// bilingual plan and numbered batches, with only AI and persistence substituted.
const {subtitleSample}=modules['@/lib/subtitle-sample']
const time=i=>new Date(i*1000).toISOString().slice(11,23).replace('.',',')
const cues=(n,step=5,origin=0)=>Array.from({length:n},(_,i)=>({
  index:i+1,startTime:time(origin+i*step),endTime:time(origin+i*step+2),text:'Line '+(i+1)
}))
assert.equal(subtitleSample(cues(60)),null)
assert.equal(subtitleSample(cues(61)).count,60)
assert.equal(subtitleSample(cues(80,29)).count,20)
assert.equal(subtitleSample(cues(80,60)).count,10)
assert.equal(subtitleSample(cues(70,5,3600)).count,60)
assert.equal(subtitleSample(cues(90,5,300)).count,20)
assert.equal(subtitleSample(cues(1)),null)
const simple=load('app/api/translate-simple/route')
let operations=[],batches=[],plans=0
modules['@/lib/series-store'].openSeries=async()=>undefined
modules['@/lib/ai-usage-server'].measureTranslation=quality=>{
  const op={quality,provider:'gateway'};operations.push(op);return op
}
modules['@/lib/llm'].generate=async({model,prompt})=>{
 if(model==='pro'){
   plans++
   return {text:JSON.stringify({title:'Night Train',plot:'A late arrival',characters:['Conductor'],style:'dry humour'})}
 }
 const input=prompt.split('\n\n').at(-1).split('\n')
 batches.push(input.length)
 return {text:input.map(line=>line.replace('Line ','Línea ')).join('\n')}
}
const proc=modules['@/lib/subtitle-processor'].SubtitleProcessor
const actual=proc.generateSRT(cues(130))
async function requestFile(route,model,raw,attempt,full=false,max='0'){
 const f=new FormData()
 f.set('file',new File([raw],'Night.Train.2026.srt'))
 f.set('targetLanguage','es');f.set('sourceLanguage','en');f.set('translationModel',model)
 f.set('attempt',attempt)
 if(max!==null)f.set('maxCredits',max)
 if(full)f.set('full','1')
 const res=await route.POST(new Request('https://example.test',{method:'POST',body:f}))
 if(route===simple)return res.json()
 const payload=(await res.text()).split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)))
 return payload.find(l=>l.type==='result'||l.type==='error')
}
for(const [model,route] of [['premium',stream],['standard',simple]]){
 uid='preview-'+model
 const cost=getTranslationCredits(130,model)
 docs.set('users/'+uid,{creditsBalance:0})
 batches=[];plans=0
 const attempt=crypto.randomUUID()
 const start=await requestFile(route,model,actual,attempt)
 assert.equal(start.paymentKind,'free',JSON.stringify(start))
 assert.deepEqual(start.sample,{count:60,total:130,end:'00:04:57,000'})
 assert.match(start.translatedFileName,/\.preview\.srt$/)
 assert.equal(proc.parseSRT(start.translatedContent).length,60)
 assert(!start.translatedContent.includes('Línea 61'))
 assert.equal(operations.at(-1).file.stage,'sample')
 const sampleCost=operations.at(-1)
 assert.equal(docs.get('users/'+uid).creditsBalance,0)
 const lost=await api.POST(new Request('https://example.test',{method:'POST',body:JSON.stringify({attempt})}))
 assert.deepEqual((await lost.json()).sample,start.sample)
 assert.equal((await requestFile(simple,model,actual,attempt)).code,'ATTEMPT_EXISTS')
 assert.equal((await requestFile(simple,model,actual,crypto.randomUUID())).code,'TRANSLATION_LIMIT')
 assert.equal((await requestFile(simple,model,actual,crypto.randomUUID(),true,null)).code,'TRANSLATION_LIMIT')
 assert.equal((await requestFile(simple,model,actual,crypto.randomUUID(),true,String(cost))).code,'INSUFFICIENT_CREDITS')
 const saved=[...docs.values()].find(d=>d?.scope&&d.prefix&&!d.expires?.toMillis)
 assert(saved)
 const expiry=+saved.expires
 saved.expires={toMillis:()=>expiry}
 docs.set('users/'+uid,{freeTranslationUsed:true,creditsBalance:500})
 const doneId=crypto.randomUUID()
 const completed=await requestFile(route,model,actual,doneId,true,String(cost))
 assert.equal(completed.paymentKind,'credits',JSON.stringify(completed))
 assert.equal(operations.at(-1).file.reused,true)
 assert.equal(operations.at(-1).file.language,sampleCost.file.language)
 assert.notEqual(operations.at(-1).file.config,sampleCost.file.config)
 assert.equal(plans,model==='premium'?1:0)
 assert.equal(batches.reduce((a,b)=>a+b,0),130)
 assert(!completed.sample)
 assert(!completed.translatedFileName.includes('.preview.'))
 const final=proc.parseSRT(completed.translatedContent)
 assert.deepEqual(final.slice(0,60),proc.parseSRT(start.translatedContent))
 assert.equal(final[60].text,'Línea 61')
 assert.equal(final[60].startTime,'00:05:00,000')
 assert.equal(final[129].text,'Línea 130')
 assert.equal((await requestFile(simple,model,actual,doneId,true,String(cost))).code,'ATTEMPT_EXISTS')
 assert.equal(docs.get('users/'+uid).creditsBalance,500-cost)
 const changed=await requestFile(simple,model,actual.replace('Line 130','Line 131'),crypto.randomUUID(),true,String(cost))
 assert.equal(changed.paymentKind,'credits')
 assert.equal(operations.at(-1).file.reused,false)
 assert.notEqual(operations.at(-1).file.language,sampleCost.file.language)
 uid='other-'+model
 docs.set('users/'+uid,{creditsBalance:500})
 await requestFile(simple,model,actual,crypto.randomUUID(),true,String(cost))
 assert.equal(operations.at(-1).file.reused,false)
 assert.equal(docs.get('users/'+uid).creditsBalance,500-cost)
}
console.log('Full and preview SRTs, both routes, Premium context, continuation, retry, ownership, changed input, and exact single debit passed')
