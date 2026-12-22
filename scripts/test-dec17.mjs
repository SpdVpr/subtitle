// Deterministic fixtures only. No account, external API or payment is contacted.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import crypto from 'node:crypto'
import * as bunny from 'mediabunny'
import * as generation from '../src/lib/generation.ts'
import * as state from '../src/lib/video-recovery.ts'
import {parseLinkReport,ratingDetails,voteCategory} from '../src/lib/result-feedback.ts'
import {removedRelease,removedFile,publicRelease} from '../src/lib/subtitle-availability.mjs'
import {sourcePage} from '../src/lib/opensubtitles-source.ts'
import {parseSubtitles} from '../src/lib/subtitle-catalog.ts'
import {parseEvents} from '../src/lib/traffic/core.ts'

const hidden={language:'en',feature_details:{feature_type:'Movie',imdb_id:20},slug:'14260394-dune-part-two'}
assert(removedRelease(hidden))
assert(removedRelease({url:'https://www.opensubtitles.com/es/subtitles/14260394-anything'}))
assert(removedRelease({subtitle_id:'12245526'}))
assert(removedFile(13117738))
assert(!removedFile(13117739))
assert.equal(sourcePage(hidden),null)
assert.equal(publicRelease('https://www.opensubtitles.com/en/subtitles/14260395-other'),'14260395')
assert(!removedRelease({slug:'142603940-other'}))
assert.equal(parseSubtitles({data:[{id:1,attributes:hidden}]},{type:'movie',imdbId:20}).length,0)
const report={ref:'12541',place:'catalog',language:'pt-br',answer:'verification'}
assert.deepEqual(parseLinkReport({...report,ip:'test',file:'private'}),report)
for(const v of [{ref:'http://example.test'},{language:'file.srt'},{answer:'bad'},{place:'spoof'}])assert(!parseLinkReport({...report,...v}))
assert.equal(voteCategory('translation'),'completed')
assert.equal(voteCategory('error'),'errors')
assert.equal(voteCategory('preview'),'preview')
assert.equal(voteCategory('missing'),'search')
assert.deepEqual(ratingDetails({step:'reading',reason:'decode',part:3,parts:12,filename:'x',reference:'id',raw:'x',format:'x.mp4',release:'1234'}),{step:'reading',reason:'decode',part:3,parts:12,release:'1234'})
assert.equal(parseEvents([{t:'generation_error',props:{step:'reading',reason:'encode'}}])[0].props.reason,'encode')
console.log('Removed release, catalog, link reports, vote categories and private data filtering passed')

const now=Date.now(),signal=new AbortController().signal
const file=new File(['sample'],'video.mp4',{lastModified:1})
const clone=new File(['sample'],'renamed.mp4',{lastModified:1})
const other=new File(['sAmple'],'video.mp4',{lastModified:1})
const key=await state.recordingKey(file,1,'alpha',signal)
assert.equal(await state.recordingKey(clone,1,'alpha',signal),key)
for (const args of [[file,2,'alpha'],[other,1,'alpha'],[file,1,'beta']])assert.notEqual(await state.recordingKey(...args,signal),key)
const store=await state.slot('alpha',1,file)
globalThis.localStorage={getItem(id){return this[id]},setItem(id,v){this[id]=v},removeItem(id){delete this[id]}}
const record={at:now,trial:true,duration:650,key,digests:['1'.repeat(64)],target:'ar',variant:'',model:'premium'}
state.saveCheckpoint(store,record)
assert.deepEqual(state.readCheckpoint(store,now+60000),record)
assert(!state.readCheckpoint(store,now+86400000))
assert(!JSON.stringify(localStorage).includes('video.mp4'))
state.sweepVideoStorage(true)
assert(!state.readCheckpoint(store))
let calls=0
const retried=[]
const noop=async()=>{}
assert.equal(await state.reliable(async()=>{
 if(!calls++)throw TypeError('network')
 if(calls===2)throw Error('busy')
 return 'ok'
},signal,n=>retried.push(n),noop),'ok')
assert.deepEqual(retried,[1,2])
for(const reason of ['account','credits','trial','audio','busy','offline','expired','unconfirmed']){
 let retries=0
 await assert.rejects(state.reliable(async()=>{retries++;throw Error(reason)},signal,noop,noop))
 assert.equal(retries,1)
}
await assert.rejects(state.videoRequest(signal,s=>new Promise((resolve,reject)=>s.addEventListener('abort',()=>reject(Error('timeout')))),10),/network/)
const cancelled=new AbortController()
await assert.rejects(state.reliable(async()=>{throw TypeError('network')},cancelled.signal,()=>cancelled.abort()))
console.log('Account, file, track and expiry checks, storage clearing and bounded retries passed')

const records=new Map()
const ref=key=>({key,get:async()=>snap(key)})
const snap=k=>({data:()=>records.get(k),get:f=>records.get(k)?.[f]})
const db={
 collection:name=>({doc:id=>ref(name+'/'+(id||crypto.randomUUID()))}),
 getAll:async(...refs)=>refs.map(x=>snap(x.key)),
 async runTransaction(fn){
  const writes=[]
  const result=await fn({
    get:async r=>snap(r.key),
    create:(r,value)=>{assert(!records.has(r.key));writes.push([r.key,value])},
    update:(r,value)=>writes.push([r.key,{...records.get(r.key),...value}]),
    set:(r,value)=>writes.push([r.key,value])
  })
  for(const [k,v] of writes){
    if(v.expires instanceof Date){const at=v.expires.getTime();v.expires={toMillis:()=>at}}
    records.set(k,v)
  }
  return result
 }
}
const free={firstVideoRef:uid=>ref('transcription_cache/first-video-'+uid),transcriptHash:s=>crypto.createHash('sha256').update(s).digest('hex'),firstFileAvailable:v=>!v.freeTranslationUsed}
const deps={'server-only':{},mediabunny:bunny,'node:crypto':crypto,'@/lib/generation':generation,'@/lib/firebase-admin':{getAdminDb:()=>db},
 '@/lib/registration-server':{serverTrialDecision:async()=>true},'@/lib/free-translation-server':free,'@/lib/video-recovery':state}
function compile(name){
 const js=ts.transpileModule(readFileSync('src/lib/'+name+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 const out={}
 new Function('exports','require',js)(out,k=>{assert(Object.hasOwn(deps,k),k);return deps[k]})
 return out
}
const server=deps['@/lib/generation-server']=compile('generation-server')
const {firstVideoPart}=compile('first-video-server')
const {savedVideo}=compile('video-recovery-server')
const {encodedDigest}=compile('generation-media')

const duration=650,clips=generation.plan(duration),digests=['d'.repeat(64),'e'.repeat(64),'f'.repeat(64)]
const response=i=>({cues:[{start:i*300+1,end:i*300+2,text:'Synthetic'}],language:'en'})
const paid={duration,trial:false,digests}
const first={...paid,trial:true}
const uid='one'
records.set('users/one',{creditsBalance:30})
const deny=()=>{throw Error('repeated charge')}
let runs=0
await state.reliable(async()=>{
 const result=await server.runPart(uid,digests[0],clips[0],async()=>{runs++;return response(0)})
 if(!result.recovered)throw TypeError('response lost after debit')
 assert.equal(result.charged,0)
},signal,noop,noop)
assert.equal(runs,1)
assert.equal(records.get('users/one').creditsBalance,22.5)
assert.equal((await savedVideo(uid,paid)).parts.length,1)
assert.equal((await savedVideo('two',paid)).parts.length,0)
assert.equal((await savedVideo(uid,paid,Date.now()+86400001)).parts.length,0)
assert.equal(await savedVideo(uid,{...paid,digests:[null]}),null)
await server.runPart(uid,digests[0],clips[0],deny)
await server.runPart(uid,digests[2],clips[2],async()=>response(2))
assert.equal((await savedVideo(uid,paid)).parts.length,1)
await server.runPart(uid,digests[1],clips[1],async()=>response(1))
assert.deepEqual((await savedVideo(uid,paid)).parts,clips.map((_,i)=>response(i)))
assert.equal([...records.keys()].filter(k=>k.startsWith('credit_transactions/')).length,3)
const key0=await firstVideoPart(uid,digests[0],clips[0],0,duration,'',async()=>response(0))
const progress=await savedVideo(uid,first)
assert.equal(progress.key,key0.key)
assert.deepEqual(progress.parts[0].cues,[])
assert.equal((await savedVideo('two',first)).parts.length,0)
await firstVideoPart(uid,digests[1],clips[1],1,duration,progress.key,async()=>response(1))
assert.equal((await savedVideo(uid,{...first,digests:[digests[0],digests[2]]})).parts.length,0)
assert.equal((await savedVideo(uid,first)).parts.length,2)
assert.equal((await savedVideo(uid,first)).parts[1].cues.length,0)
await firstVideoPart(uid,digests[2],clips[2],2,duration,key0.key,async()=>response(2))
assert.equal((await savedVideo(uid,first)).parts[2].cues.length,3)
assert.equal((await savedVideo(uid,first,Date.now()+86400001)).parts.length,0)
console.log('Lost responses, no double debit, contiguous receipts and protected free completion passed')

if(process.env.QA_AUDIO){
 for(const [name,type] of [['opus.webm','audio/webm'],['mono.mp3','audio/mpeg']]){
  const raw=readFileSync(process.env.QA_AUDIO+'/'+name)
  const bytes=new Uint8Array(raw).buffer
  const hash=await server.inspectAudio(bytes,generation.plan(10)[0],type)
  assert.equal(await encodedDigest(bytes),hash)
  await assert.rejects(server.inspectAudio(bytes,generation.plan(15)[0],type))
  await assert.rejects(server.inspectAudio(bytes,generation.plan(10)[0],type==='audio/mpeg'?'audio/webm':'audio/mpeg'))
 }
 console.log('Audio packet identity and duration validation passed for WebM and MP3')
}
