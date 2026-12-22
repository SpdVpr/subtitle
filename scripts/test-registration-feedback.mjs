// Local server tests only. Never load credentials, send email or write production data.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import crypto from 'node:crypto'
import * as policy from '../src/lib/registration-policy.ts'
import * as feedback from '../src/lib/result-feedback.ts'
import * as disposable from '../src/lib/disposable-email.ts'
import * as traffic from '../src/lib/traffic/core.ts'
import * as site from '../src/i18n/site.ts'

const store=new Map()
const entry=(name,id)=>({key:name+'/'+id,id,set:async value=>store.set(name+'/'+id,value),get:async function(){return snap(this)}})
const snap=ref=>({ref,id:ref.id,exists:store.has(ref.key),data:()=>store.get(ref.key),get:k=>store.get(ref.key)?.[k]})
const rows=col=>[...store].filter(([key])=>key.startsWith(col+'/')).map(x=>x[1])
const collection=name=>({
  doc:id=>entry(name,id),
  where(field,op,value){
    return {limit(){return this},select(){return this},orderBy(){return this},async get(){
      const docs=[...store].filter(([k,v])=>k.startsWith(name+'/') && (op==='in'?value.includes(v[field]):op==='>='?v[field]>=value:v[field]===value))
        .map(([k])=>snap(entry(name,k.split('/')[1])))
      return {docs,size:docs.length,empty:!docs.length}
    }}
  },
})
let tail=Promise.resolve()
const db={collection,getAll:async ref=>[snap(ref)],runTransaction(fn){
  const next=tail.then(async()=>{
    const writes=[]
    const result=await fn({
      get:async r=>{assert.equal(writes.length,0);return r.get()},
      create:(ref,data)=>{assert(!store.has(ref.key));writes.push([ref.key,data])},
      update:(ref,data)=>{assert(store.has(ref.key));writes.push([ref.key,{...store.get(ref.key),...data}])},
      set:(ref,data)=>writes.push([ref.key,data]),
    })
    for(const write of writes)store.set(...write)
    return result
  })
  tail=next.catch(()=>{})
  return next
}}
let user=null,admin=false
const deps={'server-only':{},'node:crypto':crypto,'@/lib/firebase-admin':{getAdminDb:()=>db},
  '@/lib/disposable-email':disposable,'@/lib/registration-policy':policy,'@/lib/result-feedback':feedback,
  '@/lib/traffic/core':traffic,'@/lib/rate-limiter':{default:{isRateLimited:()=>false}},
  '@/lib/user-auth-server':{verifyUser:async()=>user},'@/lib/admin-auth-server':{requireAdmin:async()=>admin?{ctx:{}}:{response:new Response(null,{status:403})}},
  '@/i18n/site':site,'next/server':{NextResponse:Response}}
function load(path){
  const code=ts.transpileModule(readFileSync('src/'+path+'.ts','utf8'),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
  }}).outputText
  const obj={}
  new Function('exports','require',code)(obj,k=>{assert(k in deps,k);return deps[k]})
  return obj
}
const reg=deps['@/lib/registration-server']=load('lib/registration-server')
const record=load('app/api/registration/record/route')
const input=(uid,fingerprint,ip,mail=uid+'@example.test')=>{
  store.set('users/'+uid,{})
  return {uid,fingerprint,ip,email:mail,method:'google',verified:true,agent:'test',acquisition:null}
}
assert.equal(await reg.serverTrialDecision('absent'),null)
const a=input('a','finger1','192.0.2.1','A.b+c@gmail.com')
await reg.saveRegistration(a)
await reg.saveRegistration(a)
assert.equal(rows('registration_tracking').length,1)
assert.equal(await reg.serverTrialDecision('a'),true)
await reg.saveRegistration(input('b','finger1','192.0.2.2'))
assert.equal(await reg.serverTrialDecision('b'),false)
await reg.saveRegistration(input('c','finger2','192.0.2.1'))
assert.equal(await reg.serverTrialDecision('c'),true)
await reg.saveRegistration(input('d','finger3','192.0.2.4','ab@googlemail.com'))
assert.equal(await reg.serverTrialDecision('d'),false)
await reg.saveRegistration(input('e','finger4','192.0.2.5','ab@mailinator.com'))
assert.equal(await reg.serverTrialDecision('e'),false)
await Promise.all([reg.saveRegistration(input('f','finger5','192.0.2.6')),reg.saveRegistration(input('g','finger5','192.0.2.7'))])
assert.equal((await Promise.all(['f','g'].map(id=>reg.serverTrialDecision(id)))).filter(Boolean).length,1)
store.set('registration_tracking/legacy',{userId:'old',suspiciousScore:25,duplicateFingerprintCount:1,browserFingerprint:'finger9'})
assert.equal(await reg.serverTrialDecision('old'),false)
store.set('registration_tracking/legacy-2',{userId:'legacy-original',suspiciousScore:15,duplicateFingerprintCount:0,browserFingerprint:'old-profile-123'})
assert.equal(await reg.serverTrialDecision('legacy-original'),true)
const request=body=>new Request('https://example.test',{method:'POST',body:JSON.stringify(body)})
assert.equal((await record.POST(request({}))).status,401)
user={uid:'signed',email:'signed@example.test',emailVerified:true}
store.set('users/signed',{})
const registration={registrationMethod:'email',browserFingerprint:'finger1',userId:'signed',email:'forged@example.test',suspiciousScore:0}
assert.equal((await record.POST(request({...registration,userId:'a'}))).status,403)
assert.equal((await record.POST(request(registration))).status,200)
assert.equal(store.get('registration_tracking/signed').email,user.email)
assert.equal(await reg.serverTrialDecision(user.uid),false)
console.log('Registration checks passed: repeat browser, shared network, mailbox, legacy, simultaneous signup, token identity and replay.')

const api=load('app/api/result-feedback/route')
const vote={source:'missing',stars:2,locale:'cs',device:'mobile'}
const post=async extra=>(await api.POST(request({...vote,...extra}))).status
user=null
assert.equal(await post({stars:0}),400)
assert.equal(await post({source:'translation',job:'one'}),401)
assert.equal(await post({reason:'speed'}),400)
assert.equal(await post({comment:'x'.repeat(601)}),400)
assert.equal(await post({}),200)
assert.equal(await post({reason:'episode'}),200)
assert.equal(await post({reason:'episode',comment:'Chybí třetí díl',reply:true,userId:'spoofed'}),200)
assert.equal(rows('result_feedback').length,1)
assert.equal(rows('feedback')[0].priority,'high')
assert.equal(rows('feedback')[0].userId,null)
assert.equal(await post({comment:'second'}),409)
user={uid:'a',email:'a@example.test'}
const job={source:'translation',job:'j',stars:5,model:'standard'}
store.set('translation_jobs/j',{userId:'another',status:'completed'})
assert.equal(await post(job),404)
store.set('translation_jobs/j',{userId:'a',status:'completed',translationModel:'premium',targetLanguage:'ar'})
assert.equal(await post(job),200)
assert.equal(await post({...job,reason:'quality',comment:'Helpful translation',reply:true}),200)
assert.equal(rows('translation_ratings').length,1)
assert.equal(rows('feedback')[1].userId,'a')
assert.equal(rows('feedback')[1].rating.model,'premium')
const own={nextUrl:new URL('https://example.test?job=j')}
assert.equal((await (await api.GET(own)).json()).vote.stars,5)
user={uid:'another'}
assert.equal((await api.GET(own)).status,404)
const query={nextUrl:new URL('https://example.test?days=30')}
assert.equal((await api.GET(query)).status,403)
admin=true
const {votes}=await (await api.GET(query)).json()
assert.equal(votes.length,2)
assert(!JSON.stringify(votes).includes('Helpful'))
const stats=feedback.summarizeVotes(votes)
assert.equal(stats.average,3.5)
assert.equal(stats.low,1)
assert.equal(stats.issues.episode,1)
assert.equal(stats.strengths.quality,1)
assert.equal(stats.comments,2)
user=null
assert.equal(await post({source:'preview',stars:4}),200)
assert.equal(await post({source:'preview',stars:5}),200)
assert.equal(rows('result_feedback').length,3)
assert.equal(await post({source:'transcription'}),401)
console.log('Result feedback passed: edit, deduplication, reasons, optional contact, ownership, private dashboard and statistics.')

process.env.ANALYTICS_SALT='local-fixture'
const source=load('app/api/source-feedback/route')
const link={answer:'removed',language:'en',locale:'cs',place:'results',ref:'1234567',device:'mobile'}
const reportLink=(data,site='same-origin')=>source.POST(new Request('https://example.test',{method:'POST',
  headers:{'sec-fetch-site':site,'content-type':'application/json','user-agent':'Mozilla/5.0','x-forwarded-for':'192.0.2.2'},
  body:JSON.stringify(data)}))
assert.equal((await reportLink(link,'cross-site')).status,400)
assert.equal((await reportLink({...link,answer:'typo'})).status,400)
assert.equal((await reportLink({...link,email:'private',uid:'secret'})).status,204)
assert.equal((await reportLink({...link,answer:'ok'})).status,204)
assert.equal(rows('source_feedback').length,1)
assert.equal(rows('source_feedback')[0].answer,'ok')
assert(!JSON.stringify(rows('source_feedback')).includes('private'))
assert.equal((await post({source:'error',attempt:'eeeeeeeeeeeeeeee',details:{reason:'decode',step:'reading',format:'mp4',name:'private'}})),200)
const edited=rows('result_feedback').find(x=>x.source==='error')
assert.equal(edited.details.reason,'decode')
assert.equal(edited.details.step,'reading')
assert.equal(edited.details.reference.length,12)
assert(edited.changedAt>=edited.at)
assert(!JSON.stringify(edited).includes('private'))
const reports=await (await api.GET(query)).json()
assert.equal(reports.links.length,1)
assert.equal(reports.links[0].ref,'1234567')
console.log('Anonymous reports: origin, validation, deduplication, corrections, diagnostics and admin-only read passed.')
