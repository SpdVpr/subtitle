import { createHmac, timingSafeEqual } from 'node:crypto'

// Only offer files returned by our search. Lifetime covers the shared search cache.
export function issueFileTicket(id: number, key: string, now = Date.now()): string | undefined {
  if (!Number.isSafeInteger(id) || id <= 0) return
  const payload = id + '.' + (now + 2 * 60 * 60 * 1000)
  return payload + '.' + sign(payload, key)
}

function sign(payload: string, key: string) {
  return createHmac('sha256', key).update('subtitlebot:os-import:v1:' + payload).digest('base64url')
}

export function readFileTicket(ticket: unknown, key: string, now = Date.now()): number | null {
  if (typeof ticket !== 'string' || !/^\d{1,16}\.\d{13}\.[\w-]{43}$/.test(ticket)) return null
  const [id, expiry, mac] = ticket.split('.')
  if (+expiry <= now || !timingSafeEqual(Buffer.from(mac), Buffer.from(sign(id + '.' + expiry, key)))) return null
  return +id
}

export type ImportLimit = 'daily' | 'rate' | 'local' | 'unknown'
export type ImportProbe = {
  status?: number
  provider?: number
  granted?: boolean
  remaining?: number
  reset?: number
  limit?: ImportLimit
  shared?: boolean
  cooldown?: boolean
}

function recordBalance(probe: ImportProbe, data: { remaining?: unknown; reset_time_utc?: unknown } | null) {
  const remaining = data?.remaining
  if (typeof remaining === 'number' && Number.isSafeInteger(remaining) && remaining >= 0) probe.remaining = remaining
  const reset = typeof data?.reset_time_utc === 'string' ? Date.parse(data.reset_time_utc) : NaN
  if (Number.isFinite(reset) && reset > 0) probe.reset = reset
}

const MAX_BYTES = 2 * 1024 * 1024

export async function fetchSourceFile(fileId: number, key: string, request = fetch, blockUntil?: (time: number) => void, probe: ImportProbe = {}) {
  const signal = AbortSignal.timeout(15000)
  const common = { signal, cache: 'no-store', redirect: 'error' } as const
  const response = await request('https://api.opensubtitles.com/api/v1/download', {
    ...common,
    method: 'POST',
    headers: {
      'Api-Key': key, 'User-Agent': 'SubtitleBot v1.0 (https://www.subtitlebot.com)',
      'Content-Type': 'application/json', Accept: 'application/json',
    },
    body: JSON.stringify({ file_id: fileId, sub_format: 'srt' }),
  })
  probe.provider = response.status
  const limited = response.status === 406 || response.status === 429
  if (limited) {
    const body = await response.json().catch(() => null)
    recordBalance(probe, body)
    // Keep a bare 406 separate from a confirmed exhausted balance.
    probe.limit = probe.remaining === 0 && (response.status === 406 || !!probe.reset)
      ? 'daily' : response.status === 429 ? 'rate' : 'unknown'
    const retry = Math.max(1, Math.min(300, Number(response.headers.get('retry-after')) || 5))
    const reset = Date.parse(body?.reset_time_utc)
    const now = Date.now()
    // A rate limit is usually brief. Only use a daily reset explicitly returned by the provider.
    blockUntil?.(reset > now && reset <= now + 86400000 && (body?.remaining === 0 || response.status === 406)
      ? reset : now + retry * 1000)
    return { error: 'quota' } as const
  }
  if (!response.ok) throw new Error('Provider unavailable')
  const { link, file_name, remaining, reset_time_utc } = await response.json()
  probe.granted = true
  recordBalance(probe, { remaining, reset_time_utc })
  if (remaining === 0) {
    const reset = Date.parse(reset_time_utc)
    const now = Date.now()
    blockUntil?.(reset > now && reset <= now + 86400000 ? reset : now + 60_000)
  }
  const url = new URL(link)
  if (url.protocol !== 'https:' || !/^(www\.)?opensubtitles\.com$/.test(url.host) ||
      url.username || url.password || !url.pathname.startsWith('/download/')) throw new Error('Invalid download URL')
  // Never send our API key to the file host or follow an arbitrary redirect.
  const file = await request(url, common)
  if (file.status === 429) probe.limit = 'rate'
  if (!file.ok || !file.body || Number(file.headers.get('content-length')) > MAX_BYTES) throw new Error('Invalid file')
  const reader = file.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0
  let content = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > MAX_BYTES) throw new Error('File too large')
      content += decoder.decode(value, { stream: true })
    }
    content += decoder.decode()
  } finally {
    await reader.cancel().catch(() => undefined)
  }
  if (!/^\s*\d{1,3}:\d\d:\d\d[,.]\d{1,3}\s*-->/m.test(content) || /^(?:\s*<(!doctype|html))/i.test(content)) {
    throw new Error('Expected SRT')
  }
  const base = (typeof file_name === 'string' ? file_name : '').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim()
  return { name: (base.slice(0, 140) || 'subtitles') + '.srt', content }
}

// Scope in-flight requests to the current server instance. Never cache files or
// download URLs after the request finishes. Other instances obey their own responses.
export function createImportGate(request = fetch) {
  const pending = new Map<number, { job: ReturnType<typeof fetchSourceFile>; probe: ImportProbe }>()
  let blockedUntil = 0
  let reason: ImportLimit = 'unknown'
  return async (id: number, key: string, probe: ImportProbe = {}) => {
    const active = pending.get(id)
    if (active) {
      probe.shared = true
      try { return await active.job }
      finally { if (active.probe.limit) probe.limit = active.probe.limit }
    }
    if (blockedUntil > Date.now()) {
      probe.cooldown = true
      probe.limit = reason
      return { error: 'quota' } as const
    }
    const job = fetchSourceFile(id, key, request, time => {
      if (time > blockedUntil) {
        blockedUntil = time
        reason = probe.limit ?? (probe.remaining === 0 ? 'daily' : 'unknown')
      }
    }, probe)
    pending.set(id, { job, probe })
    try { return await job } finally { pending.delete(id) }
  }
}
