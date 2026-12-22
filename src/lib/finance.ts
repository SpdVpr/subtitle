// All amounts are USD except the explicitly named CZK totals. Keep the
// per-request precision until the UI renders a total. A missing fee is never zero.
export const paymentMethods = ['google_pay', 'apple_pay', 'link', 'card', 'other', 'unknown'] as const
export type PaymentMethod = typeof paymentMethods[number]
export type Sale = {day:string; usd:number; credits:number; owner:string; settlement:Settlement|null; method?:PaymentMethod}
export type Settlement = {fee:number; refunded:number; feeCzk:number; converted:boolean}
export type Usage = {
  day:string; kind:string; quality:string; provider?:string; completed:boolean
  meter:{calls:number;reported:number;reportedUsd:number;estimated:number;estimatedUsd:number;unknown:number;models:string[]}
}
export type Job = {day:string;credits:number;kind:string;status:string}
export type Reason='before'|'unpriced'|'missing'|'stripe'|'unmatched'

type Charge = {
  paid:boolean; disputed:boolean; amount:number; currency:string; amount_refunded:number
  payment_method_details?: {type?:string; card?:{wallet?:{type?:string}|null}} | null
  balance_transaction?:{currency:string;amount:number;fee:number;net:number;exchange_rate:number}
}

// Use the successful charge, never the payment methods offered at checkout.
function paidWith(details: Charge['payment_method_details']): PaymentMethod {
  if (!details?.type) return 'unknown'
  if (details.type === 'link') return 'link'
  if (details.type !== 'card') return 'other'
  if (!details.card) return 'unknown'
  const wallet = details.card.wallet
  if (wallet == null) return 'card'
  if (!wallet.type) return 'unknown'
  if (wallet.type === 'google_pay' || wallet.type === 'apple_pay' || wallet.type === 'link') return wallet.type
  return 'other'
}

export type StripePayment = {method:PaymentMethod; settlement:Settlement|null}
export function stripePayment(session:unknown,id:string,owner:string,cents:number):StripePayment|null{
  const s=session as {id:string;client_reference_id:string;payment_status:string;currency:string;amount_total:number;livemode:boolean
    payment_intent?:{latest_charge?:Charge}}
  const charge=s?.payment_intent?.latest_charge
  if(!id.startsWith('cs_live_')||s?.id!==id||!s.livemode||s.client_reference_id!==owner||
    s.payment_status!=='paid'||s.currency!=='usd'||s.amount_total!==cents||
    !charge?.paid||charge.disputed||charge.currency!=='usd'||charge.amount!==cents)return null
  return {method:paidWith(charge.payment_method_details),settlement:chargeSettlement(charge,cents)}
}

export function stripeSettlement(session:unknown,id:string,owner:string,cents:number):Settlement|null{
  return stripePayment(session,id,owner,cents)?.settlement ?? null
}

function chargeSettlement(charge:Charge,cents:number):Settlement|null{
  const balance=charge.balance_transaction
  if(!Number.isSafeInteger(charge.amount_refunded)||charge.amount_refunded<0||charge.amount_refunded>cents||
    !balance||!Number.isSafeInteger(balance.fee)||balance.fee<0||balance.amount-balance.fee!==balance.net)return null
  const refunded=charge.amount_refunded/100
  if(balance.currency==='usd'&&balance.amount===cents)return {fee:balance.fee/100,refunded,converted:false,feeCzk:0}
  const rate=balance.exchange_rate
  if(balance.currency!=='czk'||!Number.isFinite(rate)||rate<=0||Math.abs(cents*rate-balance.amount)>1)return null
  return {fee:balance.fee/100/rate,refunded,converted:true,feeCzk:balance.fee/100}
}
const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0
const validCount=(v:unknown):v is number=>positive(v)&&Number.isSafeInteger(v)

export function resultFor(gross:number,refunds:number,fees:number,ai:number,other=0){
  if(![gross,refunds,fees,ai,other].every(positive)||refunds>gross)return null
  const sales=gross-refunds
  const result=sales-fees-ai-other
  return {result,margin:sales>0?100*result/sales:null,net:sales-fees}
}

export type Data = {sales:Sale[];usage:Usage[];jobs:Job[];unmatched:string[]}

function methodTotals(sales:Sale[]) {
  return paymentMethods.map(method => {
    const paid = sales.filter(sale => (sale.method ?? 'unknown') === method)
    return {method, orders:paid.length, revenue:paid.reduce((sum, sale) => sum + sale.usd, 0)}
  })
}

// Production alias switched to the phone checkout without Link at this instant.
export const mobileCheckoutChange = Date.parse('2026-12-21T12:59:45.460Z')
// These two unpaid store checkouts were opened to verify the wallet UI.
const storeChecks = new Set([Date.parse('2026-12-21T12:33:20.869Z'), Date.parse('2026-12-21T13:00:16.761Z')])
type PhoneCheckout = {at:number; source:string; sale?:Sale}
export function mobileCheckoutReport(rows:PhoneCheckout[], start:number, end:number) {
  const inRange = rows.filter(row => row.at >= start && row.at < end)
  const eligible = inRange.filter(row => !(row.source === 'store' && !row.sale && storeChecks.has(row.at)))
  function summarize(from:number, until:number) {
    if (from >= until) return null
    const opened = eligible.filter(row => row.at >= from && row.at < until)
    const paid = opened.flatMap(row => row.sale ? [row.sale] : [])
    return {opened:opened.length, paid:paid.length, methods:methodTotals(paid)}
  }
  return {
    start, end, change:mobileCheckoutChange, excluded:inRange.length-eligible.length,
    before:summarize(start, Math.min(end, mobileCheckoutChange)),
    after:summarize(Math.max(start, mobileCheckoutChange), end),
  }
}

function aggregate(data:Data,before:boolean){
  let revenue=0,fee=0,feeCzk=0,converted=0,refunds=0,sold=0,missingFees=0
  for(const s of data.sales){
    revenue+=s.usd
    sold+=s.credits
    if(!s.settlement){missingFees++;continue}
    fee+=s.settlement.fee
    if(s.settlement.converted)converted++
    feeCzk+=s.settlement.feeCzk
    refunds+=s.settlement.refunded
  }
  let ai=0,reported=0,estimatedCount=0,estimate=0,unknown=0,unclassified=0,standard=0,premium=0,editor=0
  let free=0,paid=0,other=0,failed=0,completed=0
  for(const row of data.usage){
    const m=row.meter
    if(!m||!validCount(m.calls)||!validCount(m.reported)||!positive(m.reportedUsd)||
       !validCount(m.estimated)||!positive(m.estimatedUsd)||!validCount(m.unknown)||
       m.calls!==m.reported+m.estimated+m.unknown||m.calls===0||(m.reported===0&&m.reportedUsd!==0)){
      unclassified++
      continue
    }
    // Existing records used only Gateway for model identifiers containing a namespace.
    // The direct Gemini path never provided a billed USD cost.
    const gateway=row.provider==='gateway'||(!row.provider&&m.models?.length&&m.models.every(model=>model.startsWith('google/')))
    if(!gateway){unclassified++;continue}
    ai+=m.reportedUsd
    reported+=m.reported
    estimatedCount+=m.estimated
    estimate+=m.estimatedUsd
    unknown+=m.unknown
    if(row.quality==='premium')premium+=m.reportedUsd
    else if(row.quality==='standard')standard+=m.reportedUsd
    else editor+=m.reportedUsd
    if(row.kind==='free')free+=m.reportedUsd
    else if(row.kind==='credits')paid+=m.reportedUsd
    else other+=m.reportedUsd
    if(!row.completed)failed+=m.reportedUsd
    else completed++
  }
  const done=data.jobs.filter(j=>j.status==='completed')
  const paidJobs=done.filter(j=>j.kind==='credits')
  const spent=paidJobs.reduce((a,j)=>a+(positive(j.credits)?j.credits:0),0)
  const missingJobs=Math.max(0,done.length-completed)
  const gaps:Reason[]=[]
  if(before)gaps.push('before')
  if(unknown||estimatedCount||unclassified)gaps.push('unpriced')
  if(missingJobs)gaps.push('missing')
  if(missingFees)gaps.push('stripe')
  if(data.unmatched.length)gaps.push('unmatched')
  const orders=data.sales.length
  const totals=gaps.length?null:resultFor(revenue,refunds,fee,ai)
  return {revenue,fee,feeCzk,converted,refunds,missingFees,sold,spent,orders,methods:methodTotals(data.sales),buyers:new Set(data.sales.map(s=>s.owner)).size,
    orderValue:orders?revenue/orders:null,unmatched:data.unmatched.length,ai,reported,estimatedCount,estimate,unknown,unclassified,
    operations:data.usage.length,standard,premium,editor,free,paid,other,failed,missingJobs,
    files:done.length,paidFiles:paidJobs.length,freeFiles:done.filter(j=>j.kind==='free').length,
    afterAI:gaps.some(r=>r!=='stripe')?null:resultFor(revenue,0,0,ai),
    totals,gaps}
}
export function buildFinance(data:Data,days:string[],firstCompleteDay:string|null){
  const before=(day:string)=>!firstCompleteDay||day<firstCompleteDay
  const daily=days.map(day=>{
    const row=aggregate({sales:data.sales.filter(s=>s.day===day),jobs:data.jobs.filter(j=>j.day===day),
      usage:data.usage.filter(r=>r.day===day),unmatched:data.unmatched.filter(d=>d===day)},before(day))
    return {day,revenue:row.revenue,orders:row.orders,methods:row.methods,fee:row.missingFees?null:row.fee,refunds:row.missingFees?null:row.refunds,
      ai:row.ai,reported:row.reported,gaps:row.gaps,totals:row.totals,files:row.files,paidFiles:row.paidFiles}
  })
  return {daily,total:aggregate(data,days.some(before))}
}
type FileCost={at:number;start:number;owner:string;cost:number;sample:boolean;language:string;config:string;imported:boolean;reused:boolean;quality:string}
type SampleEvent={at:number;type:string;visitor:string;uid?:string;device?:string}
export function sampleReport(files:FileCost[],events:SampleEvent[],receipts:{owner:string;at:number;cents:number}[],end:number){
  const first=new Map<string,FileCost>(), cache=new Map<string,number>(),seen=new Set<string>()
  let repeats=0,hits=0,potential=0,spend=0,finished=0,premium=0
  for(const f of [...files].sort((a,b)=>a.at-b.at)){
    if(seen.has(f.language))repeats++
    seen.add(f.language)
    if(f.imported){
      const prior=cache.get(f.config)
      if(prior===undefined || f.start>=prior+48*3600000)cache.set(f.config,f.at)
      else if(f.start>=prior){hits++;potential+=f.cost}
    }
    if(f.sample){
      spend+=f.cost
      if(f.quality==='premium')premium++
      if(f.owner&&!first.has(f.owner))first.set(f.owner,f)
    }
    if(f.reused)finished++
  }
  const eligible=(owner:string,at:number)=>{const a=first.get(owner);return a&&at>=a.at? a:undefined}
  const paid=receipts.filter(s=>eligible(s.owner,s.at))
  const buyers=new Set(paid.map(s=>s.owner)).size
  const week=7*86400000
  const matured=[...first.values()].filter(f=>end-f.at>=week)
  const weekBuyers=new Set(paid.filter(s=>{
    const f=first.get(s.owner)!
    return end-f.at>=week && s.at-f.at<week
  }).map(s=>s.owner)).size
  const viewers=(k:string)=>new Set(events.filter(e=>e.type===k).map(e=>e.uid||e.visitor).filter(Boolean)).size
  const invited=new Map<string,number>()
  for(const e of events)if(e.type==='sample_invite'&&e.visitor)invited.set(e.visitor,Math.min(e.at,invited.get(e.visitor)??Infinity))
  const registered=new Set(events.filter(e=>e.type==='signup'&&e.at>=(invited.get(e.visitor)??Infinity)).map(e=>e.visitor)).size
  return {files:files.length,repeats,hits,potential,spend,finished,premium,accounts:first.size,buyers,
    gross:paid.reduce((s,p)=>s+p.cents/100,0),matured:matured.length,weekBuyers,
    invited:invited.size,registered,downloads:viewers('sample_download'),offers:viewers('sample_offer'),
    checkout:viewers('sample_checkout'),returns:viewers('sample_return'),full:viewers('sample_full')}
}

export type FinanceReport=ReturnType<typeof buildFinance>&{
  mobile?: ReturnType<typeof mobileCheckoutReport>|null
  samples?: ReturnType<typeof sampleReport>|null
  from:string;to:string;firstCompleteDay:string|null;asOf:number;today:string;latestUsage:number|null
}
