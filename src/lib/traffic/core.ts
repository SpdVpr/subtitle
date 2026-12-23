/**
 * First-party, cookieless traffic analytics: the pure parts (validation of the
 * incoming events, the daily-rotating visitor id, page grouping and the daily
 * aggregation). No Firestore in here, so it runs in plain Node for
 * scripts/test-traffic.mjs.
 *
 * Nothing is stored on the visitor's device. The IP address is only used,
 * together with the user agent and a secret that changes every day, to compute
 * a hash that cannot be linked across days.
 */
import { createHash } from 'node:crypto'

const FLOW_EVENTS = [
  'payment_step','locale_view','locale_accept','locale_dismiss','locale_select',
  'recovery_start', 'recovery_done', 'recovery_failed', 'recovery_unconfirmed',
  'translator_open', 'translator_pause', 'translator_resume', 'translator_exit', 'file_removed', 'upload_error',
  'language_open', 'language_pick', 'language_dismiss', 'variant_change', 'quality_change',
  'signup_view', 'signup_click', 'signin_click', 'verify_view', 'verify_click', 'start_view',
  'google_login_start','google_login_error','google_record_error','google_email_fallback','verify_restore','verify_restore_miss','verify_same_tab','verify_no_session',
  'continue_selected','continue_cancel','continue_media','continue_invalid','continue_archive','continue_visible','purchase_visible',
  'continue_episode','continue_prices','continue_view','continue_browse','continue_ready','continue_search','continue_cost','continue_pack',
  'translator_nav', 'signup_form_start', 'signup_error',
  'missing_file','os_manual_open','os_manual_ready','os_manual_done','os_target_open','os_target_pick','os_target_dismiss','os_episode_start', 'batch_ready', 'batch_file_done', 'batch_file_fail', 'batch_download',
  'quiz_view', 'quiz_answer', 'quiz_next', 'quiz_click', 'anime_open', 'anime_files', 'anime_download', 'pack_click',
] as const

export const EVENT_TYPES = [
  ...FLOW_EVENTS,
  'page_view', 'ping', 'web_vitals',
  // translation
  'sample_invite','sample_start','sample_done','sample_download','sample_offer','sample_checkout','sample_return','sample_finish','sample_full',
  'translate_intent', 'file_upload', 'file_ready', 'translation_start', 'translation_done', 'translation_fail', 'download', 'batch_start',
  // finding subtitles
  'search', 'search_open', 'source_import', 'source_offer', 'catalog_check', 'catalog_open', 'catalog_translate',
  'archive_select', 'subtitle_share', 'subtitle_help',
  'import_reused', 'import_ready', 'import_quota', 'import_failed',
  // tools
  'generation_offer','generation_click','generation_ready','generation_preview','generation_sample_done',
  'generation_start','generation_done','generation_download','generation_error',
  'generation_store','generation_translate','generation_translated',
  'generation_select','generation_step','generation_stop','generation_rating',
  'tool_use', 'tool_export', 'video_tool', 'overlay_open',
  // account
  'signup_start', 'signup', 'email_verified', 'login',
  // On-site purchases and return visits
  'credit_shortfall', 'pack_offer', 'pack_selected', 'checkout_error', 'payment_pending',
  'draft_resumed', 'resumed_start', 'resumed_done', 'next_file', 'next_episode', 'season_offer',
  'title_follow', 'search_saved', 'saved_open',
  // money
  'pricing_view', 'checkout', 'purchase',
  'feedback',
  'rating_view','rating_saved','rating_reason','rating_comment',
] as const
export type TrafficEventType = typeof EVENT_TYPES[number]

/**
 * Things a visitor did on purpose: the "tried something" step of the funnel.
 * catalog_check is left out because the title page runs it on its own for the
 * visitor's language.
 */
export const ACTION_TYPES: readonly string[] = [
  'file_upload', 'translation_start', 'batch_start', 'download',
  'search', 'search_open', 'source_import', 'catalog_open', 'catalog_translate',
  'archive_select', 'subtitle_share', 'subtitle_help',
  'tool_use', 'tool_export', 'video_tool', 'overlay_open',
  'generation_click','generation_select','generation_ready','generation_preview','generation_start','generation_download',
  'pack_offer', 'pack_selected', 'next_file', 'next_episode', 'season_offer', 'title_follow', 'search_saved', 'saved_open',
]

/** Activities the page itself reports (the path alone cannot tell). */
const CLIENT_ACTIVITIES = new Set(['translating'])

const BOT_UA = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|embedly|quora|whatsapp|telegram|discord|curl|wget|python|node-fetch|axios|go-http|java\/|httpclient|monitor|uptime|pingdom|vercel|phantomjs|selenium|puppeteer|playwright/i
const OWN_HOSTS = /(^|\.)subtitlebot\.com$|\.vercel\.app$|^localhost$|^127\.0\.0\.1$/
const MAX_EVENTS = 25
/** Batches leave within 15 s; anything much older is a sleeping tab or a wrong clock. */
const MAX_EVENT_AGE_MS = 60_000
const MAX_PROPS = 14
const PRAGUE = 'Europe/Prague'

export interface IncomingEvent {
  type: TrafficEventType
  path: string | null
  refHost: string | null
  utm: string | null
  props: Record<string, string | number | boolean>
  /** How long the event waited in the browser before it was sent, in ms. */
  age: number
}

export function isBot(userAgent: string): boolean {
  return !userAgent || BOT_UA.test(userAgent)
}

// Formatters are costly to create and the day rollup calls these per event.
const DAY_FORMAT = new Intl.DateTimeFormat('en-CA', { timeZone: PRAGUE, year: 'numeric', month: '2-digit', day: '2-digit' })
const HOUR_FORMAT = new Intl.DateTimeFormat('en-GB', { timeZone: PRAGUE, hour: '2-digit', hourCycle: 'h23' })

/** Prague calendar day, so a "day" in the stats matches the owner's day. */
export function pragueDay(date = new Date()): string {
  return DAY_FORMAT.format(date)
}

export function pragueHour(date: Date): number {
  return Number(HOUR_FORMAT.format(date)) % 24
}

/** The UTC instant at which a Prague calendar day starts. */
export function pragueDayStart(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  const guess = Date.UTC(y, m - 1, d)
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: PRAGUE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(guess))
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const wall = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'))
  return new Date(guess - (wall - guess))
}

export function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10)
}

export function visitorId(ip: string, userAgent: string, day: string, secret: string): string {
  const daySalt = createHash('sha256').update(`${secret}|${day}`).digest('hex')
  return createHash('sha256').update(`${daySalt}|${ip}|${userAgent}`).digest('hex').slice(0, 16)
}

function cleanString(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().slice(0, max)
  return trimmed || null
}

/** Lower-case token for ids such as a language code or a tool name. */
export function cleanToken(value: unknown, max = 40): string | null {
  const raw = cleanString(value, max)
  if (!raw) return null
  const token = raw.toLowerCase().replace(/[^a-z0-9._/-]/g, '')
  return token || null
}

export function refHostOf(value: unknown): string | null {
  const raw = cleanString(value, 300)
  if (!raw) return null
  try {
    const host = new URL(raw).hostname.replace(/^www\./, '').toLowerCase()
    return host && !OWN_HOSTS.test(host) ? host.slice(0, 80) : null
  } catch {
    return null
  }
}

function cleanProps(raw: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [key, value] of Object.entries(raw as Record<string, unknown>).slice(0, MAX_PROPS)) {
    if (!/^[a-z_]{1,24}$/.test(key)) continue
    if (typeof value === 'boolean') out[key] = value
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = Math.round(value * 100) / 100
    else if (typeof value === 'string' && value.length > 0) out[key] = value.slice(0, 80)
  }
  return out
}

// Closed vocabulary for interaction events. Never persist typed search strings,
// account fields, subtitle text, filenames, authentication tokens or quiz answers.
const flowTypes = new Set<string>([...FLOW_EVENTS, 'file_ready','translation_start','batch_start'])
const flowValues: Record<string, readonly string[]> = {
  stage:['intent','created','retry','popup','redirect','departed','unload_back','cancel','return','confirmed','pending','error','fallback','file',
    'exit_view','exit_price','exit_method','exit_loading','exit_declined','exit_later','exit_other'],
  mode: ['single','batch'], auth: ['loading','guest','verified','unverified'],
  model: ['standard','premium'], next: ['standard','premium'], side: ['source','target'],
  step: ['file','checking','target','source_picker','target_picker','register','login','verify','credits','ready','processing','error','done','download'],
  last: ['language_open','language_pick','language_dismiss','quality_change','variant_change','signup_click','signin_click','verify_click','translation_start','batch_start'],
  phase:['init','popup','profile','check','record'],
  method: ['google','email'], reason: ['expired','blocked','network','unsupported','configuration','account','throttled','denied','unavailable','permissions','failed','validation','cancelled','navigation','pagehide','restore','missing','replaced','unreadable','storage','owner','format','media','image','archive','encoding','invalid','empty','size','many','other'],
  source: ['upload','catalog','restored','anime','store','translator','next-file','batch'],
  format: ['srt','zip'], placement: ['teaser','footer','live','dashboard'],
  destination: ['twitch','youtube','kick','live','ultiquiz','register','login'],
}

function flowProps(raw: unknown) {
  const values = cleanProps(raw)
  for (const [k,v] of Object.entries(values)) {
    if (typeof v === 'string') {
      if ((k === 'flow' || k === 'os') && /^[a-f0-9]{16}$/.test(v)) continue
      if (k === 'from' && ['subtitle-search','subtitle-search-missing','subtitle-catalog','subtitle-catalog-table'].includes(v)) continue
      if (['target','from','to','code','source'].includes(k) && /^(?:auto|[a-z]{2,3}(?:-[a-zA-Z]{2,4})?)$/.test(v)) continue
      if (Object.hasOwn(flowValues,k) && flowValues[k].includes(v)) continue
    }
    if (typeof v === 'number' && ['ms','ready_ms','seq','part','count','available','credits','kb','files'].includes(k) && v >= 0 && v <= 86400000) continue
    if (typeof v === 'boolean' && ['separate','changed','filtered','free','empty'].includes(k)) continue
    delete values[k]
  }
  return values
}

// A selection ID is random and discarded on removal. No names, titles or error messages.
const videoFields: Record<string, readonly string[]> = {
  from: ['translator','search','results','catalog','catalog-results','season-results','anime','anime-results'],
  step: ['safe_reader','first_part','restored','reconnecting','mp3_fallback','handoff','handoff_lost','reading','signin','register','login','verify','verify_click','full_request','account_ready','balance','credits',
    'quote','language','quality','encoding','transcribing','translating','download','remove','offline','translator_offline'],
  reason: ['access','empty','decode','encode','track','format','codec','duration','audio','credits','account','offline','provider','preview',
    'limit','translation','unconfirmed','trial','restart','busy','storage','network','balance','translator_offline','expired','versions'],
  format: ['mkv','mp4','webm','mov','avi','m4a','mp3','wav','ogg','flac','aac','other'],
  codec: ['dts','aac','ac3','eac3','mp3','opus','vorbis','flac','pcm','other'],
  model: ['standard','premium'], mode: ['preview','free','paid'],
}
function videoProps(raw:unknown) {
  const props=cleanProps(raw)
  for (const [k,v] of Object.entries(props)) {
    if (typeof v==='string') {
      if (k==='flow' && /^[a-f0-9]{16}$/.test(v)) continue
      if ((k==='to'||k==='detected') && /^[a-z]{2,3}(-[a-zA-Z]{2,4})?$/.test(v)) continue
      if (Object.hasOwn(videoFields,k) && videoFields[k].includes(v)) continue
    }
    if (typeof v==='boolean' && ['complete','translated','automatic','free','speech','retry','sample','guest'].includes(k)) continue
    if (typeof v==='number' && ['minutes','sec','part','parts','credits','stars','order'].includes(k) && v>=0 && v<=86400) continue
    delete props[k]
  }
  return props
}

/** Validates the client batch; unknown event types and junk are dropped. */
export function parseEvents(raw: unknown): IncomingEvent[] {
  if (!Array.isArray(raw)) return []
  const events: IncomingEvent[] = []
  for (const item of raw.slice(0, MAX_EVENTS)) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    if (typeof record.t !== 'string' || !(EVENT_TYPES as readonly string[]).includes(record.t)) continue
    const path = cleanString(record.p, 200)
    events.push({
      type: record.t as TrafficEventType,
      path: path && path.startsWith('/') ? path.split(/[?#]/)[0] : null,
      refHost: refHostOf(record.r),
      utm: cleanString(record.s, 40)?.toLowerCase().replace(/[^a-z0-9._-]/g, '') || null,
      props: record.t.startsWith('generation_') ? videoProps(record.props) :
        flowTypes.has(record.t) ? flowProps(record.props) : cleanProps(record.props),
      age: typeof record.o === 'number' && record.o > 0 ? Math.min(Math.round(record.o), MAX_EVENT_AGE_MS) : 0,
    })
  }
  return events
}

/** Router cleanup can run after a new page_view within the same beacon. The
 * departure belongs to the old route but must not overwrite live presence. */
export function presenceEvent(events: IncomingEvent[]) {
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].type !== 'translator_exit' && events[i].type !== 'translator_pause') return events[i]
  }
}

export function deviceOf(value: unknown): string | null {
  return value === 'mobile' || value === 'tablet' || value === 'desktop' ? value : null
}

export function langOfPath(path: string | null | undefined) {
  return path?.match(/^\/(cs|id|ar|es|fr|pt-br)(?:\/|$)/)?.[1] || 'en'
}

export function stripLocale(path: string): string {
  return path.replace(/^\/(?:cs|id|ar|es|fr|pt-br)(?=\/|$)/, '') || '/'
}

/** "/subtitles/movie/inception-2010" -> "movie/inception-2010" (either locale). */
export function catalogTitleOf(path: string | null | undefined): string | null {
  const match = path?.match(/^(?:\/(?:cs|id|ar|es|fr|pt-br))?\/subtitles\/(movie|tv)\/([a-z0-9-]{1,100}(?:\/season-\d{1,3}(?:\/episode-\d{1,4})?)?)\/?$/)
  if (match?.[1] === 'movie' && match[2].includes('/')) return null
  return match ? `${match[1]}/${match[2]}` : null
}

/** Groups the thousands of catalog title pages into one row per type; everything else stays as is. */
export function pageTemplate(path: string | null | undefined): string {
  if (!path) return '/'
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path
  const match = clean.match(/^(\/(?:cs|id|ar|es|fr|pt-br))?\/subtitles\/([^/]+)\/[^/]+/)
  if (match) return `${match[1] ?? ''}/subtitles/${match[2]}/…`
  return clean.slice(0, 80) || '/'
}

/** What a visitor is doing, for the live view: what the page reports wins, otherwise the page. */
export function activityOf(path: string | null, clientActivity?: unknown, clientDetail?: unknown): { activity: string; detail: string | null } {
  if (typeof clientActivity === 'string' && CLIENT_ACTIVITIES.has(clientActivity)) {
    return { activity: clientActivity, detail: cleanToken(clientDetail, 20) }
  }
  const p = stripLocale(path ?? '/')
  const title = catalogTitleOf(path)
  if (title) return { activity: 'catalog_title', detail: title }
  if (p === '/') return { activity: 'home', detail: null }
  if (p.startsWith('/translate')) return { activity: 'translator', detail: null }
  if (p === '/generate-subtitles') return { activity: 'tool', detail: 'transcription' }
  if (p.startsWith('/batch')) return { activity: 'batch', detail: null }
  if (p.startsWith('/subtitles-search')) return { activity: 'search', detail: null }
  if (p.startsWith('/subtitles')) return { activity: 'catalog', detail: null }
  if (p.startsWith('/tools')) return { activity: 'tool', detail: p.split('/')[2] || null }
  if (/^\/(video-tools|subtitle-popup|preview)/.test(p)) return { activity: 'video', detail: null }
  if (p.startsWith('/subtitle-editor')) return { activity: 'editor', detail: null }
  if (p.startsWith('/pricing') || p.startsWith('/buy-credits')) return { activity: 'pricing', detail: null }
  if (p.startsWith('/success')) return { activity: 'paid', detail: null }
  if (/^\/(login|register|forgot-password|verify-email)/.test(p)) return { activity: 'auth', detail: null }
  if (/^\/(dashboard|statistics|analytics|my-feedback)/.test(p)) return { activity: 'account', detail: null }
  if (p.startsWith('/guides')) return { activity: 'guides', detail: null }
  if (p.startsWith('/live')) return { activity: 'quiz_stream', detail: null }
  if (/^\/(feedback|contact)/.test(p)) return { activity: 'contact', detail: null }
  return { activity: 'browsing', detail: null }
}

const SOURCE_GROUPS: Array<[RegExp, string]> = [
  [/^com\.google\.android\.googlequicksearchbox$/, 'google'],
  [/^com\.google\.android\./, 'android app'],
  [/(^|\.)google\.[a-z.]+$/, 'google'],
  [/(^|\.)bing\.com$/, 'bing'],
  [/(^|\.)duckduckgo\.com$/, 'duckduckgo'],
  [/(^|\.)yandex\.[a-z.]+$/, 'yandex'],
  [/(^|\.)yahoo\.[a-z.]+$/, 'yahoo'],
  [/(^|\.)seznam\.cz$/, 'seznam'],
  [/(^|\.)ecosia\.org$/, 'ecosia'],
  [/(^|\.)brave\.com$/, 'brave search'],
  [/(^|\.)(chatgpt\.com|openai\.com)$/, 'chatgpt'],
  [/(^|\.)perplexity\.ai$/, 'perplexity'],
  [/(^|\.)(gemini\.google\.com|bard\.google\.com)$/, 'gemini'],
  [/(^|\.)(facebook\.com|fb\.com)$/, 'facebook'],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'x'],
  [/(^|\.)reddit\.com$/, 'reddit'],
  [/(^|\.)youtube\.com$/, 'youtube'],
]

/** Where a visit came from: campaign tag, else the grouped referrer, else "(direct)". */
export function sourceOf(refHost: string | null | undefined, utm: string | null | undefined): string {
  if (utm) return `utm:${utm}`
  if (!refHost) return '(direct)'
  for (const [pattern, name] of SOURCE_GROUPS) {
    if (pattern.test(refHost)) return name
  }
  return refHost
}

// ---------------------------------------------------------------------------
// Daily aggregation
// ---------------------------------------------------------------------------

export interface EventRow {
  visitor: string
  type: string
  path: string | null
  ts: number
  sequence?: number
  device?: string | null
  props: Record<string, unknown>
}

export interface PresenceRow {
  visitor: string
  uid: string | null
  device: string | null
  country: string | null
  blang: string | null
  landing: string | null
  ref: string | null
  utm: string | null
  active: number
  visits: number
}

/** Counted from the app's own collections, not from the events. */
export interface DbDay {
  signups: number
  jobsDone: number
  jobsFailed: number
  freeJobs: number
  translators: number
  purchases: number
  buyers: number
  revenue: number
}

/** Visitors of a group: all, tried something, started a translation, signed up. */
export interface Conv { v: number; act: number; tr: number; su: number }
/** Page views and visitors of a page. */
export interface PageStat { n: number; v: number }

export interface TrafficDay {
  generation?: import('./generation').GenerationReport
  day: string
  visitors: number
  visits: number
  pageViews: number
  logged: number
  acted: number
  activeSec: number
  engaged: number
  bounced: number
  counts: Record<string, number>
  uniq: Record<string, number>
  activeBuckets: Record<string, number>
  sources: Record<string, Conv>
  landings: Record<string, Conv>
  devices: Record<string, number>
  countries: Record<string, number>
  langs: Record<string, number>
  blangs: Record<string, number>
  pages: Record<string, PageStat>
  titles: Record<string, number>
  hours: number[]
  targets: Record<string, number>
  tools: Record<string, number>
  searchLangs: Record<string, number>
  searchEmpty: number
  catalogStatus: Record<string, number>
  catalogMissing: Record<string, number>
  signupMethods: Record<string, number>
  googleIssues?: Record<string,number>
  restoreIssues?: Record<string,number>
  failReasons: Record<string, number>
  intents: Record<string, number>
  db: DbDay | null
  performance?: Record<string, Record<string, { good: number; n: number }>>
  journeys?: { days: number; devices: Record<string, Journey> }
}

/** One visitor sitting with a visible tab all night must not skew the average. */
const ACTIVE_CAP_SEC = 3 * 3600
export const ACTIVE_BUCKETS: Array<[string, number]> = [
  ['0–10 s', 10], ['10–30 s', 30], ['30 s–2 min', 120], ['2–5 min', 300], ['5–15 min', 900], ['15+ min', Infinity],
]
export const OTHER = '(ostatní)'

function bump(record: Record<string, number>, key: string | null | undefined, by = 1): void {
  const k = key || '?'
  record[k] = (record[k] ?? 0) + by
}

/** Keeps the n biggest keys and folds the rest into OTHER, so shares still add up. */
export function topN<T>(record: Record<string, T>, n: number, size: (value: T) => number, add: (a: T, b: T) => T): Record<string, T> {
  const entries = Object.entries(record).sort((a, b) => size(b[1]) - size(a[1]))
  if (entries.length <= n) return Object.fromEntries(entries)
  const out: Record<string, T> = Object.fromEntries(entries.slice(0, n))
  let rest: T | null = null
  for (const [, value] of entries.slice(n)) rest = rest === null ? value : add(rest, value)
  if (rest !== null) out[OTHER] = out[OTHER] === undefined ? rest : add(out[OTHER], rest)
  return out
}

const topCounts = (record: Record<string, number>, n: number) => topN(record, n, (v) => v, (a, b) => a + b)
const addConv = (a: Conv, b: Conv): Conv => ({ v: a.v + b.v, act: a.act + b.act, tr: a.tr + b.tr, su: a.su + b.su })
const addPage = (a: PageStat, b: PageStat): PageStat => ({ n: a.n + b.n, v: a.v + b.v })
const str = (value: unknown, max = 60): string | null => (typeof value === 'string' && value ? value.slice(0, max) : null)

export function emptyDay(day: string): TrafficDay {
  return {
    day, visitors: 0, visits: 0, pageViews: 0, logged: 0, acted: 0, activeSec: 0, engaged: 0, bounced: 0,
    counts: {}, uniq: {}, activeBuckets: {}, sources: {}, landings: {}, devices: {}, countries: {}, langs: {}, blangs: {},
    pages: {}, titles: {}, hours: Array(24).fill(0), targets: {}, tools: {}, searchLangs: {}, searchEmpty: 0,
    catalogStatus: {}, catalogMissing: {}, googleIssues: {}, signupMethods: {}, failReasons: {}, intents: {}, db: null,
  }
}

// Each step requires all previous steps for the same daily visitor. The
// server timestamp is shared by a batch, so retain the original array order.
const paths = {
  translate: ['translate_intent', 'file_ready', 'translation_start', 'translation_done', 'download'],
  buy: ['pricing_view', 'checkout', 'purchase'],
  resume: ['draft_resumed', 'resumed_start', 'resumed_done'],
  saved: ['saved_open', 'translation_start', 'translation_done'],
} as const
export type Journey = Record<keyof typeof paths, number[]>
const flows = Object.keys(paths) as (keyof Journey)[]
const relevant = new Set<string>(Object.values(paths).flat())
function emptyJourney(): Journey {
  return { translate: [0, 0, 0, 0, 0], buy: [0, 0, 0], resume: [0, 0, 0], saved: [0, 0, 0] }
}

export function orderedJourneys(events: EventRow[]) {
  const devices: Record<string, Journey> = { all: emptyJourney() }
  const visitors = new Map<string, { device: string; step: Record<keyof Journey, number> }>()
  const rows = events.filter(e => e.visitor && relevant.has(e.type))
    .sort((a, b) => a.ts - b.ts || (a.sequence ?? 0) - (b.sequence ?? 0))
  for (const row of rows) {
    let v = visitors.get(row.visitor)
    if (!v) {
      v = { device: deviceOf(row.device) || 'unknown', step: { translate: 0, buy: 0, resume: 0, saved: 0 } }
      visitors.set(row.visitor, v)
    }
    const group = devices[v.device] ??= emptyJourney()
    for (const key of flows) {
      const i = v.step[key]
      if (row.type !== paths[key][i]) continue
      v.step[key]++
      devices.all[key][i]++
      group[key][i]++
    }
  }
  return { days: 1, devices }
}

/** Everything the admin page shows about one day, from that day's events and presence rows. */
export function aggregateDay(day: string, events: EventRow[], presence: PresenceRow[], db: DbDay | null = null): TrafficDay {
  const out = emptyDay(day)
  out.db = db
  out.journeys = orderedJourneys(events)
  out.performance = {}
  const byType = new Map<string, Set<string>>()
  const pageVisitors = new Map<string, Set<string>>()
  const pagesOf = new Map<string, number>()
  const acted = new Set<string>()

  for (const event of events) {
    bump(out.counts, event.type)
    let set = byType.get(event.type)
    if (!set) byType.set(event.type, (set = new Set()))
    set.add(event.visitor)
    if (ACTION_TYPES.includes(event.type)) acted.add(event.visitor)
    const props = event.props ?? {}

    switch (event.type) {
      case 'page_view': {
        out.pageViews += 1
        pagesOf.set(event.visitor, (pagesOf.get(event.visitor) ?? 0) + 1)
        const template = pageTemplate(event.path)
        const stat = (out.pages[template] ??= { n: 0, v: 0 })
        stat.n += 1
        let seen = pageVisitors.get(template)
        if (!seen) pageVisitors.set(template, (seen = new Set()))
        if (!seen.has(event.visitor)) {
          seen.add(event.visitor)
          stat.v += 1
        }
        const title = catalogTitleOf(event.path)
        if (title) bump(out.titles, title)
        out.hours[pragueHour(new Date(event.ts))] += 1
        break
      }
      case 'web_vitals': {
        if (event.device !== 'mobile') break
        const page = String(props.page)
        if (!['translate', 'search', 'catalog', 'other'].includes(page)) break
        const metrics = out.performance[page] ??= {}
        // Milliseconds for LCP / INP and thousandths for CLS.
        for (const [k, limit] of Object.entries({ lcp: 2500, inp: 200, cls: 100 })) {
          const value = props[k]
          if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue
          const metric = metrics[k] ??= { good: 0, n: 0 }
          metric.n++
          if (value <= limit) metric.good++
        }
        break
      }
      case 'translation_start':
        bump(out.targets, str(props.to, 20))
        break
      case 'translation_fail':
        bump(out.failReasons, str(props.error, 60))
        break
      case 'translate_intent':
        bump(out.intents, str(props.from, 40))
        break
      case 'tool_use':
        bump(out.tools, str(props.tool, 30))
        break
      case 'search':
        bump(out.searchLangs, str(props.lang, 20))
        if (Number(props.displayed ?? props.results) === 0) out.searchEmpty += 1
        break
      case 'catalog_check': {
        const status = str(props.status, 20)
        bump(out.catalogStatus, status)
        if (status === 'missing' || status === 'machine-only') bump(out.catalogMissing, `${str(props.title, 60) ?? '?'} · ${str(props.lang, 10) ?? '?'}`)
        break
      }
      case 'verify_restore_miss': {
        const reason=String(props.reason)
        const key=['expired','replaced','owner','storage','unreadable','missing'].includes(reason) ? reason : 'other'
        bump(out.restoreIssues??={},key+(event.device==='mobile'?'/mobile':'/other'))
        break
      }
      case 'google_login_error':
      case 'google_record_error':
      case 'signup_error': {
        if (event.type==='signup_error' && props.method!=='google') break
        const action=event.type==='signup_error'?'register':event.type==='google_login_error'?'login':'record'
        const phase=flowValues.phase.includes(String(props.phase)) ? String(props.phase) : 'legacy'
        const reason=flowValues.reason.includes(String(props.reason)) ? String(props.reason) : 'failed'
        bump(out.googleIssues!,[action,phase,reason].join('/'))
        break
      }
      case 'signup':
        bump(out.signupMethods, str(props.method, 20))
        break
    }
  }

  for (const [type, set] of byType) out.uniq[type] = set.size
  const visitors = byType.get('page_view') ?? new Set<string>()
  const translated = byType.get('translation_start') ?? new Set<string>()
  const signedUp = byType.get('signup') ?? new Set<string>()
  const presenceOf = new Map(presence.map((row) => [row.visitor, row]))
  out.visitors = visitors.size

  for (const visitor of visitors) {
    const row = presenceOf.get(visitor)
    const active = Math.min(ACTIVE_CAP_SEC, Math.max(0, Math.round(row?.active ?? 0)))
    const pages = pagesOf.get(visitor) ?? 0
    out.visits += Math.max(1, row?.visits ?? 1)
    out.activeSec += active
    if (active >= 30) out.engaged += 1
    if (pages <= 1 && active < 10) out.bounced += 1
    if (row?.uid) out.logged += 1
    if (acted.has(visitor)) out.acted += 1
    bump(out.activeBuckets, ACTIVE_BUCKETS.find(([, limit]) => active < limit)?.[0])
    bump(out.devices, row?.device)
    bump(out.countries, row?.country)
    bump(out.langs, langOfPath(row?.landing))
    bump(out.blangs, row?.blang)
    const flags: Conv = { v: 1, act: acted.has(visitor) ? 1 : 0, tr: translated.has(visitor) ? 1 : 0, su: signedUp.has(visitor) ? 1 : 0 }
    const source = sourceOf(row?.ref, row?.utm)
    out.sources[source] = addConv(out.sources[source] ?? { v: 0, act: 0, tr: 0, su: 0 }, flags)
    const landing = pageTemplate(row?.landing)
    out.landings[landing] = addConv(out.landings[landing] ?? { v: 0, act: 0, tr: 0, su: 0 }, flags)
  }

  // Keep the day document small: long tails fold into OTHER.
  const byVisitors = (c: Conv) => c.v
  out.sources = topN(out.sources, 40, byVisitors, addConv)
  out.landings = topN(out.landings, 40, byVisitors, addConv)
  out.pages = topN(out.pages, 80, (p) => p.n, addPage)
  out.countries = topCounts(out.countries, 40)
  out.blangs = topCounts(out.blangs, 30)
  out.titles = topCounts(out.titles, 80)
  out.targets = topCounts(out.targets, 50)
  out.tools = topCounts(out.tools, 30)
  out.searchLangs = topCounts(out.searchLangs, 30)
  out.catalogMissing = topCounts(out.catalogMissing, 60)
  out.failReasons = topCounts(out.failReasons, 20)
  out.intents = topCounts(out.intents, 30)
  return out
}

/** Adds numbers, number arrays and nested records of b into a. */
function sumInto(a: Record<string, unknown>, b: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(b)) {
    if (typeof value === 'number') {
      a[key] = (typeof a[key] === 'number' ? (a[key] as number) : 0) + value
    } else if (Array.isArray(value)) {
      const target = Array.isArray(a[key]) ? (a[key] as number[]) : (a[key] = [])
      value.forEach((n, i) => { target[i] = (target[i] ?? 0) + (Number(n) || 0) })
    } else if (value && typeof value === 'object') {
      const target = a[key] && typeof a[key] === 'object' ? (a[key] as Record<string, unknown>) : (a[key] = {})
      sumInto(target as Record<string, unknown>, value as Record<string, unknown>)
    }
  }
}

/** Range totals: "visitors" become visitor-days, like everywhere in these stats. */
export function mergeDays(days: TrafficDay[], label = 'range'): TrafficDay {
  const out = emptyDay(label) as unknown as Record<string, unknown>
  let db: DbDay | null = null
  for (const day of days) {
    const { day: _day, db: dayDb, ...rest } = day
    sumInto(out, rest as unknown as Record<string, unknown>)
    if (dayDb) {
      db ??= { signups: 0, jobsDone: 0, jobsFailed: 0, freeJobs: 0, translators: 0, purchases: 0, buyers: 0, revenue: 0 }
      sumInto(db as unknown as Record<string, unknown>, dayDb as unknown as Record<string, unknown>)
    }
  }
  const merged = out as unknown as TrafficDay
  merged.db = db
  if (db) db.revenue = Math.round(db.revenue * 100) / 100
  return merged
}
