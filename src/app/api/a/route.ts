import { NextRequest } from 'next/server'
import rateLimiter from '@/lib/rate-limiter'
import { cleanToken, deviceOf, isBot, parseEvents, pragueDay, visitorId } from '@/lib/traffic/core'
import { recordBatch } from '@/lib/traffic/store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 15

const FIREBASE_UID = /^[A-Za-z0-9]{20,40}$/
const NO_CONTENT = () => new Response(null, { status: 204 })

function requestIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for')
  return (forwarded?.split(',')[0] || request.headers.get('x-real-ip') || '').trim()
}

/**
 * Cookieless analytics intake (sendBeacon, text/plain JSON). Always answers
 * 204 so a failure here can never bother a visitor.
 */
export async function POST(request: NextRequest) {
  try {
    const userAgent = request.headers.get('user-agent') ?? ''
    if (isBot(userAgent)) return NO_CONTENT()
    const ip = requestIp(request)
    if (rateLimiter.isRateLimited(`traffic:${ip}`, 90, 60_000)) return NO_CONTENT()

    const text = await request.text()
    if (text.length > 20_000) return NO_CONTENT()
    const body = JSON.parse(text) as Record<string, unknown>
    const events = parseEvents(body.e)
    if (events.length === 0) return NO_CONTENT()

    const secret = process.env.ANALYTICS_SALT || process.env.FIREBASE_ADMIN_PRIVATE_KEY || 'subtitlebot'
    const browserLang = cleanToken(body.bl, 2)
    await recordBatch({
      visitor: visitorId(ip, userAgent, pragueDay(), secret),
      userId: typeof body.u === 'string' && FIREBASE_UID.test(body.u) ? body.u : null,
      device: deviceOf(body.d),
      country: (request.headers.get('x-vercel-ip-country') ?? '').slice(0, 2).toUpperCase() || null,
      browserLang: browserLang && /^[a-z]{2}$/.test(browserLang) ? browserLang : null,
      clientActivity: body.a,
      clientDetail: body.ad,
      events,
    })
  } catch (error) {
    // Analytics must never fail a request, but a broken intake should show up in the logs.
    console.warn('traffic intake failed', error instanceof Error ? error.message : error)
  }
  return NO_CONTENT()
}
