import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth-server'
import { loadTrafficStats } from '@/lib/traffic/store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

const RANGES = new Set([1, 7, 30, 90, 365])

/** Visitor statistics from the first-party analytics (admins only). */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req)
  if ('response' in auth) return auth.response
  try {
    const requested = Number(req.nextUrl.searchParams.get('days') ?? 30)
    const stats = await loadTrafficStats(RANGES.has(requested) ? requested : 30)
    return NextResponse.json(stats, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('traffic stats failed', error)
    return NextResponse.json({ error: 'stats_failed' }, { status: 500 })
  }
}
