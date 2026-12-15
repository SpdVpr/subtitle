import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { verifyUser } from '@/lib/user-auth-server'
import { dayMs, reasons, surveyGroup, visitPatch, type FirstResult } from '@/lib/retention'
import { deviceOf } from '@/lib/traffic/core'
import { isLocale } from '@/i18n/site'
import rateLimiter from '@/lib/rate-limiter'

const reply = (status: number) => NextResponse.json({ ok: status === 200 }, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: NextRequest) {
  const user = await verifyUser(request)
  if (!user) return reply(401)
  const uid = user.uid
  if (rateLimiter.isRateLimited('retention:' + uid, 30, 60000)) return reply(429)
  const body = await request.json().catch(() => null)
  const action = body?.action
  const device = deviceOf(body?.device)
  if (!device || !isLocale(body?.locale) || !['first', 'visit', 'second', 'offered', 'answer', 'rating'].includes(action)) return reply(400)
  const locale = body.locale
  const country = (request.headers.get('x-vercel-ip-country') || '').toUpperCase()
  const now = Date.now()
  try {
    const db = getAdminDb()
    if (action === 'rating') {
      if (typeof body.job !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(body.job) ||
        !Number.isInteger(body.stars) || body.stars < 1 || body.stars > 5) return reply(400)
      const [job] = await db.getAll(db.collection('translation_jobs').doc(body.job), { fieldMask: ['userId', 'status'] })
      if (job.get('userId') !== uid || job.get('status') !== 'completed') return reply(404)
      // Editing a rating replaces the same job's vote.
      await db.collection('translation_ratings').doc(body.job).set({ at: now, stars: body.stars, locale, device })
      return reply(200)
    }
    if (action === 'first' && !['series', 'movie', 'unknown'].includes(body.segment)) return reply(400)
    if (action === 'answer' && !reasons.includes(body.answer)) return reply(400)
    if (['answer','offered'].includes(action) && !surveyGroup(uid)) return reply(403)
    const ref = db.collection('translation_retention').doc(uid)
    const status = await db.runTransaction(async tx => {
      const record = (await tx.get(ref)).data() as FirstResult | undefined
      if (!record) {
        if (action !== 'first') return action === 'answer' || action === 'offered' ? 409 : 200
        const account = await tx.get(db.collection('users').doc(uid))
        const first = account.get('freeTranslationCompletedAt')?.toMillis()
        if (!first || first > now || now - first > 3600000) return 409
        tx.create(ref, { first, last: now, segment: body.segment, device, locale,
          country: /^[A-Z]{2}$/.test(country) ? country : '?' })
        return 200
      }
      if (now - record.first > 30 * dayMs) return action === 'answer' ? 409 : 200
      if (action === 'visit') {
        const patch = visitPatch(record, now)
        if (patch) tx.update(ref, patch)
      } else if (action === 'second' && !record.second) {
        tx.update(ref, { second: now })
      } else if (action === 'offered' && !record.offered) {
        tx.update(ref, { offered: now })
      } else if (action === 'answer') {
        tx.update(ref, { offered: record.offered ?? now, answeredAt: now, answer: body.answer })
      }
      return 200
    })
    return reply(status)
  } catch { return reply(503) }
}
