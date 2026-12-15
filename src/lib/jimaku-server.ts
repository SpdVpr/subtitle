import 'server-only'
import rateLimiter from '@/lib/rate-limiter'

export async function jimaku(request: Request, path: string, select?: (items: unknown[]) => unknown[]) {
  const key = process.env.JIMAKU_API_KEY
  if (!key) return Response.json({ error: 'unavailable' }, { status: 503 })
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'local'
  if (rateLimiter.isRateLimited('jimaku:' + ip, 60, 60000)) return Response.json({ error: 'limit' }, { status: 429 })
  try {
    const r = await fetch('https://jimaku.cc/api/entries/' + path, {
      headers: { Authorization: key, Accept: 'application/json', 'User-Agent': 'SubtitleBot v1.0 (https://www.subtitlebot.com)' },
      signal: AbortSignal.timeout(10000), redirect: 'error', next: { revalidate: 300 },
    })
    if (!r.ok) return Response.json({ error: 'unavailable' }, { status: r.status === 429 ? 429 : 502 })
    const data = await r.json()
    if (!Array.isArray(data)) throw Error('Invalid response')
    return Response.json(select ? select(data) : data, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300' } })
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 502 })
  }
}
