/**
 * Firestore side of the first-party analytics.
 *
 * - traffic_events: one document per event (pings excluded), kept 400 days.
 * - traffic_presence: one document per visitor and day, refreshed by every batch
 *   and a 2 min heartbeat; it feeds the live view and the time spent on the site.
 * - traffic_daily: one aggregated document per Prague day, which is all the
 *   admin page reads. Past days are finalised by the nightly cron; today is
 *   recomputed at most every few minutes when somebody looks.
 *
 * None of these collections is readable from the browser (no rule matches them).
 */
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore'
import { getAdminDb } from '@/lib/firebase-admin'
import { audioDebits, generationReport } from './generation'
import {
  activityOf, presenceEvent, aggregateDay, langOfPath, mergeDays, pageTemplate, pragueDay, pragueDayStart, shiftDay,
  type DbDay, type EventRow, type IncomingEvent, type PresenceRow, type TrafficDay,
} from './core'

export const EVENTS = 'traffic_events'
export const PRESENCE = 'traffic_presence'
export const DAILY = 'traffic_daily'

const DAY_MS = 86_400_000
const EVENT_TTL_DAYS = 400
const PRESENCE_TTL_DAYS = 14
const OS_EVENTS = new Set([
  'os_manual_open','os_manual_ready','os_manual_done','os_target_open','os_target_pick','os_target_dismiss','source_import','import_ready','import_reused','import_failed','import_quota','translation_start',
  'translation_done','translation_fail','os_episode_start','batch_file_done','batch_file_fail',
])
/** Gaps up to this long between two signs of life count as time on the site (the heartbeat comes within 140 s). */
const ACTIVE_GAP_MS = 150_000
/** A visit restarts after this long without a sign of life. */
const VISIT_GAP_MS = 30 * 60_000
const TODAY_MAX_AGE_MS = 10 * 60_000

export interface BatchInput {
  visitor: string
  userId: string | null
  device: string | null
  country: string | null
  browserLang: string | null
  clientActivity: unknown
  clientDetail: unknown
  events: IncomingEvent[]
  now?: Date
}

/** Stores one client batch: presence (transaction on the visitor's own document) and the events. */
export async function recordBatch(input: BatchInput): Promise<void> {
  const db = getAdminDb()
  const now = input.now ?? new Date()
  const nowMs = now.getTime()
  const minute = Math.floor(nowMs / 60_000)
  const day = pragueDay(now)
  const stored = input.events.filter((event) => event.type !== 'ping')
  const pageViews = stored.filter((event) => event.type === 'page_view')
  const current = presenceEvent(input.events)
  const last = current ?? input.events[input.events.length - 1]
  const firstRef = input.events.find((event) => event.refHost)?.refHost ?? null
  const firstUtm = input.events.find((event) => event.utm)?.utm ?? null
  const { activity, detail } = activityOf(last.path, input.clientActivity, input.clientDetail)
  const presenceRef = db.collection(PRESENCE).doc(`${day}_${input.visitor}`)

  const presence = db.runTransaction(async (tx) => {
    const snap = await tx.get(presenceRef)
    if (!snap.exists) {
      tx.set(presenceRef, {
        day,
        visitor: input.visitor,
        uid: input.userId,
        device: input.device,
        country: input.country,
        blang: input.browserLang,
        landing: pageViews[0]?.path ?? null,
        ref: firstRef,
        utm: firstUtm,
        visitRef: firstRef,
        firstSeen: now,
        visitStart: now,
        lastSeen: now,
        active: 0,
        visits: 1,
        pages: pageViews.length,
        events: stored.length,
        path: last.path,
        activity,
        detail,
        mins: [minute],
        expireAt: new Date(nowMs + PRESENCE_TTL_DAYS * DAY_MS),
      })
      return
    }
    const prev = snap.data() ?? {}
    const prevSeen = toDate(prev.lastSeen)?.getTime() ?? nowMs
    const gap = Math.max(0, nowMs - prevSeen)
    const newVisit = gap > VISIT_GAP_MS
    const mins: number[] = Array.isArray(prev.mins) ? prev.mins.filter((m: unknown) => typeof m === 'number' && m > minute - 60) : []
    if (!mins.includes(minute)) mins.push(minute)
    tx.update(presenceRef, {
      uid: input.userId ?? prev.uid ?? null,
      device: input.device ?? prev.device ?? null,
      country: input.country ?? prev.country ?? null,
      // The first page of the day decides where the visitor came from.
      ...(prev.landing ? {} : { landing: pageViews[0]?.path ?? null, ref: prev.ref ?? firstRef, utm: prev.utm ?? firstUtm }),
      visitRef: newVisit ? firstRef : (prev.visitRef ?? firstRef),
      visitStart: newVisit ? now : (prev.visitStart ?? now),
      lastSeen: now,
      active: FieldValue.increment(gap <= ACTIVE_GAP_MS ? Math.round(gap / 1000) : 0),
      visits: FieldValue.increment(newVisit ? 1 : 0),
      pages: FieldValue.increment(pageViews.length),
      events: FieldValue.increment(stored.length),
      ...(current ? { path: current.path ?? prev.path ?? null, activity, detail } : {}),
      mins,
    })
  })

  if (stored.length === 0) {
    await presence
    return
  }
  const batch = db.batch()
  const lang = langOfPath(last.path)
  const expireAt = new Date(nowMs + EVENT_TTL_DAYS * DAY_MS)
  const dayStart = pragueDayStart(day).getTime()
  for (const [sequence, event] of stored.entries()) {
    // The batch waits in the browser; the event keeps the time it happened, within the stored day.
    const at = new Date(Math.max(dayStart, nowMs - event.age))
    batch.set(db.collection(EVENTS).doc(), {
      ts: at,
      ...(event.type.startsWith('sample_') || event.type==='signup' || event.type==='signup_start' ? {sampleAt:at}:{}),
      ...(event.type==='payment_step'?{checkoutAt:at}:{}),
      ...((event.type === 'search' && event.props.source === 'opensubtitles' && Number(event.props.displayed ?? event.props.results) > 0) ||
        OS_EVENTS.has(event.type) && typeof event.props.os === 'string' && /^[a-f0-9]{16}$/.test(event.props.os) ? { osAt: at } : {}),
      sequence,
      day,
      visitor: input.visitor,
      uid: input.userId,
      type: event.type,
      path: event.path,
      ref: event.refHost,
      utm: event.utm,
      device: input.device,
      country: input.country,
      lang: event.path ? langOfPath(event.path) : lang,
      props: event.props,
      expireAt,
    })
  }
  await Promise.all([presence, batch.commit()])
}

// ---------------------------------------------------------------------------
// Daily rollups
// ---------------------------------------------------------------------------

/** Firestore Timestamp (duck-typed, the SDK may come in more than one copy) or Date. */
function toDate(value: unknown): Date | null {
  if (value instanceof Date) return value
  if (value && typeof (value as Timestamp).toDate === 'function') return (value as Timestamp).toDate()
  return null
}

function packageRevenue(credits: number): number {
  if (credits === 100) return 1
  if (credits === 500) return 5
  if (credits === 1200) return 10
  if (credits === 2500) return 20
  return 0
}

/** Sign-ups, translations and purchases of the day from the app's own collections. */
async function dbDay(db: Firestore, start: Date, end: Date): Promise<DbDay | null> {
  try {
    const [signups, jobs, transactions] = await Promise.all([
      db.collection('users').where('createdAt', '>=', start).where('createdAt', '<', end).count().get(),
      db.collection('translation_jobs').where('createdAt', '>=', start).where('createdAt', '<', end)
        .select('status', 'userId', 'paymentKind').get(),
      db.collection('creditTransactions').where('createdAt', '>=', start).where('createdAt', '<', end)
        .select('userId', 'description', 'amountPaid', 'currency', 'credits').get(),
    ])
    const translators = new Set<string>()
    let jobsDone = 0
    let jobsFailed = 0
    let freeJobs = 0
    for (const doc of jobs.docs) {
      const job = doc.data()
      if (job.status === 'completed') {
        jobsDone += 1
        if (job.paymentKind === 'free') freeJobs += 1
        if (job.userId) translators.add(String(job.userId))
      } else if (job.status === 'failed') {
        jobsFailed += 1
      }
    }
    const buyers = new Set<string>()
    let purchases = 0
    let revenue = 0
    for (const doc of transactions.docs) {
      const purchase = doc.data()
      const description = String(purchase.description || '')
      if (!/^Purchased \d+ credits - /.test(description) || /simulated/i.test(description)) continue
      purchases += 1
      if (purchase.userId) buyers.add(String(purchase.userId))
      revenue += Number(purchase.amountPaid) > 0 && String(purchase.currency || 'usd').toLowerCase() === 'usd'
        ? Number(purchase.amountPaid) / 100
        : packageRevenue(Number(purchase.credits || 0))
    }
    return {
      signups: signups.data().count,
      jobsDone, jobsFailed, freeJobs, translators: translators.size,
      purchases, buyers: buyers.size, revenue: Math.round(revenue * 100) / 100,
    }
  } catch (error) {
    console.warn('traffic: db counts for the day failed', error)
    return null
  }
}

/** Reads a day's events and presence rows, aggregates them and stores the result. */
export async function computeDay(day: string, final: boolean): Promise<TrafficDay> {
  const db = getAdminDb()
  const start = pragueDayStart(day)
  const end = pragueDayStart(shiftDay(day, 1))
  const [events, presence, counts, debits] = await Promise.all([
    db.collection(EVENTS).where('day', '==', day).select('visitor', 'type', 'path', 'props', 'ts', 'sequence', 'device').get(),
    db.collection(PRESENCE).where('day', '==', day)
      .select('visitor', 'uid', 'device', 'country', 'blang', 'landing', 'ref', 'utm', 'active', 'visits').get(),
    dbDay(db, start, end),
    db.collection('credit_transactions').where('createdAt','>=',start).where('createdAt','<',end)
      .select('type','description','credits','userId').get()
      .then(snap=>audioDebits(snap.docs.map(d=>d.data())))
      .catch(()=>undefined),
  ])
  const eventRows: EventRow[] = events.docs.map((doc) => {
    const data = doc.data()
    return {
      visitor: String(data.visitor ?? ''),
      type: String(data.type ?? ''),
      path: typeof data.path === 'string' ? data.path : null,
      ts: toDate(data.ts)?.getTime() ?? start.getTime(),
      sequence: data.sequence ?? 0, device: data.device ?? null,
      props: data.props && typeof data.props === 'object' ? data.props : {},
    }
  })
  const presenceRows: PresenceRow[] = presence.docs.map((doc) => {
    const data = doc.data()
    return {
      visitor: String(data.visitor ?? ''),
      uid: data.uid ?? null,
      device: data.device ?? null,
      country: data.country ?? null,
      blang: data.blang ?? null,
      landing: data.landing ?? null,
      ref: data.ref ?? null,
      utm: data.utm ?? null,
      active: Number(data.active) || 0,
      visits: Number(data.visits) || 1,
    }
  })
  const result = aggregateDay(day, eventRows, presenceRows, counts)
  result.generation=generationReport(eventRows,Date.now(),debits)
  await db.collection(DAILY).doc(day).set({ ...result, final, computedAt: new Date(), eventCount: eventRows.length })
  return result
}

/** The earliest day with any event, or null before the first visit was measured. */
async function trackingSince(db: Firestore): Promise<string | null> {
  const first = await db.collection(EVENTS).orderBy('ts', 'asc').limit(1).select('day').get()
  return first.docs[0]?.get('day') ?? null
}

/** Finalises past days that are not final yet (nightly cron; idempotent). */
export async function finalizePastDays(maxDays = 7): Promise<string[]> {
  const db = getAdminDb()
  const since = await trackingSince(db)
  if (!since) return []
  const today = pragueDay()
  const candidates: string[] = []
  for (let i = 1; i <= maxDays; i++) {
    const day = shiftDay(today, -i)
    if (day < since) break
    candidates.push(day)
  }
  if (candidates.length === 0) return []
  const snaps = await db.getAll(...candidates.map((day) => db.collection(DAILY).doc(day)))
  const done: string[] = []
  for (let i = 0; i < candidates.length; i++) {
    if (snaps[i].exists && snaps[i].get('final') === true) continue
    await computeDay(candidates[i], true)
    done.push(candidates[i])
  }
  return done
}

export interface DailyPoint {
  day: string
  visitors: number
  pageViews: number
  acted: number
  activeAvg: number
  translators: number
  translations: number
  signups: number
  purchases: number
  revenue: number
}

export interface TrafficStats {
  days: number
  from: string
  to: string
  trackingSince: string | null
  /** Past days in the range whose summary is not computed yet (the next load catches up). */
  pending: number
  daily: DailyPoint[]
  totals: TrafficDay
  computedAt: string
}

/** Past days computed in one admin request at most; the cron normally leaves none. */
const MAX_PAST_PER_REQUEST = 3

function point(day: string, row: TrafficDay | undefined): DailyPoint {
  if (!row) return { day, visitors: 0, pageViews: 0, acted: 0, activeAvg: 0, translators: 0, translations: 0, signups: 0, purchases: 0, revenue: 0 }
  return {
    day,
    visitors: row.visitors,
    pageViews: row.pageViews,
    acted: row.acted,
    activeAvg: row.visitors ? Math.round(row.activeSec / row.visitors) : 0,
    translators: row.uniq.translation_start ?? 0,
    translations: row.db ? row.db.jobsDone : (row.counts.translation_done ?? 0),
    signups: row.db ? row.db.signups : (row.counts.signup ?? 0),
    purchases: row.db ? row.db.purchases : (row.counts.purchase ?? 0),
    revenue: row.db?.revenue ?? 0,
  }
}

export async function loadTrafficStats(days: number): Promise<TrafficStats> {
  const db = getAdminDb()
  const today = pragueDay()
  const list = Array.from({ length: days }, (_, i) => shiftDay(today, i - (days - 1)))
  const [since, snaps] = await Promise.all([
    trackingSince(db),
    db.getAll(...list.map((day) => db.collection(DAILY).doc(day))),
  ])
  const rows = new Map<string, TrafficDay>()
  const work: Array<Promise<void>> = []
  let budget = MAX_PAST_PER_REQUEST
  let pending = 0
  const nowMs = Date.now()

  for (let i = list.length - 1; i >= 0; i--) {
    const day = list[i]
    const snap = snaps[i]
    const data = snap.exists ? (snap.data() as TrafficDay & { final?: boolean; computedAt?: Timestamp }) : null
    if (data) rows.set(day, data)
    if (!since || day < since) continue
    if (day === today) {
      const computedAt = toDate(data?.computedAt)
      const age = computedAt ? nowMs - computedAt.getTime() : Infinity
      if (!data?.generation || age > TODAY_MAX_AGE_MS) work.push(computeDay(day, false).then((row) => { rows.set(day, row) }))
    } else if (!data?.final) {
      if (budget > 0) {
        budget -= 1
        work.push(computeDay(day, true).then((row) => { rows.set(day, row) }))
      } else {
        pending += 1
      }
    }
  }
  await Promise.all(work)

  const present = list.map((day) => rows.get(day)).filter((row): row is TrafficDay => Boolean(row))
  return {
    days,
    from: list[0],
    to: today,
    trackingSince: since,
    pending,
    daily: list.map((day) => point(day, rows.get(day))),
    totals: mergeDays(present.map(stripMeta)),
    computedAt: new Date().toISOString(),
  }
}

/** Stored day documents carry bookkeeping fields that must not be summed. */
function stripMeta(row: TrafficDay): TrafficDay {
  const { final: _final, computedAt: _computedAt, eventCount: _eventCount, ...rest } = row as TrafficDay & Record<string, unknown>
  return rest as unknown as TrafficDay
}

// ---------------------------------------------------------------------------
// Live view
// ---------------------------------------------------------------------------

export interface LiveVisitor {
  path: string | null
  page: string
  activity: string
  detail: string | null
  device: string | null
  country: string | null
  ref: string | null
  logged: boolean
  pages: number
  onSite: number
  idle: number
}

export interface LiveEvent {
  ts: string
  type: string
  path: string | null
  country: string | null
  device: string | null
  ref: string | null
  props: Record<string, unknown>
}

export interface LiveSnapshot {
  now: string
  active2: number
  active5: number
  active30: number
  today: number
  activities: Array<{ activity: string; n: number }>
  visitors: LiveVisitor[]
  recent: LiveEvent[]
  perMinute: Array<{ minute: string; n: number }>
}

/** Who is on the site right now and what they do: presence rows of the last hour plus the newest events. */
export async function loadLive(): Promise<LiveSnapshot> {
  const db = getAdminDb()
  const now = Date.now()
  const nowMinute = Math.floor(now / 60_000)
  const [presence, today, recent] = await Promise.all([
    db.collection(PRESENCE).where('lastSeen', '>', new Date(now - 60 * 60_000))
      .select('path', 'activity', 'detail', 'device', 'country', 'visitRef', 'uid', 'pages', 'visitStart', 'lastSeen', 'mins')
      .limit(2000).get(),
    db.collection(PRESENCE).where('day', '==', pragueDay()).count().get(),
    db.collection(EVENTS).orderBy('ts', 'desc').limit(30)
      .select('ts', 'type', 'path', 'country', 'device', 'ref', 'props').get(),
  ])

  const perMinute = new Map<number, number>()
  const rows = presence.docs.map((doc) => {
    const data = doc.data()
    const lastSeen = toDate(data.lastSeen)?.getTime() ?? 0
    const visitStart = toDate(data.visitStart)?.getTime() ?? lastSeen
    // Heartbeats land about every two minutes; fill one- and two-minute holes so a
    // visitor who stayed shows as present in every minute in between.
    const mins = (Array.isArray(data.mins) ? data.mins : []).filter((m: unknown): m is number => typeof m === 'number').sort((a: number, b: number) => a - b)
    const covered = new Set<number>()
    mins.forEach((m: number, i: number) => {
      covered.add(m)
      const next = mins[i + 1]
      if (next !== undefined && next - m <= 3) for (let k = m + 1; k < next; k++) covered.add(k)
    })
    covered.forEach((m) => { if (m > nowMinute - 60) perMinute.set(m, (perMinute.get(m) ?? 0) + 1) })
    return {
      lastSeen,
      visitor: {
        path: data.path ?? null,
        page: pageTemplate(data.path),
        activity: data.activity ?? 'browsing',
        detail: data.detail ?? null,
        device: data.device ?? null,
        country: data.country ?? null,
        ref: data.visitRef ?? null,
        logged: Boolean(data.uid),
        pages: Number(data.pages) || 0,
        onSite: Math.max(0, Math.round((lastSeen - visitStart) / 1000)),
        idle: Math.max(0, Math.round((now - lastSeen) / 1000)),
      } satisfies LiveVisitor,
    }
  })
  const within = (ms: number) => rows.filter((row) => now - row.lastSeen <= ms)
  const live = within(5 * 60_000).sort((a, b) => b.lastSeen - a.lastSeen)
  const activities = new Map<string, number>()
  live.forEach((row) => activities.set(row.visitor.activity, (activities.get(row.visitor.activity) ?? 0) + 1))

  return {
    now: new Date(now).toISOString(),
    active2: within(ACTIVE_GAP_MS).length,
    active5: live.length,
    active30: within(30 * 60_000).length,
    today: today.data().count,
    activities: [...activities.entries()].map(([activity, n]) => ({ activity, n })).sort((a, b) => b.n - a.n),
    visitors: live.slice(0, 60).map((row) => row.visitor),
    recent: recent.docs.map((doc) => {
      const data = doc.data()
      return {
        ts: (toDate(data.ts) ?? new Date()).toISOString(),
        type: String(data.type ?? ''),
        path: data.path ?? null,
        country: data.country ?? null,
        device: data.device ?? null,
        ref: data.ref ?? null,
        props: data.props && typeof data.props === 'object' ? data.props : {},
      }
    }),
    perMinute: Array.from({ length: 60 }, (_, i) => {
      const minute = nowMinute - 59 + i
      return { minute: new Date(minute * 60_000).toISOString(), n: perMinute.get(minute) ?? 0 }
    }),
  }
}
