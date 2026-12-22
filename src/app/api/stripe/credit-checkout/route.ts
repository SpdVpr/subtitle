import { after, NextRequest, NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { verifyUser } from '@/lib/user-auth-server'
import { getAdminDb } from '@/lib/firebase-admin'
import { stripe } from '@/lib/stripe-server'
import { CREDIT_PACKS } from '@/lib/stripe-payment-links'
import { sources, validSession, verifiedReceipt } from '@/lib/credit-purchase'
import { isLocale, localizedPath } from '@/i18n/site'
import rateLimiter from '@/lib/rate-limiter'

const reply = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function POST(request: NextRequest) {
  const user = await verifyUser(request)
  if (!user) return reply({ error: 'unauthorized' }, 401)
  if (!stripe) return reply({ error: 'unavailable' }, 503)
  if (rateLimiter.isRateLimited('credit-checkout:' + user.uid, 8, 60000)) return reply({ error: 'busy' }, 429)
  const body = await request.json().catch(() => null)
  const pack = CREDIT_PACKS.find(item => item.credits === body?.credits)
  if (!pack?.priceId || !isLocale(body?.locale) || !sources.includes(body?.source) ||
      typeof body?.attempt !== 'string' || !/^[a-f0-9-]{36}$/.test(body.attempt)) {
    return reply({ error: 'invalid' }, 400)
  }
  try {
    // Both destinations are fixed application routes, never URLs supplied by a client.
    const origin = new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://www.subtitlebot.com').origin
    const success = origin + localizedPath('/success', body.locale)
    const back = body.separate ? '/success?cancelled=1&separate=1'
      : body.source === 'translator' ? '/translate?cancelled=1' : '/buy-credits?cancelled=1'
    const campaign: Record<string, string> = {}
    for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
      const value = body.campaign?.[key]
      if (typeof value === 'string' && value.trim()) campaign[key] = value.slice(0, 150)
    }
    const phone = body.device === 'mobile'
    const key = ['subtitlebot', user.uid, body.attempt, pack.credits].join(':')
    const order: Stripe.Checkout.SessionCreateParams = {
      mode: 'payment',
      line_items: [{ price: pack.priceId, quantity: 1 }],
      client_reference_id: user.uid,
      ...(user.email ? { customer_email: user.email } : {}),
      metadata: { ...campaign, credits: String(pack.credits), purpose: 'subtitlebot_credits', source: body.source },
      success_url: success + '?success=true&session_id={CHECKOUT_SESSION_ID}' + (body.separate ? '&separate=1' : ''),
      cancel_url: origin + localizedPath(back, body.locale),
    }
    // Hosted Checkout can open directly in a saved Link account, so phones hide Link.
    const wallet_options = { link: { display: 'never' as const } }
    let session: Stripe.Checkout.Session
    if (phone) {
      // Phone buyers mostly come from countries where few people own a card. Omitting
      // payment_method_types lets Stripe offer what the Dashboard enables there (PayPal,
      // UPI...), in local currency. The session amount and currency stay in USD.
      try {
        session = await stripe.checkout.sessions.create({ ...order, wallet_options, adaptive_pricing: { enabled: true } },
          { idempotencyKey: key + ':local' })
      } catch (error) {
        // A Dashboard setting must never close the phone checkout. Cards always work.
        if ((error as { type?: string })?.type !== 'StripeInvalidRequestError') throw error
        console.warn('Local payment methods unavailable, using cards')
        session = await stripe.checkout.sessions.create({ ...order, wallet_options, payment_method_types: ['card'],
          adaptive_pricing: { enabled: false } }, { idempotencyKey: key })
      }
    } else {
      session = await stripe.checkout.sessions.create({ ...order, payment_method_types: ['card', 'link'],
        adaptive_pricing: { enabled: false } }, { idempotencyKey: key })
    }
    if (!session.url || !validSession(session.id) || session.amount_total !== pack.price * 100 ||
        session.currency !== 'usd') return reply({ error: 'unavailable' }, 503)
    if(body.measure===true && process.env.VERCEL_ENV==='production' && session.id.startsWith('cs_live_')){
      after(async()=>{
        try {
          const {indexCheckout}=await import('@/lib/traffic/checkout-store')
          await indexCheckout(session.id,body.attempt,body.source,pack.credits,!!body.separate,body.device)
        }catch{console.warn('Checkout statistics unavailable')}
      })
    }
    if (body.finder && process.env.VERCEL_ENV === 'production') {
      // No raw term or tracking field is sent to Stripe. Never delay checkout.
      after(async () => {
        try {
          const {linkSearchCheckout} = await import('@/lib/traffic/finder-store')
          await linkSearchCheckout(body.finder, session.id)
        } catch { console.warn('Search attribution unavailable') }
      })
    }
    return reply({ id: session.id, url: session.url })
  } catch {
    return reply({ error: 'unavailable' }, 503)
  }
}

export async function GET(request: NextRequest) {
  const user = await verifyUser(request)
  if (!user) return reply({ error: 'unauthorized' }, 401)
  const id = request.nextUrl.searchParams.get('session_id')
  if (!validSession(id)) return reply({ error: 'invalid' }, 400)
  if (rateLimiter.isRateLimited('credit-receipt:' + user.uid, 45, 60000)) return reply({ error: 'busy' }, 429)
  try {
    const db = getAdminDb()
    const [payment, transaction] = await db.getAll(
      db.collection('payments').doc(id), db.collection('creditTransactions').doc(id),
      { fieldMask: ['userId', 'stripeSessionId', 'credits', 'amount', 'amountPaid', 'currency', 'status', 'type'] },
    )
    const receipt = verifiedReceipt(id, user.uid, payment.data(), transaction.data(), CREDIT_PACKS)
    return receipt ? reply({ receipt }) : reply({ receipt: null }, 202)
  } catch {
    return reply({ error: 'unavailable' }, 503)
  }
}
