import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as purchase from '../src/lib/credit-purchase.ts'
import * as config from '../src/lib/stripe-payment-links.ts'
import * as site from '../src/i18n/site.ts'
import { readLibrary, rememberSearch, searchUrl, watchUrl, updateWatch } from '../src/lib/title-library.ts'
import { ACTION_TYPES, EVENT_TYPES } from '../src/lib/traffic/core.ts'

// Server and visitor may use different OS locales. Formatted prices and
// counts in the initial markup must use the active site language.
for (const path of ['pricing', 'cs/pricing', 'buy-credits', 'cs/buy-credits']) {
  const page = readFileSync('src/app/' + path + '/page.tsx', 'utf8')
  assert.doesNotMatch(page, /\.toLocaleString\(\s*\)/, path)
}
const { CREDIT_PACKS } = config
const { packOptions, resumeSelection, nextEpisode, returnLifetime, validSession } = purchase
assert.deepEqual(CREDIT_PACKS.map(p => [p.credits, p.price, p.currency]), [
  [500, 5, 'USD'], [1200, 10, 'USD'], [2500, 20, 'USD'],
])
assert.ok(CREDIT_PACKS.every(p => p.priceId?.startsWith('price_')))
assert.equal(packOptions(CREDIT_PACKS, 8, 25).shortfall, 17)
assert.equal(packOptions(CREDIT_PACKS, 8, 25).recommended.files, 20)
assert.equal(packOptions(CREDIT_PACKS, 100, 600).recommended.price, 5)
assert.equal(packOptions(CREDIT_PACKS, 100, 600.5).recommended.price, 10)
assert.equal(packOptions(CREDIT_PACKS, 100, 1300.5).recommended.price, 20)
assert.equal(packOptions(CREDIT_PACKS, 0, 2501).recommended, undefined)
assert.equal(nextEpisode('Series (2024) S01E09').query, 'Series S01E10')
assert.equal(nextEpisode('Another Show 2x09').code, 'S02E10')
assert.equal(nextEpisode('Movie (2024)'), null)
const id = 'cs_test_123456789ab'
const uid = 'fixture-user'
const context = { uid, selection: 'draft', sessionId: id, createdAt: 12 }
const draft = { owner: uid, selection: 'draft', content: 'subtitle' }
const resume = (ctx, file = draft) => resumeSelection(JSON.stringify(ctx), JSON.stringify(file), uid, id, returnLifetime)
assert.equal(resume(context), 'draft')
for (const mismatch of [{ uid: 'other' }, { selection: 'other' }, { createdAt: -1 }, { sessionId: id + 'x' }]) {
  assert.equal(resume({ ...context, ...mismatch }), null)
}
assert.equal(resume(context, { ...draft, owner: 'other' }), null)
assert.equal(resumeSelection('{', 'bad', uid, id, 100), null)
assert.equal(validSession('cs_test_bad/invalid'), false)

// Exercise the actual route handlers in memory. An unmapped dependency fails
// the test instead of connecting to Stripe or a real Firebase project.
const docs = new Map()
const db = {
  collection: name => ({ doc: key => name + '/' + key, where: () => ({ limit: () => null }) }),
  getAll: async (a, b) => [a, b].map(key => ({ data: () => docs.get(key) })),
  runTransaction: fn => fn({
    get: async key => key ? { exists: docs.has(key) } : { empty: true },
    set: (key, value) => docs.set(key, value),
  }),
}
let user = { uid, email: 'user@example.invalid' }
let session
let writes = 0
let created = []
let eventType = 'checkout.session.completed'
let refuse
const mocked = {
  'next/server': { NextResponse: Response },
  '@/lib/user-auth-server': { verifyUser: async () => user },
  '@/lib/firebase-admin': { getAdminDb: () => db },
  '@/lib/stripe-payment-links': config,
  '@/lib/credit-purchase': purchase,
  '@/i18n/site': site,
  '@/lib/rate-limiter': { default: { isRateLimited: () => false } },
  '@/lib/stripe-server': { stripe: { checkout: { sessions: { create: async (params, options) => {
    assert.ok(options.idempotencyKey.includes(uid))
    created.push(options.idempotencyKey)
    if (refuse?.(params)) throw Object.assign(new Error('refused'), { type: refuse.type })
    session = { ...params, amount_total: 500, currency: 'usd', id, url: 'https://checkout.stripe.com/fixture' }
    return session
  } } } } },
  stripe: { default: class {
    webhooks = { constructEvent: () => ({ type: eventType, data: { object: session } }) }
  } },
  'firebase-admin/firestore': { FieldValue: { serverTimestamp: Date.now, increment: n => { writes++; return n } } },
}
function routes(name) {
  const code = readFileSync(new URL('../src/app/api/stripe/' + name + '/route.ts', import.meta.url), 'utf8')
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  const exports = {}
  new Function('exports', 'require', 'process', js.outputText)(exports, k => {
    assert.ok(Object.hasOwn(mocked, k), k)
    return mocked[k]
  }, { env: { NEXT_PUBLIC_APP_URL: 'https://example.invalid', STRIPE_WEBHOOK_SECRET: 'fake' } })
  return exports
}
const { POST, GET } = routes('credit-checkout')
const webhook = routes('payment-links-webhook')
const request = {
  credits: 500, source: 'translator', locale: 'cs', attempt: 'a'.repeat(36),
  campaign: { utm_source: 'site', credits: '2500', landing_page: 'ignored' },
  userId: 'other', returnUrl: 'https://example.org/', price: 0,
}
const start = extra => POST({ json: async () => ({ ...request, ...extra }) })
const receipt = () => GET({ nextUrl: new URL('https://example.invalid/?session_id=' + id) })
const pay = () => webhook.POST({ text: async () => '', headers: new Headers({ 'stripe-signature': 'mocked' }) })
for (const extra of [{ credits: 100 }, { credits: -1 }, { locale: '../' }, { source: 'bad' }]) {
  assert.equal((await start(extra)).status, 400)
}
for (const source of ['translator', 'store', 'next-file', 'batch']) {
  assert.equal((await start({ source, device: 'mobile', measure: false })).status, 200)
  // Phones: the Dashboard decides the methods and buyers see their own currency.
  assert.equal('payment_method_types' in session, false)
  assert.deepEqual(session.adaptive_pricing, { enabled: true })
  assert.deepEqual(session.wallet_options, { link: { display: 'never' } })
  assert.deepEqual(session.line_items, [{ price: CREDIT_PACKS[0].priceId, quantity: 1 }])
}
for (const device of ['desktop', 'tablet', undefined]) {
  assert.equal((await start({device})).status, 200)
  assert.deepEqual(session.payment_method_types, ['card', 'link'])
  assert.deepEqual(session.adaptive_pricing, { enabled: false })
  assert.equal(session.wallet_options, undefined)
}
// A Dashboard or method problem falls back to cards under a different key, once.
created = []
refuse = params => !params.payment_method_types
refuse.type = 'StripeInvalidRequestError'
assert.equal((await start({ device: 'mobile' })).status, 200)
assert.deepEqual(session.payment_method_types, ['card'])
assert.deepEqual(session.wallet_options, { link: { display: 'never' } })
assert.equal(new Set(created).size, 2)
// An outage is not retried with other terms, which could open two checkouts.
created = []
refuse.type = 'StripeConnectionError'
assert.equal((await start({ device: 'mobile' })).status, 503)
assert.equal(created.length, 1)
refuse = undefined
assert.equal((await start({ source: 'batch', locale: 'pt-br', separate: true })).status, 200)
assert.equal(session.cancel_url, 'https://example.invalid/pt-br/success?cancelled=1&separate=1')
assert.equal((await start({})).status, 200)
assert.equal(session.success_url, 'https://example.invalid/cs/success?success=true&session_id={CHECKOUT_SESSION_ID}')
assert.equal(session.cancel_url, 'https://example.invalid/cs/translate?cancelled=1')
assert.equal(session.client_reference_id, uid)
assert.equal(session.mode, 'payment')
assert.deepEqual(session.metadata, { utm_source: 'site', credits: '500', purpose: 'subtitlebot_credits', source: 'translator' })
assert.deepEqual(session.line_items, [{ price: CREDIT_PACKS[0].priceId, quantity: 1 }])
assert.equal((await receipt()).status, 202)
session.payment_status = 'unpaid'
await pay()
assert.equal(writes, 0)
session.payment_status = 'paid'
session.amount_total = 100
await pay()
assert.equal(writes, 0)
session.amount_total = 500
session.success_url += '&credits=2500'
// Paid in rupees: Stripe keeps the session in USD and adds the local amount beside it.
session.presentment_details = { presentment_amount: 45000, presentment_currency: 'inr' }
eventType = 'checkout.session.expired'
assert.equal((await (await pay()).json()).ignored, eventType)
assert.equal(writes, 0)
eventType = 'checkout.session.async_payment_succeeded'
assert.equal((await (await pay()).json()).creditsAdded, 500)
eventType = 'checkout.session.completed'
assert.equal((await (await pay()).json()).idempotent, true)
assert.equal(writes, 2) // balance and lifetime credits, once each
assert.equal(docs.get('users/' + uid).creditsBalance, 500)
assert.deepEqual((await (await receipt()).json()).receipt, { credits: 500, amount: 5, currency: 'USD' })
user = { uid: 'other' }
assert.equal((await receipt()).status, 202)
user = { uid }
docs.get('creditTransactions/' + id).amountPaid = 100
assert.equal((await receipt()).status, 202)
user = null
assert.equal((await start({})).status, 401)
assert.equal((await receipt()).status, 401)

const empty = readLibrary(null)
const item = { title: 'T & T', language: 'en', target: 'cs', year: '2010', type: 'movie', trusted: true }
assert.equal(rememberSearch(empty, item), empty)
let data = { ...empty, remember: true }
for (let i = 0; i < 10; i++) data = rememberSearch(data, { ...item, title: 'Title ' + i })
data = rememberSearch(rememberSearch(data, item), item)
assert.equal(data.recent.length, 6)
assert.equal(data.recent.filter(v => v.title === item.title).length, 1)
assert.equal(readLibrary(JSON.stringify({ ...data, remember: false })).recent.length, 0)
assert.equal(searchUrl(item), '/subtitles-search?q=T+%26+T&searchLanguage=en&targetLanguage=cs&type=movie&year=2010&trusted=1')
const watch = { title: 'A', language: 'cs', type: 'tv', slug: 'show/season-1/episode-2', seen: 1, total: 1, checked: 1 }
assert.equal(readLibrary(JSON.stringify({ ...data, watches: [watch] })).watches.length, 1)
assert.equal(watchUrl(watch), '/subtitles/tv/show/season-1/episode-2?targetLanguage=cs')
assert.equal(updateWatch(watch, { fetched: false, total: 0 }, 3), watch)
const updated = updateWatch(watch, { fetched: true, listed: true, total: 2 }, 3)
assert.ok(updated.total > updated.seen)
for (const name of ['credit_shortfall', 'draft_resumed', 'payment_pending', 'checkout_error']) {
  assert.ok(EVENT_TYPES.includes(name) && !ACTION_TYPES.includes(name))
}
console.log('Credit checkout, fulfillment, return and title library checks passed')
