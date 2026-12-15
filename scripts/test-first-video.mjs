// Real billing and multi-part assembly with isolated, serializable Firestore fixtures.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import crypto from 'node:crypto'
import ts from 'typescript'
import * as generation from '../src/lib/generation.ts'
import * as policy from '../src/lib/credit-policy.ts'

const docs=new Map()
const ref=(col,id=crypto.randomUUID())=>({id,key:col+'/'+id,set:async value=>docs.set(col+'/'+id,value)})
const snap=r=>({id:r.id,exists:docs.has(r.key),data:()=>docs.get(r.key),get:key=>docs.get(r.key)?.[key]})
const FieldValue={serverTimestamp:()=>new Date(),delete:()=>undefined}
let serial=Promise.resolve()
const db={
  collection:col=>({doc:id=>ref(col,id)}),
  getAll:async (...refs)=>refs.map(snap).reverse(),
  runTransaction(fn) {
    const run=serial.then(async()=>{
      const writes=new Map()
      function put(r,v,merge=false){
        const value={...(merge?docs.get(r.key):{}),...v}
        if(value.expires instanceof Date){const at=value.expires.getTime();value.expires={toMillis:()=>at}}
        writes.set(r.key,value)
      }
      const result=await fn({
        get:async r=>{assert.equal(writes.size,0,'transaction read after write');return snap(r)},
        create:(r,value)=>{assert(!docs.has(r.key));put(r,value)},
        set:(r,value,options)=>put(r,value,options?.merge),update:(r,value)=>put(r,value,true),
      })
      for(const [k,v] of writes) docs.set(k,v)
      return result
    })
    serial=run.catch(()=>{})
    return run
  }
}
const modules={'server-only':{},crypto,'node:crypto':crypto,'firebase-admin/firestore':{FieldValue},
  '@/lib/registration-server':{serverTrialDecision:async uid=>uid!=='duplicate'},
  '@/lib/firebase-admin':{getAdminDb:()=>db},'@/lib/generation':generation,'@/lib/credit-policy':policy}
function load(path){
  const js=ts.transpileModule(readFileSync('src/'+path+'.ts','utf8'),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
  }}).outputText
  const obj={}
  new Function('exports','require',js)(obj,k=>{assert.ok(k in modules,k);return modules[k]})
  return obj
}
const payment=modules['@/lib/free-translation-server']=load('lib/free-translation-server')
const {firstVideoPart}=modules['@/lib/first-video-server']=load('lib/first-video-server')
const {firstFileAvailable,reserveTranslationPayment,releaseFreeTranslation,completeFreeTranslation}=payment
const account=uid=>docs.get('users/'+uid)
const register=(uid,extra={})=>docs.set('users/'+uid,{creditsBalance:0,usage:{translationsUsed:0},...extra})
const part=(uid,index=0,token='',speech=true,duration=650,fail=false)=>firstVideoPart(
  uid,'digest-'+index,generation.plan(duration)[index],index,duration,token,
  async()=>{if(fail)throw Error('offline');return {language:'en',cues:speech?[{start:index*300+1,end:index*300+3,text:'Line '+index}]:[]}})
const reserve=(uid,videoTranscript,extra={})=>reserveTranslationPayment({userId:uid,attempt:crypto.randomUUID(),
  model:'premium',maxCredits:0,subtitleCount:3,description:'fixture',videoTranscript,...extra})
register('video')
register('duplicate')
await assert.rejects(part('duplicate'),/trial/)
await assert.rejects(reserve('duplicate'),/TRANSLATION_LIMIT/)
assert(firstFileAvailable(account('video')))
const p0=await part('video')
assert.deepEqual(p0.cues,[])
assert.equal(p0.charged,0)
assert(firstFileAvailable(account('video')))
await assert.rejects(part('video',2,p0.key),/restart/)
await assert.rejects(part('video',1,p0.key,true,650,true),/offline/)
assert(firstFileAvailable(account('video')))
const p1=await part('video',1,p0.key)
assert.deepEqual(p1.cues,[])
assert.equal((await part('video',1,p0.key)).recovered,true)
const completed=await part('video',2,p0.key)
assert.deepEqual(completed.cues.map(c=>c.text),['Line 0','Line 1','Line 2'])
assert.equal(completed.charged,0)
assert.equal(firstFileAvailable(account('video')),false)
const firstAt=account('video').freeTranslationCompletedAt
assert(firstAt)
assert.equal(account('video').creditsBalance,0)
assert.deepEqual((await part('video',2,p0.key)).cues,completed.cues)
await assert.rejects(part('video',0,'',true,60),/trial/)
await assert.rejects(reserve('video'),/TRANSLATION_LIMIT/)
const srt=generation.toSrt(completed.cues)
await assert.rejects(reserve('video',srt+'edit'),/TRANSLATION_LIMIT/)
register('other')
await assert.rejects(reserve('other',srt),/TRANSLATION_LIMIT/)
assert(firstFileAvailable(account('other')))
const grant=await reserve('video',srt)
assert.equal(grant.kind,'free')
assert.equal(grant.creditsCharged,0)
await assert.rejects(reserve('video',srt),/TRANSLATION_LIMIT/)
await releaseFreeTranslation('video',grant.claimId)
const retry=await reserve('video',srt)
await completeFreeTranslation('video',retry.claimId)
assert.equal(account('video').freeTranslationCompletedAt,firstAt)
await assert.rejects(reserve('video',srt),/TRANSLATION_LIMIT/)
assert.equal(account('video').creditsBalance,0)

register('subtitle',{creditsBalance:20})
const first=await reserve('subtitle')
await assert.rejects(part('subtitle'),/trial/)
await completeFreeTranslation('subtitle',first.claimId)
await assert.rejects(part('subtitle'),/trial/)
assert.equal(account('subtitle').creditsBalance,20)

register('silent')
assert.deepEqual((await part('silent',0,'',false,32)).cues,[])
assert(firstFileAvailable(account('silent')))
assert.equal((await part('silent',0,'',true,90)).cues.length,1)
assert(!firstFileAvailable(account('silent')))
for (const flags of [{registrationTracking:{suspiciousScore:50}},{usage:{translationsUsed:1}},{freeTranslationUsed:true}]) {
  register('ineligible',flags)
  await assert.rejects(part('ineligible'),/trial/)
}
register('race',{creditsBalance:40})
const a=await part('race',0,'',true,303)
const results=await Promise.allSettled([part('race',1,a.key,true,303),reserve('race')])
assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
assert.equal(account('race').creditsBalance,40)
assert.equal([...docs.keys()].filter(k=>k.startsWith('credit_transactions/')).length,0)
// Actual API route and exact SRT proof. No provider, wallet or real user.
let uid='endpoint'
register(uid)
process.env.DEEPINFRA_API_KEY='fixture'
modules['next/server']={NextResponse:Response}
modules['@/lib/user-auth-server']={verifyUser:async()=>({uid,emailVerified:true})}
modules['@/lib/generation-server']={
  inspectAudio:async bytes=>crypto.createHash('sha256').update(Buffer.from(bytes)).digest('hex'),
  recognize:async (bytes,clip)=>({language:'en',cues:[{start:clip.start+.1,end:clip.start+.8,text:'Speech'}]}),
  runPart:()=>{throw Error('must never fall back to paid processing')},
}
modules['@/lib/guest-preview-server']={previewGuest:()=>null}
const endpoint=load('app/api/generate-subtitles/route')
const submit=(i,key='',duration=305,credits=0)=>endpoint.POST(new Request('https://example.test/api/generate-subtitles',{
  method:'POST',headers:{'content-type':'audio/webm','content-length':'1','x-mode':'trial',
    'x-duration':String(duration),'x-credits':String(credits),'x-part':String(i),'x-video':key},body:String(i),
}))
assert.equal((await submit(0,'',305,5)).status,400)
const clip1=await (await submit(0)).json()
assert.equal(clip1.charged,0)
assert.equal(clip1.cues.length,0)
assert.equal((await submit(1,clip1.key,306)).status,409)
const clip2=await (await submit(1,clip1.key)).json()
assert.equal(clip2.charged,0)
assert.equal(clip2.cues.length,2)
assert.equal((await submit(0,'',12)).status,409)
const data=docs.get('transcription_cache/first-video-'+uid)
assert.equal(data.hash,payment.transcriptHash(generation.toSrt(clip2.cues)))
data.expires={toMillis:()=>Date.now()-1}
await assert.rejects(reserve(uid,generation.toSrt(clip2.cues)),/TRANSLATION_LIMIT/)
assert.equal((await submit(0)).status,409)
assert.equal(account(uid).creditsBalance,0)
console.log('Shared trial passed: multipart video, silence, exact SRT, included Premium, expiry guards, competing claims and retries.')
