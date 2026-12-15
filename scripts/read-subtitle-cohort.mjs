// Run with node --experimental-strip-types. ISO start and exclusive end define
// the cohort. Stop observing 48 hours after the last possible enrollment.
import { createRequire } from 'node:module'
import { verifiedReceipt } from '../src/lib/credit-purchase.ts'
import { STRIPE_PAYMENT_LINKS } from '../src/lib/stripe-payment-links.ts'
import { cohortRows, retentionReport, dayMs } from '../src/lib/retention.ts'
import { importReport, quotaStatus } from '../src/lib/traffic/import-report.ts'
const start = Date.parse(process.argv[2])
const end = Date.parse(process.argv[3])
const now = Date.now()
if (!(start < end && end <= now && end - start <= 2 * dayMs)) throw Error('Expected two ISO dates, max 48 hours in the past cohort.')
const until = Math.min(now, end + 2 * dayMs)
const require = createRequire(import.meta.url)
require('@next/env').loadEnvConfig(process.cwd())
const admin = require('firebase-admin'), env = process.env
const credential = admin.credential.cert({
  projectId: env.FIREBASE_ADMIN_PROJECT_ID, clientEmail: env.FIREBASE_ADMIN_CLIENT_EMAIL,
  privateKey: env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n'),
})
const db = admin.initializeApp({credential}).firestore()
async function read(name, field, from, to, fields, numeric = false) {
  const snapshot = await db.collection(name).where(field,'>=',numeric ? from : new Date(from))
    .where(field,'<',numeric ? to : new Date(to)).select(field,...fields).limit(15001).get()
  if (snapshot.size > 15000) throw Error('Shorten the period')
  return snapshot.docs.map(d => ({ ...d.data(), uid:d.id, at:numeric ? d.get(field) : d.get(field).toMillis() }))
}
try {
  const [accounts,events,jobs,payments,credits,probes] = await Promise.all([
    read('users','freeTranslationCompletedAt',start,end,[]),
    read('translation_retention','first',start,end,['returned','second'],true),
    read('translation_jobs','createdAt',start,until,['userId','paymentKind','status']),
    read('payments','createdAt',start,until,['userId','stripeSessionId','credits','currency','amount','status']),
    read('creditTransactions','createdAt',start,until,['stripeSessionId','userId','credits','amountPaid','currency','type']),
    read('traffic_events','osAt',now-dayMs,now,['osHealth','type','props','visitor']),
  ])
  const tx = new Map(credits.map(c=>[c.stripeSessionId,c]))
  const sales = payments.filter(p=>p.stripeSessionId?.startsWith('cs_live_') &&
    verifiedReceipt(p.stripeSessionId,p.userId,p,tx.get(p.stripeSessionId),STRIPE_PAYMENT_LINKS))
    .map(p=>({uid:p.userId,at:p.at}))
  const completions = jobs.map(d=>({uid:d.userId,at:d.at,status:d.status,kind:d.paymentKind}))
  const users = cohortRows(new Map(accounts.map(u=>[u.uid,u.at])),events)
  const periods = retentionReport(users,sales,[],until,completions).periods.slice(0,2).map(p=>({hours:p.days*24,...p.total}))
  const observed = users.filter(u=>events.some(e=>e.uid===u.uid&&e.first===u.first))
  const since = (u,at) => at > u.first && at < until && at <= u.first + 2 * dayMs
  const partial = { accounts:users.length, browserRecords:observed.length,
    returned:observed.filter(u=>since(u,u.returned)).length, prepared:observed.filter(u=>since(u,u.second)).length,
    completed:users.filter(u=>completions.some(j=>j.uid===u.uid && j.kind==='credits' && j.status==='completed' && since(u,j.at))).length,
    paid:users.filter(u=>sales.some(s=>s.uid===u.uid && since(u,s.at))).length }
  const imports = probes.map(r=>({...r,health:r.osHealth}))
  const iso = n=>new Date(n).toISOString()
  console.log(JSON.stringify({cohort:[iso(start),iso(end)],observedUntil:iso(until),partial,periods,
    last24h:{ ...importReport(imports,now), quota:quotaStatus(imports,now) }},null,2))
} finally { await db.terminate() }
