export function requestId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  return Array.from(bytes, (n, i) => ([4,6,8,10].includes(i) ? '-' : '') + n.toString(16).padStart(2, '0')).join('')
}

export type Attempt = { token: string; uid: string; selection: string; at: number }
const key = 'subtitlebot.running.v1'
const expiry = 86400000

export function readAttempt(text: string | null, uid: string, selection: string, now = Date.now()): Attempt | null {
  try {
    const item = JSON.parse(text || 'null')
    if (item?.uid !== uid || !/^[a-f0-9-]{36}$/i.test(item.token) ||
        !Number.isSafeInteger(item.at) || item.at > now || now - item.at >= expiry ||
        (selection && selection !== item.selection)) return null
    return item
  } catch { return null }
}

export function runningTranslation(uid: string, selection: string) {
  for (const storage of ['sessionStorage', 'localStorage'] as const) {
    try {
      const item = readAttempt(window[storage].getItem(key), uid, selection)
      if (item) return item
    } catch { /* blocked storage */ }
  }
  return null
}

export function rememberAttempt(attempt: Attempt) {
  // A small pointer survives even if the subtitle draft exceeds the tab quota.
  for (const storage of ['sessionStorage','localStorage'] as const) {
    try { window[storage].setItem(key, JSON.stringify(attempt)) } catch {}
  }
}

export function forgetAttempt(token: string) {
  for (const storage of ['sessionStorage','localStorage'] as const) {
    try {
      const target = window[storage]
      if (JSON.parse(target.getItem(key) || 'null')?.token === token) target.removeItem(key)
    } catch {}
  }
}

export class RequestRejected extends Error {}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timer)
      window.removeEventListener('online', finish)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, ms)
    window.addEventListener('online', finish)
    signal.addEventListener('abort', finish)
  })
}

export async function recoverTranslation(token: string, request: (path: string, init?: RequestInit) => Promise<Response>, signal: AbortSignal,
  sleep = wait, now = Date.now) {
  const started = now()
  let found = false
  let misses = 0
  for (let i = 0; i < 54 && now() - started < 330000 && !signal.aborted; i++) {
    const timeout = new AbortController()
    const stop = () => timeout.abort()
    signal.addEventListener('abort', stop)
    const timer = setTimeout(stop, 12000)
    try {
      const response = await request('/api/translation-history/recover', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attempt: token }), cache: 'no-store',
        signal: timeout.signal,
      })
      if (response.status === 401 || response.status === 403) return { status: 'unconfirmed' as const }
      if (response.status === 404 && !found && ++misses >= 5) return { status: 'missing' as const }
      if (response.ok) {
        const data = await response.json()
        if (data.status === 'failed') return { status: 'failed' as const }
        if (data.status === 'completed' && data.translatedContent) return { status: 'completed' as const, data }
        if (data.status === 'processing') found = true
      }
    } catch { /* A disconnected phone may still be offline. */ }
    finally { clearTimeout(timer); signal.removeEventListener('abort', stop) }
    if (!signal.aborted) await sleep(Math.min(8000, 1500 + i * 750), signal)
  }
  return { status: 'unconfirmed' as const }
}
