import 'server-only'
import {getAdminDb} from '@/lib/firebase-admin'
import {stripe} from '@/lib/stripe-server'
import {pragueDay,pragueDayStart,shiftDay} from '@/lib/traffic/core'
import {verifiedReceipt} from '@/lib/credit-purchase'
import {STRIPE_PAYMENT_LINKS} from '@/lib/stripe-payment-links'
import {checkoutDocumentId} from '@/lib/traffic/checkout-store'
import {sampleReport,buildFinance,stripePayment,mobileCheckoutReport,type Data,type FinanceReport,type StripePayment,type Sale} from '@/lib/finance'

type Range = {from:string;to:string}
const validDay=(v:string)=>{
  if(!/^20\d\d-\d\d-\d\d$/.test(v))return false
  const d=new Date(v+'T00:00:00Z')
  return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v
}
export function financeRange(key:string,from:string,to:string,today:string,firstDay:string|null):Range|null{
  if(key==='custom'){
    if(!validDay(from)||!validDay(to)||from>to||to>today||from<shiftDay(to,-92))return null
    return {from,to}
  }
  if(key==='yesterday')return {from:shiftDay(today,-1),to:shiftDay(today,-1)}
  if(key==='month')return {from:today.slice(0,8)+'01',to:today}
  if(!['measured','today','7','30'].includes(key))return null
  let begin=shiftDay(today,key==='today'?0:key==='30'?-29:-6)
  if(key==='measured'&&firstDay&&begin<firstDay)begin=firstDay>today?today:firstDay
  return {from:begin,to:today}
}

// Cache only the normalized method and costs, never the Stripe response.
const settled=new Map<string,{until:number;value:Promise<StripePayment|null>}>()
async function readPayment(id:string,owner:string,cents:number){
  if(!stripe)return null
  const client=stripe
  const cacheKey=id+'|'+owner+'|'+cents
  const cached=settled.get(cacheKey)
  const now=Date.now()
  if(cached&&cached.until>now)return cached.value
  for(const [key,item] of settled)if(item.until<=now)settled.delete(key)
  while(settled.size>=512)settled.delete(settled.keys().next().value!)
  const value=client.checkout.sessions.retrieve(id,{
    expand:['payment_intent.latest_charge.balance_transaction']
  },{timeout:5500,maxNetworkRetries:0})
    .then(s=>stripePayment(s,id,owner,cents)).catch(()=>null)
  settled.set(cacheKey,{until:now+5*60000,value})
  const result=await value
  if(!result?.settlement)settled.delete(cacheKey)
  return result
}
async function calculate(period:string,from:string,to:string,now:number):Promise<FinanceReport|null>{
  const db=getAdminDb()
  const today=pragueDay(new Date(now))
  const usage=db.collection('translation_ai_usage')
  const oldest=await usage.orderBy('createdAt','asc').select('createdAt').limit(1).get()
  const first=oldest.docs[0]?.get('createdAt')?.toDate()
  // The first recorded day can be partial. Start with the first full local day.
  const firstCompleteDay=first?shiftDay(pragueDay(first),1):null
  const range=financeRange(period,from,to,today,firstCompleteDay)
  if(!range)return null
  const days:string[]=[]
  for(let d=range.from;d<=range.to;d=shiftDay(d,1))days.push(d)
  const start=pragueDayStart(range.from),end=new Date(Math.min(+pragueDayStart(shiftDay(range.to,1)),now))
  const read=(name:string,...fields:string[])=>db.collection(name).where('createdAt','>=',start)
    .where('createdAt','<',end).select('createdAt',...fields).limit(30001).get()
  const [costs,jobs,payments,credits]=await Promise.all([
    read('translation_ai_usage','job','file','meter','quality','kind','provider','completed'),
    read('translation_jobs','userId','processingTimeMs','status','creditsCharged','paymentKind'),
    read('payments','stripeSessionId','userId','amount','credits','currency','status'),
    read('creditTransactions','stripeSessionId','userId','amountPaid','credits','currency','type')
  ])
  if([costs,jobs,payments,credits].some(snapshot=>snapshot.size>30000))throw Error('shorter_period')
  const day=(doc:FirebaseFirestore.QueryDocumentSnapshot)=>pragueDay(doc.get('createdAt').toDate())
  const data:Data={
    sales:[],unmatched:[],
    usage:costs.docs.map(doc=>({day:day(doc),provider:doc.get('provider'),quality:doc.get('quality'),
      kind:doc.get('kind'),completed:doc.get('completed'),meter:doc.get('meter')})),
    jobs:jobs.docs.map(doc=>({day:day(doc),kind:doc.get('paymentKind'),status:doc.get('status'),credits:doc.get('creditsCharged')}))
  }
  const ledger=new Map(credits.docs.map(doc=>[doc.get('stripeSessionId'),doc.data()]))
  const pending:Array<{id:string;day:string;owner:string;cents:number;credits:number}>=[]
  const seen=new Set<string>()
  for(const doc of payments.docs){
    const p=doc.data(),id=p.stripeSessionId
    if(p.status!=='completed'||typeof id!=='string'||!id.startsWith('cs_live_')||seen.has(id))continue
    seen.add(id)
    const receipt=verifiedReceipt(id,p.userId,p,ledger.get(id),STRIPE_PAYMENT_LINKS)
    if(!receipt){data.unmatched.push(day(doc));continue}
    pending.push({id,day:day(doc),owner:p.userId,cents:p.amount,credits:receipt.credits})
  }
  // Also surface credit grants without a matching payment in the queried period.
  for(const [id,r] of ledger)if(typeof id==='string'&&id.startsWith('cs_live_')&&!seen.has(id)&&r.type==='credit'){
    data.unmatched.push(pragueDay(r.createdAt.toDate()))
  }
  let next=0
  const salesByCheckout=new Map<string,Sale>()
  const deadline=Date.now()+24000
  async function worker(){
    while(next<pending.length){
      const p=pending[next++]
      const payment=Date.now()<deadline?await readPayment(p.id,p.owner,p.cents):null
      const sale:Sale={day:p.day,owner:p.owner,credits:p.credits,usd:p.cents/100,
        method:payment?.method??'unknown',settlement:payment?.settlement??null}
      data.sales.push(sale)
      salesByCheckout.set(checkoutDocumentId(p.id),sale)
    }
  }
  await Promise.all(Array.from({length:Math.min(pending.length,4)},worker))
  // Only server-created checkout records have a checkout object. Their TTL
  // is 31 days, so use the last 30 complete Prague days plus today at most.
  const measuredFrom=Math.max(+start,+pragueDayStart('2026-12-19'),+pragueDayStart(shiftDay(today,-30)))
  let mobile:FinanceReport['mobile']=null
  if(measuredFrom < +end){
    try {
      const events=await db.collection('traffic_events').where('checkoutAt','>=',new Date(measuredFrom))
        .where('checkoutAt','<',end).select('checkoutAt','device','checkout').limit(20001).get()
      if(events.size>20000)throw Error('shorter_period')
      const phones=events.docs.flatMap(doc=>{
        const checkout=doc.get('checkout')
        if(!checkout || doc.get('device')!=='mobile' || !doc.id.startsWith('payment-flow-'))return []
        return [{at:doc.get('checkoutAt').toMillis(),source:checkout.source,sale:salesByCheckout.get(doc.id)}]
      })
      mobile=mobileCheckoutReport(phones,measuredFrom,+end)
    } catch {console.warn('Mobile checkout metrics unavailable')}
  }
  let samples:FinanceReport['samples']=null
  try{
    const rows=await db.collection('traffic_events').where('sampleAt','>=',start).where('sampleAt','<',end)
      .select('sampleAt','type','visitor','uid').limit(30001).get()
    if(rows.size>30000)throw Error('shorter_period')
    const records=new Map(jobs.docs.map(d=>[d.id,d]))
    const files=costs.docs.flatMap(d=>{
      const file=d.get('file'), job=records.get(d.get('job'))
      if(!file?.config||!file.language||!d.get('completed'))return []
      const at=job?.get('createdAt')?.toMillis()??d.get('createdAt').toMillis()
      return [{...file,at,start:at-(job?.get('processingTimeMs')||0),owner:job?.get('userId')||'',
        sample:file.stage==='sample',quality:d.get('quality'),cost:d.get('meter')?.reportedUsd||0}]
    })
    const times=new Map(payments.docs.map(d=>[d.get('stripeSessionId'),d.get('createdAt').toMillis()]))
    samples=sampleReport(files,rows.docs.map(d=>({at:d.get('sampleAt').toMillis(),type:d.get('type'),
      visitor:d.get('visitor'),uid:d.get('uid')})),pending.map(p=>({owner:p.owner,at:times.get(p.id)!,cents:p.cents})),+end)
  }catch{console.warn('Preview metrics unavailable')}
  return {samples,mobile,...buildFinance(data,days,firstCompleteDay),...range,today,asOf:now,firstCompleteDay,
    latestUsage:costs.docs.length?Math.max(...costs.docs.map(d=>d.get('createdAt').toMillis())):null}
}

const reports=new Map<string,{until:number;value:Promise<FinanceReport|null>}>()
export async function financeReport(period:string,from:string,to:string){
  const now=Date.now(),today=pragueDay(new Date(now))
  if(period!=='measured'&&!financeRange(period,from,to,today,null))return null
  const key=period==='custom'?[today,from,to].join('/'):[today,period].join('/')
  const cached=reports.get(key)
  if(cached&&cached.until>now)return cached.value
  for(const [id,r] of reports)if(r.until<=now)reports.delete(id)
  if(reports.size>=50)reports.delete(reports.keys().next().value!)
  const value=calculate(period,from,to,now).catch(e=>{reports.delete(key);throw e})
  reports.set(key,{until:now+60000,value})
  return value
}
