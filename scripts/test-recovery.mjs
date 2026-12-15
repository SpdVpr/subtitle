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
