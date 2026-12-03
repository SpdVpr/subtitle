import { NextRequest, NextResponse } from 'next/server'
import { finalizePastDays } from '@/lib/traffic/store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

/**
 * Nightly (vercel.json crons): writes the final summary of the days that just
 * ended, so the admin page only reads one small document per day. Idempotent:
 * days that are already final are skipped.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  const authorized = secret
    ? req.headers.get('authorization') === `Bearer ${secret}`
    : (req.headers.get('user-agent') ?? '').startsWith('vercel-cron/')
  if (!authorized) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  try {
    const days = await finalizePastDays()
    return NextResponse.json({ finalized: days })
  } catch (error) {
    console.error('traffic rollup failed', error)
    return NextResponse.json({ error: 'rollup_failed' }, { status: 500 })
  }
}
