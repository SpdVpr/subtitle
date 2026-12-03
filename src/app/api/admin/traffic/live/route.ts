import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth-server'
import { loadLive } from '@/lib/traffic/store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

/** Who is on the site right now and what they do (admins only). */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req)
  if ('response' in auth) return auth.response
  try {
    return NextResponse.json(await loadLive(), { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('traffic live failed', error)
    return NextResponse.json({ error: 'live_failed' }, { status: 500 })
  }
}
