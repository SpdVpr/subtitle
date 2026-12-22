// A random first-party flow connects browser milestones, never proves payment.
export const exitReasons = ['exit_price','exit_method','exit_loading','exit_declined','exit_later','exit_other'] as const
export type ExitReason = typeof exitReasons[number]
export const steps=['intent','created','retry','popup','redirect','departed','unload_back','cancel','return','confirmed','pending','error','fallback','file','exit_view',...exitReasons] as const
export type CheckoutStep=typeof steps[number]
export type CheckoutInfo={flow:string;source:string;credits:number;separate:boolean}
const sources=['store','translator','next-file','batch']
export function paymentInfo(value:unknown):CheckoutInfo|null{
  const v=value as CheckoutInfo
  if(!v||typeof v.flow!=='string'||!/^[a-f0-9]{16}$/.test(v.flow)||!sources.includes(v.source)
    ||typeof v.separate!=='boolean'||!Number.isSafeInteger(v.credits)||v.credits<=0||v.credits>100000)return null
  return {flow:v.flow,credits:v.credits,source:v.source,separate:v.separate}
}
export function checkoutMarker(value:string|null,uid:string,now=Date.now()){
  try{
    const v=JSON.parse(value||'null')
    if(!uid||v?.uid!==uid||!Number.isSafeInteger(v.at)||v.at>now||now-v.at>86400000)return null
    return paymentInfo(v)
  }catch{return null}
}
export function stripeDestination(value:unknown){
  if(typeof value!=='string')return false
  try{
    const url=new URL(value)
    return url.origin==='https://checkout.stripe.com'&&!url.username&&!url.password
  }catch{return false}
}
type StageRow={at:number;device?:string;props?:Record<string,unknown>;checkout?:CheckoutInfo;paid?:boolean}
export function checkoutReport(rows:StageRow[]){
  const flows=new Map<string,{device:string;source:string;paid:boolean;seen:Set<string>;reason?:ExitReason}>()
  for(const r of rows.sort((a,b)=>a.at-b.at)){
    const info=paymentInfo(r.checkout||r.props)
    const stage = r.props?.stage as CheckoutStep
    if (!info || (!r.checkout && !steps.includes(stage))) continue
    const step = r.checkout ? 'session' : stage
    const device=r.device&&['mobile','desktop','tablet'].includes(r.device)?r.device:'unknown'
    const flow=flows.get(info.flow)??{source:info.source,device,paid:false,seen:new Set<string>(),reason:undefined}
    if(step==='session'){flow.device=device;flow.source=info.source;flow.paid=r.paid===true}
    if (step !== 'session' && !flow.reason) flow.reason = exitReasons.find(reason => reason === step)
    flow.seen.add(step)
    flows.set(info.flow,flow)
  }
  const metrics=(all=[...flows.values()])=>{
    const counted=(s:string)=>all.filter(x=>x.seen.has(s)).length
    // Feedback describes an abandoned checkout only when the server created
    // it and no verified payment has subsequently arrived for this flow.
    const surveyed = all.filter(x => !x.paid && x.seen.has('session') && x.seen.has('exit_view') &&
      (x.seen.has('unload_back') || x.seen.has('cancel')))
    const reasons = Object.fromEntries(exitReasons.map(reason => [reason, surveyed.filter(x => x.reason === reason).length]))
    return {surveyed:surveyed.length, reasons, intent:counted('intent'),created:counted('session'),received:counted('created'),redirect:counted('redirect'),
      left:counted('departed'),back:counted('unload_back'),cancel:counted('cancel'),returned:counted('return'),
      retry:counted('retry'),popup:counted('popup'),fallback:counted('fallback'),errors:counted('error'),
      pending:counted('pending'),confirmed:counted('confirmed'),files:counted('file'),paid:all.filter(v=>v.paid).length}
  }
  return {total:metrics(),devices:['mobile','desktop','tablet','unknown'].map(device=>({device,...metrics([...flows.values()].filter(x=>x.device===device))})),
    sources:sources.map(source=>({source,...metrics([...flows.values()].filter(x=>x.source===source))}))}
}
export type CheckoutReport=ReturnType<typeof checkoutReport>
