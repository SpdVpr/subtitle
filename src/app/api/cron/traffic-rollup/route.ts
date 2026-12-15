import { NextRequest, NextResponse } from 'next/server'
import { finalizePastDays } from '@/lib/traffic/store'
import { getAdminDb } from '@/lib/firebase-admin'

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
    const [days,removed] = await Promise.all([finalizePastDays(),clearTranscripts().catch(()=>{
      console.error('transcription cleanup failed')
      return null
    })])
    return NextResponse.json({ finalized: days, removed })
  } catch (error) {
    console.error('traffic rollup failed', error)
    return NextResponse.json({ error: 'rollup_failed' }, { status: 500 })
  }
}

async function clearTranscripts() {
  const db = getAdminDb()
  const stale = db.collection('transcription_cache').where('expires','<=',new Date()).limit(400)
  let removed = 0
  for (let i=0; i<50; i++) {
    const page = await stale.select().get()
    if (page.empty) break
    // An expired lease can be reused between the query and the delete.
    const writer = db.bulkWriter()
    const deletes = page.docs.map(doc => writer.delete(doc.ref,{ lastUpdateTime:doc.updateTime }).then(()=>1,()=>0))
    await writer.close()
    const n = (await Promise.all(deletes)).reduce<number>((sum,x)=>sum+x,0)
    removed += n
    if (!n || page.size < 400) break
  }
  return removed
}
