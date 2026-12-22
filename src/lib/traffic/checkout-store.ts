import 'server-only'
import {createHash} from 'node:crypto'
import {getAdminDb} from '@/lib/firebase-admin'
import {verifiedReceipt} from '@/lib/credit-purchase'
import {CREDIT_PACKS} from '@/lib/stripe-payment-links'
import {checkoutReport,paymentInfo} from './checkout'
import {deviceOf} from './core'

export const checkoutDocumentId=(id:string)=>'payment-flow-'+createHash('sha256').update(id).digest('hex')
const day=86400000
export async function indexCheckout(id:string,attempt:string,source:string,credits:number,separate:boolean,device:string){
  const checkout=paymentInfo({source,credits,separate,flow:attempt.replaceAll('-','').slice(0,16)})
  if(!checkout)return
  const checkoutAt=new Date()
  // The actual Stripe session stays in the payment ledger.
  await getAdminDb().collection('traffic_events').doc(checkoutDocumentId(id)).create({
    checkout,checkoutAt,device:deviceOf(device),expireAt:new Date(+checkoutAt+31*day)
  }).catch((e:unknown)=>{if((e as {code?:number}).code!==6)throw e})
}

export async function paymentReport(days:number){
  const db=getAdminDb(),since=new Date(Date.now()-days*day)
  const [events,payments,credits]=await Promise.all([
    db.collection('traffic_events').where('checkoutAt','>=',since).select('checkoutAt','props','checkout','device').limit(20001).get(),
    db.collection('payments').where('createdAt','>=',since).select('stripeSessionId','userId','amount','credits','currency','status').get(),
    db.collection('creditTransactions').where('createdAt','>=',since).select('stripeSessionId','userId','amountPaid','credits','currency','type').get()
  ])
  if(events.size>20000)throw Error('shorter_period')
  const tx=new Map(credits.docs.map(doc=>[doc.get('stripeSessionId'),doc.data()]))
  const paid=new Set<string>()
  for(const doc of payments.docs){
    const p=doc.data(),id=p.stripeSessionId
    if(typeof id==='string'&&id.startsWith('cs_live_')&&verifiedReceipt(id,p.userId,p,tx.get(id),CREDIT_PACKS))paid.add(checkoutDocumentId(id))
  }
  return checkoutReport(events.docs.map(doc=>{
    const d=doc.data()
    return {at:d.checkoutAt.toMillis(),props:d.props,checkout:d.checkout,device:d.device,paid:paid.has(doc.id)}
  }))
}
