import { createHmac, createHash } from 'node:crypto'
import { getAdminDb } from '@/lib/firebase-admin'
import { finderId, finderReport, parseFinder, MIN_SHOW, type FinderRow, type FinderSale } from './finder'
import { verifiedReceipt } from '@/lib/credit-purchase'
import { STRIPE_PAYMENT_LINKS } from '@/lib/stripe-payment-links'

const lifetime = 14 * 86400000
const receiptKey = (id: string) => 'find-sale-' + createHash('sha256').update(id).digest('hex')

// These sparse rows share the existing expiry policy only. No ts, day, uid,
// visitor, page URL, IP, location, user agent or free text in a search record.
export async function saveSearchMetric(raw: Record<string,unknown>, now = Date.now()) {
  const event = parseFinder(raw)
  if (!event) return
  const db = getAdminDb()
  const collection = db.collection('traffic_events')
  const ref = collection.doc('find-'+event.id)
  const expireAt = new Date(now + lifetime)
  const salt = process.env.ANALYTICS_SALT || process.env.FIREBASE_ADMIN_PRIVATE_KEY
  await db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data() || {}
    const first = event.stage === 'search'
    if (first ? current.searchAt : current[event.stage]) return
    const fields: Record<string,unknown> = { ...event.flags, expireAt }
    if (first) fields.searchAt = new Date(now)
    // Count at most once per search, even if a title, selection and query match.
    const dictionary = new Map<string,string>()
    for(const [field,text] of Object.entries(event.labels)) {
      if (!salt || !text || (field==='chosen' && event.stage==='external' && current.imported)) continue
      const hash = createHmac('sha256',salt).update('finder.v1:'+text).digest('hex')
      fields[field] = hash
      if (![current.phrase,current.title,current.suggestion,current.chosen].includes(hash)) dictionary.set(hash,text)
    }
    const keys = [...dictionary.keys()]
    if (keys.length) {
      const counters = await tx.getAll(...keys.map(k=>collection.doc('term-'+k)))
      for (const [i,doc] of counters.entries()) {
        const n = Number(doc.get('n') || 0) + 1
        tx.set(doc.ref,{ n, expireAt, ...(n>=MIN_SHOW ? {label:dictionary.get(keys[i])} : {}) })
      }
    }
    tx.set(ref,fields,{merge:true})
  })
}

// The Stripe request itself carries no search information. Join the reference
// only to a successful, independently verified live payment in the report.
export async function linkSearchCheckout(id: unknown, session: string) {
  if (!finderId(id) || !session.startsWith('cs_live_')) return
  await getAdminDb().collection('traffic_events').doc(receiptKey(session)).create({
    finder:id, expireAt:new Date(Date.now()+lifetime),
  })
}

export async function readSearchMetrics(since:number, until:number, language:string, kind:string) {
  const db = getAdminDb()
  const events = db.collection('traffic_events')
  const span = (name:string)=>db.collection(name).where('createdAt','>=',new Date(since)).where('createdAt','<',new Date(until))
  const [results,paid,txs]=await Promise.all([
    events.where('searchAt','>=',new Date(since)).where('searchAt','<',new Date(until)).limit(50001).get(),
    span('payments').select('createdAt','userId','stripeSessionId','credits','currency','amount','status').get(),
    span('creditTransactions').select('userId','stripeSessionId','credits','amountPaid','currency','type').get(),
  ])
  if(results.size>50000) throw Error('shorter_period')
  const all=results.docs.map(doc=>({...doc.data(),id:doc.id.slice(5),at:doc.get('searchAt').toMillis()} as FinderRow))
  const available=[...new Set(all.filter(r=>!kind||r.kind===kind).map(r=>r.language))].sort()
  const rows=all.filter(r=>(!language||r.language===language)&&(!kind||r.kind===kind))
  const counts=new Map<string,number>(),labels=new Map<string,string>()
  for(const row of rows) {
    for(const k of new Set([row.phrase,row.title,row.chosen,row.suggestion])) if(k) counts.set(k,(counts.get(k)||0)+1)
  }
  const needed = [...counts].filter(([,n])=>n>=MIN_SHOW).map(([k])=>k)
  for(let i=0;i<needed.length;i+=250) {
    const docs=await db.getAll(...needed.slice(i,i+250).map(k=>events.doc('term-'+k)),{fieldMask:['label']})
    for(const doc of docs) if(doc.get('label')) labels.set(doc.id.slice(5),doc.get('label'))
  }
  const tx = new Map(txs.docs.map(d=>[d.get('stripeSessionId'),d.data()]))
  const sales:FinderSale[]=[]
  await Promise.all(paid.docs.map(async doc=>{
    const d=doc.data(),id=d.stripeSessionId
    if(typeof id!=='string' || !id.startsWith('cs_live_') || !verifiedReceipt(id,d.userId,d,tx.get(id),STRIPE_PAYMENT_LINKS)) return
    const linked=await events.doc(receiptKey(id)).get()
    if (linked.exists) sales.push({id,finder:linked.get('finder'),at:d.createdAt.toMillis(),cents:d.amount})
  }))
  return {...finderReport(rows,labels,sales),languagesAvailable:available,since,until}
}
