import assert from 'node:assert/strict'
import { aggregateDay, emptyDay, mergeDays, orderedJourneys } from '../src/lib/traffic/core.ts'
import { classifyJobs, outcomes, summarizeUsage } from '../src/lib/traffic/outcomes.ts'
import { newMeter, recordCall } from '../src/lib/ai-usage.ts'

const row = (type, sequence, visitor = 'a', device = 'mobile', props = {}) =>
  ({ type, visitor, device, props, sequence, ts: 12, path: '/' })
const events = [
  row('checkout', 0), row('pricing_view', 1), row('purchase', 2),
  row('checkout', 3), row('purchase', 4), row('purchase', 5), row('pricing_view', 6, 'b', 'desktop'),
  row('translate_intent', 7), row('file_ready', 8), row('translation_start', 9),
  row('translation_done', 10), row('download', 11), row('translation_done', 12, 'b'),
  row('web_vitals', 13, 'a', 'mobile', { page: 'search', cls: 100, inp: 200, lcp: 2501 }),
  row('web_vitals', 14, 'b', 'desktop', { page: 'search', cls: 400, inp: 20 }),
  row('web_vitals', 15, 'a', 'mobile', { page: 'search', lcp: 2400 }),
  row('web_vitals', 16, 'a', 'mobile', { page: 'unknown', lcp: 20 }),
].reverse()
const j = orderedJourneys(events)
assert.deepEqual(j.devices.all.buy, [2, 1, 1])
assert.deepEqual(j.devices.mobile.translate, [1, 1, 1, 1, 1])
assert.deepEqual(j.devices.desktop.buy, [1, 0, 0])
assert.deepEqual(orderedJourneys([row('pricing_view', 2), row('checkout', 1), row('purchase', 3)]).devices.all.buy, [1, 0, 0])
const data = aggregateDay('2026-12-01', events, [])
assert.deepEqual(data.performance.search, { lcp: { good: 1, n: 2 }, inp: { good: 1, n: 1 }, cls: { good: 1, n: 1 } })
const combined = mergeDays([emptyDay('legacy'), data, data])
assert.deepEqual(combined.journeys.devices.all.buy, [4, 2, 2])
assert.equal(combined.journeys.days, 2)
assert.deepEqual(combined.performance.search.lcp, { good: 2, n: 4 })
const meter = newMeter()
recordCall(meter, 'google/gemini-3.8-flash', 1000, 300, 100, '0.002')
recordCall(meter, 'google/gemini-3.1-pro-preview', 1000, 100, 100)
recordCall(meter, 'gemini-3-flash-preview', 1000, 200, 0, 0)
recordCall(meter, 'future-model', 500, 300)
recordCall(meter, 'google/gemini-3.1-pro-preview', 200001, 10)
recordCall(meter, 'google/gemini-3.8-flash')
assert.equal(meter.calls, 6)
assert.equal(meter.estimated, 1)
assert.ok(Math.abs(meter.estimatedUsd - 0.00302) < 1e-10)
assert.equal(meter.reportedUsd, 0.002)
assert.equal(meter.unknown, 3)
const costs = summarizeUsage([{ quality: 'premium', kind: 'free', completed: false, meter }])
assert.equal(costs.total.calls, 6)
assert.equal(costs.free.calls, 6)
assert.equal(costs.premium.operations, 1)
assert.equal(costs.failed.operations, 1)
assert.equal(costs.credits.operations, 0)

const start = '2026-11-14', end = '2026-12-13'
const a = { uid: 'a', day: start, at: 1 }
const b = { uid: 'b', day: start, at: 4 }
const job = { ...a, at: 2, status: 'completed', kind: 'free', lines: 120 }
const legacy = { uid: 'a', day: start, status: 'completed', lines: 120, duration: 5000, at: 90000 }
const debit = { uid: 'a', lines: 120, charged: 3, at: 85010 }
const ledger = classifyJobs([legacy, { ...legacy, at: 91000 }, { ...legacy, uid: 'b' }],
  new Map([['b', 90100]]), [debit])
assert.deepEqual(ledger.map(item => item.kind), ['credits', undefined, 'free'])
assert.equal(ledger[0].charged, 3)
assert.equal(classifyJobs([legacy], new Map([['a', 90500]]), [debit])[0].kind, undefined)
assert.equal(classifyJobs([legacy], new Map(), [{ ...debit, lines: 22 }])[0].kind, undefined)
assert.equal(classifyJobs([{ ...legacy, kind: 'free' }], new Map(), [debit])[0].kind, 'free')
const sale = { ...a, id: 'one', cents: 500, credits: 500, at: 3 }
const report = outcomes({
  accounts: [a, b],
  jobs: [job, { ...job, day: end, at: 6, kind: 'credits' }, { ...b, status: 'failed' }],
  sales: [sale, sale, { ...sale, id: 'two', day: end }, { ...sale, uid: 'b', id: 'pre-signup' },
    { ...sale, id: 'outside', day: '2026-11-13' }],
  usage: [],
}, start, end)
assert.deepEqual([report.registrations, report.activated, report.converted], [2, 1, 1])
assert.deepEqual([report.translators, report.returning, report.free, report.afterFree], [1, 1, 1, 1])
assert.deepEqual([report.purchases, report.buyers, report.repeatBuyers, report.revenue], [3, 2, 1, 15])
assert.equal(report.ai.total.operations, 0)
console.log('Ordered funnels, mobile performance samples, account conversions, return visits and AI usage passed')
