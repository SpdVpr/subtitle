import * as availability from '../src/lib/subtitle-availability.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as google from '../src/lib/google-auth.ts'
import * as os from '../src/lib/opensubtitles-import-server.ts'
import {importReport} from '../src/lib/traffic/import-report.ts'
import {aggregateDay,parseEvents} from '../src/lib/traffic/core.ts'
import {translatorTrace} from '../src/lib/traffic/translator.ts'

function moduleUnderTest(name,modules,extra={}) {
  const out={}
  const code=ts.transpileModule(readFileSync('src/'+name+'.ts','utf8'),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
  }}).outputText
  new Function('exports','require','console','fetch','process',...Object.keys(extra),code)(
    out,k=>{assert(Object.hasOwn(modules,k),'Unexpected dependency '+k);return modules[k]},
    {log(){},warn(){},error(){}},extra.fetchRegistration|| (async()=>{throw Error('No external network in test')}),{env:{OPENSUBTITLES_API_KEY:'fake'}},...Object.values(extra))
  return out
}
const {importLimit,importReset}=moduleUnderTest('lib/traffic/import-client',{'./client':{isOptedOut:()=>false}})
let calls=0
const future=Date.now()+3600000
const route=moduleUnderTest('app/api/opensubtitles/import/route',{
  '@/lib/subtitle-availability.mjs':availability,
  'next/server':{},'@/lib/firebase-admin':{},'@/lib/subtitle-catalog':{},
  '@/lib/rate-limiter':{default:{isRateLimited:()=>false}},
  '@/lib/opensubtitles-import-server':{...os,createImportGate:()=>os.createImportGate(async()=>{
    calls++;return Response.json({reset_time_utc:new Date(future).toISOString()},{status:406})
  })},
})
for(const id of [3,4]){
  const r=await route.POST(new Request('https://example.test',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({ticket:os.issueFileTicket(id,'fake')})}))
  assert.equal(r.status,429)
  assert.equal(importLimit(r),'reset')
  assert.equal(importReset(r),future)
  assert.equal(importReset(r,future+1),undefined)
  assert.ok(+r.headers.get('Retry-After')>0)
}
assert.equal(calls,1)
const key='0123456789abcdef'
const batch=parseEvents(['source_import','import_quota','os_manual_open','os_manual_ready','os_manual_done','os_manual_done'].map(t=>({
  t,props:{from:'subtitle-search',os:key,limit:'reset'}}))).map(e=>({...e,visitor:'one',at:10}))
const measured=importReport(batch,20)
assert.deepEqual([measured.reset,measured.blocked,measured.manual,measured.manualDone,measured.external,measured.grants,measured.done],[1,1,1,1,1,0,0])

const fakeStorage={getItem(){throw Error('unavailable')},setItem(){throw Error('unavailable')}}
const profile={uid:'test-account',email:'fiction@example.invalid',emailVerified:true,displayName:null,photoURL:null}
function simulate({fail,existing=false,allowed=true,failProfile=false,failRecord=false}={}) {
  let index=0, cleanup, handler, writes=0,invocations=0, state=[],events=[]
  const auth={currentUser:null,signOut:async()=>{auth.currentUser=null;handler(null)}}
  const actions={react:{
    createContext:()=>({}), useRef(v){let i=index++;return state[i]??={current:v}},
    useState(v){let i=index++;if(i>=state.length)state[i]=v;return [state[i],n=>{state[i]=n}]},
    useEffect(fn){if(!cleanup)cleanup=fn()}
  },
  '@/lib/google-auth':google, '@/lib/auth-fetch':{authFetch:async()=>({ok:!failRecord})},
  '@/lib/firebase':{auth,isFirebaseConfigured:true,googleProvider:{}},
  'firebase/auth':{onAuthStateChanged(_,cb){handler=cb;return ()=>{}},signInWithPopup:async()=>{
    invocations++
    if(fail)throw {code:fail,message:'sensitive error'}
    auth.currentUser=profile
    handler(profile)
    return {user:profile}
  },getAdditionalUserInfo:()=>({isNewUser:false})},
  '@/lib/database':{UserService:{
    getUser:async()=>existing?{}:null,
    createUser:async()=>{if(failProfile)throw {code:'permission-denied'};writes++},
    updateUser:async(uid,p)=>{assert.equal(uid,profile.uid);assert(!Object.values(p).includes(undefined));writes++},
  }},
  '@/lib/traffic/client':{track:t=>events.push(t)}, '@/lib/analytics':{analytics:{userRegistered:()=>events.push('signup'),userLoggedIn:()=>events.push('login')}},
  '@/lib/safe-redirect':{}, '@/i18n/site':{}, '@/lib/browser-fingerprint':{getOrGenerateFingerprint:async()=>'anonymous'}
  }
  const {useAuthProvider}=moduleUnderTest('hooks/useAuth',actions,{localStorage:fakeStorage,sessionStorage:fakeStorage,
    navigator:{userAgent:'test'},fetchRegistration:async path=>{assert.equal(path,'/api/registration/check');return Response.json({isAllowed:allowed,suspiciousScore:0})}})
  return {render(){index=0;return useAuthProvider()},cleanup:()=>cleanup(),get calls(){return invocations},events,get writes(){return writes},auth,allowed}
}
for(const [code,reason] of [['auth/popup-blocked','blocked'],['auth/popup-closed-by-user','cancelled'],['auth/network-request-failed','network'],['auth/web-storage-unsupported','storage'],['auth/unauthorized-domain','configuration']]){
  const g=simulate({fail:code});g.render();await new Promise(r=>setImmediate(r))
  const promise=g.render().signInWithGoogle()
  assert.equal(g.calls,1,'popup must open synchronously on the click')
  await assert.rejects(promise,e=>e.reason===reason&&e.phase==='popup'&&!e.message.includes('sensitive'))
  assert.equal(g.render().loading,false);assert.equal(g.render().user,null);assert.equal(g.writes,0)
  g.cleanup()
}
for(const opts of [{existing:true},{allowed:false},{failProfile:true},{failRecord:true},{}]){
  const g=simulate(opts);g.render();await new Promise(r=>setImmediate(r))
  const state=g.render()
  const promise=state.signInWithGoogle()
  assert.equal(g.calls,1)
  assert.equal(g.render().user,null,'no redirect while profile pending')
  await assert.rejects(state.signInWithGoogle(),e=>e.reason==='cancelled')
  if(opts.allowed===false||opts.failProfile){
    await assert.rejects(promise,e=>e.reason===(opts.failProfile?'permissions':'denied'))
    assert.equal(g.render().user,null);assert.equal(g.auth.currentUser,null)
  }else{
    await promise
    assert.equal(g.render().user.uid,profile.uid)
    assert.deepEqual(g.events,opts.existing?['login']:opts.failRecord?['google_record_error','signup']:['signup'])
  }
  assert.equal(g.render().loading,false)
  g.cleanup()
}
const authEvents=parseEvents([{t:'signup_error',props:{method:'google',phase:'popup',reason:'blocked',email:'redacted',message:'private'}},
  {t:'google_login_error',props:{phase:'a token',reason:'secret'}}])
assert.deepEqual(authEvents[0].props,{method:'google',phase:'popup',reason:'blocked'})
assert.deepEqual(authEvents[1].props,{})
assert.equal(aggregateDay('2026-12-16',authEvents.map(e=>({...e,visitor:'test'})),[]).googleIssues['register/popup/blocked'],1)
const flowEvents=[]
let seq=0
const trace=translatorTrace((type,props)=>flowEvents.push({type,props}),()=>500,()=>String(++seq))
for(const step of ['ready','processing','done','download','checking','credits'])trace.sync({step,hasFile:true,mode:'single',model:'premium',target:'cs',auth:'verified'},true,'upload')
assert.deepEqual(flowEvents.filter(x=>x.type==='file_ready').map(x=>x.props.flow),['1','2'])
console.log('Quota reset, manual import attribution, Google popup/profile recovery, telemetry privacy and next-file flow passed')

