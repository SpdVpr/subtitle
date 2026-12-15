import { isBot } from '@/lib/traffic/core'
import { saveSearchMetric } from '@/lib/traffic/finder-store'
import rateLimiter from '@/lib/rate-limiter'

export const dynamic = 'force-dynamic'
const empty = () => new Response(null,{status:204, headers:{'Cache-Control':'no-store'}})
export async function POST(request:Request) {
  try {
    if (process.env.VERCEL_ENV!=='production' || isBot(request.headers.get('user-agent')||'') ||
      request.headers.get('sec-fetch-site')==='cross-site' || !request.headers.get('content-type')?.startsWith('application/json') ||
      Number(request.headers.get('content-length'))>2048) return empty()
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
    if (rateLimiter.isRateLimited('finder:'+ip,90,60000)) return empty()
    const raw = await request.text()
    if (raw.length<=2048) await saveSearchMetric(JSON.parse(raw))
  } catch { console.warn('Search metrics unavailable') }
  return empty()
}
