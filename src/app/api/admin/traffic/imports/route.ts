import { NextRequest } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth-server'
import { getAdminDb } from '@/lib/firebase-admin'
import { importReport, quotaStatus, type ImportRow } from '@/lib/traffic/import-report'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req)
  if ('response' in auth) return auth.response
  const requested = Number(req.nextUrl.searchParams.get('hours'))
  const hours = [1, 24, 48, 168].includes(requested) ? requested : 24
  const now = Date.now()
  try {
    // Only the sparse import index, never a scan of all page and search events.
    const snapshot = await getAdminDb().collection('traffic_events')
      .where('osAt', '>=', new Date(now - hours * 3600000)).where('osAt', '<=', new Date(now))
      .orderBy('osAt', 'desc').select('osAt', 'osHealth', 'type', 'visitor', 'props').limit(40001).get()
    // Never present a truncated period as complete.
    if (snapshot.size > 40000) return Response.json({ error: 'shorter_period' }, { status: 413 })
    const rows: ImportRow[] = snapshot.docs.map(doc => {
      const d = doc.data()
      return { at: d.osAt.toMillis(), health: d.osHealth, type: d.type, visitor: d.visitor, props: d.props }
    })
    return Response.json({ ...importReport(rows, now), quota: quotaStatus(rows, now) }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 503 })
  }
}
