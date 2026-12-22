import { cohortRows, retentionReport, type FirstResult, type Rating } from '@/lib/retention'
import { getAdminDb } from '@/lib/firebase-admin'
import { pragueDay, pragueDayStart, shiftDay } from './core'
import { classifyJobs, outcomes, type Rows, type Comparison } from './outcomes'
import { verifiedReceipt } from '@/lib/credit-purchase'
import { STRIPE_PAYMENT_LINKS } from '@/lib/stripe-payment-links'

// Only aggregates leave the server. No captions, filenames, email or payment
// details in the response. A manually requested report covers two closed periods
// of 30 days each, independent of the shorter retention of anonymous presence.
async function calculate(today: string): Promise<Comparison> {
  const db = getAdminDb()
  const from = shiftDay(today, -60)
  const middle = shiftDay(today, -30)
  const range = (name: string) => db.collection(name)
    .where('createdAt', '>=', pragueDayStart(from)).where('createdAt', '<', pragueDayStart(today))
  const [accounts, jobs, payments, transactions, usage, free, debits, cohorts, votes, checkouts] = await Promise.all([
    range('users').select('createdAt').get(),
    range('translation_jobs').select('createdAt', 'userId', 'status', 'paymentKind', 'subtitleCount', 'processingTimeMs', 'creditsCharged').get(),
    range('payments').select('createdAt', 'userId', 'stripeSessionId', 'credits', 'amount', 'currency', 'status').get(),
    range('creditTransactions').select('userId', 'stripeSessionId', 'credits', 'amountPaid', 'currency', 'type').get(),
    range('translation_ai_usage').select('createdAt', 'quality', 'kind', 'completed', 'meter').get(),
    db.collection('users').where('freeTranslationCompletedAt', '>=', pragueDayStart(from))
      .where('freeTranslationCompletedAt', '<', pragueDayStart(today)).select('freeTranslationCompletedAt').get(),
    range('credit_transactions').select('createdAt', 'type', 'userId', 'credits', 'description').get(),
    db.collection('translation_retention').where('first', '>=', +pragueDayStart(from)).where('first', '<', +pragueDayStart(today)).get(),
    db.collection('translation_ratings').where('at', '>=', +pragueDayStart(from)).where('at', '<', +pragueDayStart(today)).get(),
    // Rare checkout events only. Do not equate opening a checkout with a sale.
    db.collection('traffic_events').where('type','==','checkout').select('ts','uid').limit(10001).get().catch(()=>null),
  ])
  const tx = new Map(transactions.docs.map(d => [d.get('stripeSessionId'), d.data()]))
  const date = (timestamp: { toDate(): Date }) => {
    const d = timestamp.toDate()
    return { day: pragueDay(d), at: d.getTime() }
  }
  const rows: Rows = {
    accounts: accounts.docs.map(d => ({ uid: d.id, ...date(d.get('createdAt')) })),
    jobs: classifyJobs(jobs.docs.map(d => ({ uid: d.get('userId'), ...date(d.get('createdAt')),
      status: d.get('status'), lines: Number(d.get('subtitleCount')) || 0, kind: d.get('paymentKind'),
      duration: d.get('processingTimeMs'), charged: d.get('creditsCharged') })),
      new Map(free.docs.map(d => [d.id, d.get('freeTranslationCompletedAt').toMillis()])),
      debits.docs.flatMap(d => {
        const match = /^(standard|premium) translation: (\d+) subtitles$/i.exec(d.get('description') || '')
        return match && d.get('type') === 'debit' ? [{ uid: d.get('userId'), lines: Number(match[2]),
          at: d.get('createdAt').toMillis(), charged: Number(d.get('credits')) }] : []
      })),

    sales: payments.docs.flatMap(d => {
      const payment = d.data()
      const id = payment.stripeSessionId
      if (typeof id !== 'string' || !id.startsWith('cs_live_')) return []
      const receipt = verifiedReceipt(id, payment.userId, payment, tx.get(id), STRIPE_PAYMENT_LINKS)
      return receipt ? [{ id, uid: payment.userId, ...date(payment.createdAt),
        cents: payment.amount, credits: receipt.credits }] : []
    }),
    usage: usage.docs.map(d => ({ day: date(d.get('createdAt')).day, quality: d.get('quality'),
      kind: d.get('kind'), completed: d.get('completed'), meter: d.get('meter') })),
  }
  return {
    retention: retentionReport(cohortRows(new Map(free.docs.map(d => [d.id, d.get('freeTranslationCompletedAt').toMillis()])),
      cohorts.docs.map(d => ({ ...d.data(), uid: d.id } as FirstResult))),
      rows.sales, votes.docs.map(d => d.data() as Rating), +pragueDayStart(today), rows.jobs,
      checkouts && checkouts.size<=10000 ? checkouts.docs.flatMap(d=>d.get('uid') && d.get('ts')
        ? [{uid:d.get('uid'),at:d.get('ts').toMillis()}] : []) : undefined),
    current: outcomes(rows, middle, shiftDay(today, -1)),
    previous: outcomes(rows, from, shiftDay(middle, -1)),
    fortnight: outcomes(rows, shiftDay(today, -14), shiftDay(today, -1)),
    previousFortnight: outcomes(rows, shiftDay(today, -28), shiftDay(today, -15)),
  }
}

let cached: { day: string; report: Promise<Comparison> } | undefined
export function loadOutcomes(today = pragueDay()) {
  if (cached?.day === today) return cached.report
  const report = calculate(today).catch(error => {
    if (cached?.day === today) cached = undefined
    throw error
  })
  cached = { day: today, report }
  return report
}
