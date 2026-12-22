// No credentials or external services. Use node --experimental-strip-types --no-warnings scripts/test-finance.mjs
import assert from 'node:assert/strict'
import ts from 'typescript'
import {readFileSync} from 'node:fs'
import * as finance from '../src/lib/finance.ts'
import * as money from '../src/lib/credit-purchase.ts'
import * as packs from '../src/lib/stripe-payment-links.ts'
import * as core from '../src/lib/traffic/core.ts'

const {buildFinance,resultFor,stripePayment,stripeSettlement,mobileCheckoutReport,mobileCheckoutChange}=finance
const id='cs_live_fixture_finance'.replace('fixture_','fixture')
const owner='synthetic-account'
function example(total=500,fee=1240,fx=22.8923){
 const amount=Math.round(total*fx)
 return {id,livemode:true,client_reference_id:owner,currency:'usd',amount_total:total,payment_status:'paid',
   payment_intent:{latest_charge:{amount:total,paid:true,disputed:false,amount_refunded:0,currency:'usd',
    balance_transaction:{amount,net:amount-fee,fee,currency:'czk',exchange_rate:fx}}}}
}
const sample=example()
sample.payment_intent.latest_charge.payment_method_details={type:'card',card:{wallet:{type:'google_pay'}}}
const fee=stripeSettlement(sample,id,owner,500)
assert.equal(fee.feeCzk,12.4)
assert(Math.abs(fee.fee-12.40/22.8923)<1e-10)
assert.equal(stripeSettlement(sample,id,owner,5),null)
assert.equal(stripeSettlement(sample,id,'another',500),null)
for(const field of [{livemode:false},{amount_total:50},{payment_status:'unpaid'},{payment_intent:null}])
 assert.equal(stripeSettlement({...sample,...field},id,owner,500),null)
for(const field of [{disputed:true},{paid:false},{amount_refunded:600},{balance_transaction:null},{currency:'eur'}]){
 const s=example()
 Object.assign(s.payment_intent.latest_charge,field)
 assert.equal(stripeSettlement(s,id,owner,500),null)
}
for(const field of [{currency:'jpy'},{exchange_rate:null},{fee:-1},{net:0},{exchange_rate:1}]){
 const s=example()
 Object.assign(s.payment_intent.latest_charge.balance_transaction,field)
 assert.equal(stripeSettlement(s,id,owner,500),null)
}
const usd=example(500,49,1)
usd.payment_intent.latest_charge.balance_transaction.currency='usd'
usd.payment_intent.latest_charge.amount_refunded=120
assert.deepEqual(stripeSettlement(usd,id,owner,500),{fee:.49,refunded:1.2,converted:false,feeCzk:0})
assert.equal(stripePayment(sample,id,'another',500),null)
for(const [details,method] of [
  [{type:'card',card:{wallet:{type:'google_pay'}}},'google_pay'],
  [{type:'card',card:{wallet:{type:'apple_pay'}}},'apple_pay'],
  [{type:'link'},'link'],
  [{type:'card',card:{wallet:{type:'link'}}},'link'],
  [{type:'card',card:{wallet:null}},'card'],
  [{type:'card',card:{wallet:{type:'samsung_pay'}}},'other'],
  [{type:'ideal'},'other'],[{type:'card'},'unknown'],[null,'unknown']
]){
  const s=example()
  s.payment_method_types=['card','link']
  s.payment_intent.latest_charge.payment_method_details=details
  assert.equal(stripePayment(s,id,owner,500).method,method)
  s.payment_intent.latest_charge.balance_transaction=null
  assert.deepEqual(stripePayment(s,id,owner,500),{method,settlement:null})
}
assert.equal(resultFor(0,0,0,1.3).margin,null)
assert.equal(resultFor(0,0,0,1.3).result,-1.3)
assert.equal(resultFor(10,10,.5,.5).margin,null)
assert.equal(resultFor(5,1,1,1,1).margin,25)
assert.equal(resultFor(5,6,0,0),null)
assert.equal(resultFor(5,0,-1,0),null)
const days=['2026-12-15','2026-12-16']
const day=days[0]
const meter={calls:2,reported:2,reportedUsd:0.000059,estimated:0,estimatedUsd:0,unknown:0,models:['google/gemini-3.8-flash']}
const free={day,kind:'free',quality:'standard',completed:true,meter}
const sale={owner,day,usd:5,credits:500,settlement:fee}
const data={sales:[sale,{...sale,usd:10,credits:1200}],usage:[free,{...free,quality:'premium',kind:'credits',completed:false,meter:{...meter,reportedUsd:1}}],
 jobs:[{day,status:'completed',kind:'free',credits:0}],unmatched:[]}
const report=buildFinance(data,days,day)
const paid={...sale,method:'google_pay'}
const mixed=buildFinance({...data,sales:[paid,{...sale,method:'link',day:days[1]}, {...sale,settlement:null}]},days,day)
assert.equal(mixed.total.methods.find(r=>r.method==='unknown').orders,1)
assert.equal(mixed.daily[0].methods.find(r=>r.method==='google_pay').revenue,5)
assert.equal(mixed.daily[0].methods.find(r=>r.method==='link').orders,0)
assert.equal(mixed.total.methods.reduce((n,r)=>n+r.revenue,0),mixed.total.revenue)
assert.equal(mixed.total.methods.reduce((n,r)=>n+r.orders,0),mixed.total.orders)
const change=mobileCheckoutChange
const phones=mobileCheckoutReport([
  {at:change-1,source:'translator'},{at:change,source:'translator',sale:paid},
  {at:change+1,source:'store'},{at:change+3600000,source:'store'},
  {at:Date.parse('2026-12-21T12:33:20.869Z'),source:'store'},
  {at:Date.parse('2026-12-21T13:00:16.761Z'),source:'store'}
],change-3600000,change+3600000)
assert.deepEqual([phones.before.opened,phones.before.paid,phones.after.opened,phones.after.paid],[1,0,2,1])
assert.equal(phones.excluded,2)
assert.equal(phones.after.methods.find(r=>r.method==='google_pay').orders,1)
assert.equal(mobileCheckoutReport([],change,change+1).before,null)
assert.equal(mobileCheckoutReport([],change-1,change).after,null)
assert(!JSON.stringify(phones).includes(owner))
assert.equal(report.total.buyers,1)
assert.equal(report.total.orders,2)
assert.equal(report.total.sold,1700)
assert.equal(report.total.free,meter.reportedUsd)
assert.equal(report.total.premium,1)
assert.equal(report.total.failed,1)
assert.equal(report.total.reported,4)
assert.equal(report.total.ai,1.000059)
assert.equal(report.daily[1].totals.margin,null)
assert.equal(report.daily[1].totals.result,0)
assert.equal(report.total.totals.result,15-2*fee.fee-1.000059)
assert(!JSON.stringify(report).includes(owner))
assert.equal(buildFinance(data,days,null).total.totals,null)
assert.equal(buildFinance(data,days,days[1]).total.totals,null)
assert.equal(buildFinance({...data,sales:[{...sale,settlement:null}]},days,day).total.totals,null)
assert.equal(buildFinance({...data,unmatched:[day]},days,day).total.totals,null)
assert.equal(buildFinance({...data,usage:[]},days,day).total.totals,null)
assert.equal(buildFinance({...data,usage:[{...free,provider:'gemini'}]},days,day).total.totals,null)
const partial={...free,meter:{...meter,calls:4,estimated:1,estimatedUsd:24,unknown:1}}
const part=buildFinance({...data,usage:[partial]},days,day).total
assert.equal(part.ai,0.000059)
assert.equal(part.totals,null)
assert.equal(part.estimate,24)
assert.equal(part.unknown,1)
console.log('Real costs, incomplete coverage, cents, refunds, FX, zero sales and aggregate privacy passed.')

const at=Date.now()-3*86400000
const today=core.pragueDay(),recordDay=core.pragueDay(new Date(at))
const date=t=>({toMillis:()=>t,toDate:()=>new Date(t)})
const rows={
 traffic_events:[],
 payments:[{createdAt:date(at),userId:owner,amount:500,credits:500,currency:'usd',status:'completed',stripeSessionId:id}],
 creditTransactions:[{createdAt:date(at),userId:owner,amountPaid:500,credits:500,currency:'usd',type:'credit',stripeSessionId:id}],
 translation_ai_usage:[{createdAt:date(at-2*86400000),...free},{createdAt:date(at),...free}],
 translation_jobs:[{createdAt:date(at),status:'completed',paymentKind:'free',creditsCharged:0}]
}
let reads=0,requests=0
const db={collection(name){
 reads++
 let list=[...rows[name]]
 const q={orderBy(){return q},where(field,op,bound){list=list.filter(r=>r[field]&&(op==='>='?+r[field].toDate()>=+bound:+r[field].toDate()<+bound));return q},
 select(){return q},limit(n){list=list.slice(0,n);return q},get:async()=>({size:list.length,docs:list.map(r=>({id:r.id,data:()=>r,get:f=>r[f]}))})}
 return q
}}
const deps={'server-only':{},'@/lib/traffic/checkout-store':{checkoutDocumentId:id=>'payment-flow-'+id},
  '@/lib/firebase-admin':{getAdminDb:()=>db},'@/lib/stripe-server':{stripe:{checkout:{sessions:{retrieve:async key=>{
 assert.equal(key,id);requests++;return sample
}}}}},'@/lib/traffic/core':core,'@/lib/credit-purchase':money,'@/lib/stripe-payment-links':packs,'@/lib/finance':finance}
function load(file){
 const code=ts.transpileModule(readFileSync('src/'+file+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 const out={}
 new Function('exports','require',code)(out,k=>{assert(Object.hasOwn(deps,k));return deps[k]})
 return out
}
const service=deps['@/lib/finance-server']=load('lib/finance-server')
const range=(key,from='',to='')=>service.financeRange(key,from,to,'2026-12-19','2026-12-15')
assert.deepEqual(range('measured'),{from:'2026-12-15',to:'2026-12-19'})
assert.deepEqual(range('7'),{from:'2026-12-13',to:'2026-12-19'})
assert.deepEqual(range('month'),{from:'2026-12-01',to:'2026-12-19'})
assert.deepEqual(range('yesterday'),{from:'2026-12-18',to:'2026-12-18'})
for(const dates of [['2026-02-31','2026-12-19'],['2026-12-18','2026-12-17'],['',''],['2026-12-18','2026-12-20'],['2026-01-01','2026-12-15']])assert.equal(range('custom',...dates),null)
assert.equal(+core.pragueDayStart('2026-03-30')-core.pragueDayStart('2026-03-29'),23*3600000)
assert.equal(+core.pragueDayStart('2026-10-26')-core.pragueDayStart('2026-10-25'),25*3600000)
let admin=false
deps['@/lib/admin-auth-server']={requireAdmin:async()=>admin?{ctx:{}}:{response:new Response(null,{status:401})}}
const api=load('app/api/admin/finance/route')
const request=query=>api.GET({nextUrl:new URL('https://example.test/api/admin/finance?'+query)})
assert.equal((await request('period=measured')).status,401)
assert.equal(reads,0)
admin=true
assert.equal((await request('period=custom&from=x')).status,400)
const url='period=custom&from='+recordDay+'&to='+today
const results=await Promise.all([request(url),request(url)])
assert.equal(requests,1)
assert.equal(results[0].status,200)
assert.match(results[0].headers.get('cache-control'),/no-store/)
const actual=await results[0].json()
assert.equal(actual.total.revenue,5)
assert.equal(actual.total.methods.find(row=>row.method==='google_pay').orders,1)
assert.equal(actual.total.fee,fee.fee)
assert.equal(actual.total.totals.result,5-fee.fee-meter.reportedUsd)
assert(!JSON.stringify(actual).includes(id))
assert(!JSON.stringify(actual).includes(owner))
const mobileAt=Date.parse('2026-12-21T14:00:00Z')
rows.traffic_events=[
 {id:'payment-flow-'+id,checkoutAt:date(mobileAt),checkout:{source:'translator'},device:'mobile'},
 {id:'other',checkoutAt:date(mobileAt),props:{stage:'confirmed'},device:'mobile'},
 {id:'payment-flow-other',checkoutAt:date(mobileAt),checkout:{source:'store'},device:'desktop'},
]
for(const name of ['payments','creditTransactions'])rows[name][0].createdAt=date(mobileAt+5000)
const realNow=Date.now
try{
 Date.now=()=>mobileAt+60000
 const mobileService=load('lib/finance-server')
 const test=await mobileService.financeReport('today','','')
 assert.equal(test.mobile.after.opened,1)
 assert.equal(test.mobile.after.paid,1)
 assert.equal(test.mobile.after.methods.find(r=>r.method==='google_pay').orders,1)
 assert.equal(test.mobile.before.paid,0)
 assert(!JSON.stringify(test).includes(owner))
 assert(!JSON.stringify(test).includes(id))
}finally{Date.now=realNow}
console.log('Admin-only routing, verified sales, shared lookups, 93-day bound, Prague dates and changing offsets passed.')

import * as React from 'react'
import * as jsx from 'react/jsx-runtime'
import {renderToStaticMarkup} from 'react-dom/server'
const panel=readFileSync('src/components/admin/finance-panel.tsx','utf8')
const built=ts.transpileModule(panel+'\nexport {Dashboard,csv,CostCalculation}',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText
const parts={}
let extra=''
const componentDeps={'react/jsx-runtime':jsx,'react':{...React,useState:v=>React.useState(v===''?extra:v)},
 'lucide-react':{ArrowDownToLine:()=>null,Loader2:()=>null,RefreshCw:()=>null},
 '@/lib/finance':finance,'@/lib/admin-fetch':{},'@/components/ui/button':{Button:'button'}}
new Function('exports','require',built)(parts,k=>{assert(Object.hasOwn(componentDeps,k));return componentDeps[k]})
const render=report=>renderToStaticMarkup(React.createElement(parts.Dashboard,{report})).replaceAll('\u00a0',' ')
const summary=render(actual)
const methods=render({...actual,mobile:phones})
for(const word of ['Google Pay','Apple Pay','Link','Karta přímo','Před úpravou','Po úpravě','Zaplaceno 1 z 2'])assert(methods.includes(word),word)
assert(!render({...actual,mobile:mobileCheckoutReport([],change,change+1)}).includes('NaN'))
for(const text of ['Denní data CSV','5,00 USD','Zisk po AI a Stripe','Marže po AI a Stripe','12,40 Kč','4,46 USD','Vercel AI Gateway'])assert(summary.includes(text),text)
assert(!summary.includes('NaN'))
const missing=render({...actual,...finance.buildFinance(data,days,days[1])})
assert(missing.includes('Neúplná data'))
assert(missing.includes('Čeká na úplné podklady'))
extra='1,20'
assert(render(actual).includes('Po dalších nákladech 3,26 USD'))
extra='-12'
assert(render(actual).includes('Zadejte nezápornou částku'))
const oldUrl=URL.createObjectURL
let exported
const link={click(){}}
try{
 globalThis.document={createElement:()=>link}
 URL.createObjectURL=b=>{exported=b;return 'blob:test'}
 const original=globalThis.setTimeout
 try{globalThis.setTimeout=()=>0;parts.csv(actual)}finally{globalThis.setTimeout=original}
 const rows=(await exported.text()).split('\r\n')
 assert.equal(rows.length,actual.daily.length+1)
 const google=rows[0].split(';').indexOf('Google Pay nákupy')
 assert.ok(google>0)
 assert.deepEqual(rows[1].split(';').slice(google,google+2),['1','5,000000'])
 assert(rows.every(row=>row.split(';').length===rows[0].split(';').length))
 assert(rows[1].includes(';5,000000;'))
 assert(!rows.join().includes('synthetic'))
 assert(link.download.endsWith('.csv'))
}finally{URL.createObjectURL=oldUrl;delete globalThis.document}
console.log('Finance component, incomplete state, comma decimals, negative expenses and CSV export passed.')

const sampleRows=[0,5,49].map((h,i)=>({owner:'qa-'+i,at:h*3600000,start:h*3600000-1,
 cost:.01,language:'same-track',config:'same-request',imported:true,quality:'standard',reused:false,sample:true}))
const opening=finance.sampleReport([
 ...sampleRows,
 {...sampleRows[0],at:200,start:100,sample:false,config:'full',reused:true},
 {...sampleRows[0],at:300,start:200,owner:'qa-3',imported:false}
],[
 {visitor:'a',at:10,type:'sample_invite'},{visitor:'a',at:30,type:'signup'},
 {visitor:'b',at:10,type:'signup'},{visitor:'b',at:30,type:'sample_invite'},
 {visitor:'a',at:40,type:'sample_download'},{visitor:'a',at:41,type:'sample_download'}
],[{owner:'qa-0',at:40,cents:500},{owner:'qa-1',at:10,cents:1000}],8*86400000)
assert.equal(opening.registered,1)
assert.equal(opening.invited,2)
assert.equal(opening.accounts,4)
assert.equal(opening.buyers,1)
assert.equal(opening.gross,5)
assert.equal(opening.matured,3)
assert.equal(opening.weekBuyers,1)
assert.equal(opening.finished,1)
assert.equal(opening.hits,1)
assert.equal(opening.potential,.01)
assert.equal(opening.repeats,4)
assert.equal(opening.downloads,1)
assert(!JSON.stringify(opening).includes('qa-'))
console.log('Sample economics, cohorts, anonymous aggregation and 48-hour repeat tests passed')
