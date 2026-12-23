'use client'

/**
 * Cookieless first-party analytics (see /api/a). Events are queued and sent in
 * small batches with sendBeacon; nothing is stored on the device except the
 * optional opt-out flag the admin page sets ("do not measure this browser").
 */
type PropValue = string | number | boolean | null | undefined
export type TrafficProps = Record<string, PropValue>

interface QueuedEvent {
  t: string
  p: string
  r?: string
  s?: string
  props?: Record<string, string | number | boolean>
  at: number
}

export const OPT_OUT_KEY = 'subtitlebot-no-track'
export const DEV_TRACK_KEY = 'subtitlebot-track-dev'
const ENDPOINT = '/api/a'
/** Every batch is a billed function call, so wait for more events to join it. Leaving the page sends at once. */
const FLUSH_AFTER_MS = 15_000
/** The server accepts 25 events per batch (MAX_EVENTS in core.ts). */
const FLUSH_AT_EVENTS = 20

const queue: QueuedEvent[] = []
let timer: ReturnType<typeof setTimeout> | null = null
let userId: string | null = null
let activity: string | null = null
let activityDetail: string | null = null
let listening = false
let lastSentAt = 0

export function setTrafficUser(uid: string | null): void {
  userId = uid
}

/** What the page is doing that its address cannot tell (e.g. a translation running), for the live view. */
export function setTrafficActivity(name: string | null, detail: string | null = null): void {
  activity = name
  activityDetail = name ? detail : null
}

/** Milliseconds since the last batch left this page. */
export function sinceLastSend(): number {
  return Date.now() - lastSentAt
}

/** Opted out on the admin page, an automated browser, or a local dev server (it shares the production database). */
export function isOptedOut(): boolean {
  try {
    if (localStorage.getItem(OPT_OUT_KEY) === '1') return true
    if (navigator.webdriver) return true
    const local = /^(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d+\.\d+)$/.test(window.location.hostname)
    return local && localStorage.getItem(DEV_TRACK_KEY) !== '1'
  } catch {
    return false
  }
}

export function deviceType(): 'mobile' | 'tablet' | 'desktop' {
  const ua = navigator.userAgent
  if (/iPad|Tablet|PlayBook|Silk|Kindle/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'tablet'
  if (/Mobi|Android|iPhone|iPod/i.test(ua)) return 'mobile'
  const width = Math.min(window.innerWidth, screen.width || window.innerWidth)
  return width < 768 ? 'mobile' : width < 1100 ? 'tablet' : 'desktop'
}

function cleanProps(props?: TrafficProps): Record<string, string | number | boolean> | undefined {
  if (!props) return undefined
  const out: Record<string, string | number | boolean> = {}
  for (const [key, value] of Object.entries(props)) {
    if (value !== null && value !== undefined && value !== '') out[key] = value
  }
  return Object.keys(out).length ? out : undefined
}

/** Leaving or hiding the page closes the measured time with one last heartbeat. */
function onHide(): void {
  if (queue.length === 0 && sinceLastSend() > 15_000 && !isOptedOut()) {
    queue.push({ t: 'ping', p: window.location.pathname, at: Date.now() })
  }
  flush()
}

function listen(): void {
  if (listening || typeof window === 'undefined') return
  listening = true
  window.addEventListener('pagehide', onHide)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') onHide()
  })
}

export function flush(): void {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  if (queue.length === 0) return
  const now = Date.now()
  lastSentAt = now
  let browserLang: string | undefined
  try {
    browserLang = navigator.language?.slice(0, 2).toLowerCase()
  } catch {
    browserLang = undefined
  }
  const body = JSON.stringify({ u: userId, d: deviceType(), bl: browserLang, a: activity, ad: activityDetail, e: queue.splice(0, queue.length).map(({ at, ...event }) => ({ ...event, o: now - at })) })
  try {
    const blob = new Blob([body], { type: 'text/plain' })
    if (navigator.sendBeacon?.(ENDPOINT, blob)) return
  } catch {
    // fall back to fetch
  }
  void fetch(ENDPOINT, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => undefined)
}

/** Queue an event; it is sent within FLUSH_AFTER_MS or when the page hides, with its age so the stored time stays exact. */
export function track(type: string, props?: TrafficProps, extra?: { ref?: string; source?: string; path?: string }): void {
  if (typeof window === 'undefined' || isOptedOut()) return
  listen()
  queue.push({
    t: type,
    p: extra?.path ?? window.location.pathname,
    ...(extra?.ref ? { r: extra.ref } : {}),
    ...(extra?.source ? { s: extra.source } : {}),
    props: cleanProps(props),
    at: Date.now(),
  })
  if (queue.length >= FLUSH_AT_EVENTS) flush()
  else if (!timer) timer = setTimeout(flush, FLUSH_AFTER_MS)
}
