import { NextRequest } from 'next/server'
import { requireAdmin } from '@/lib/admin-auth-server'
import { readSearchMetrics } from '@/lib/traffic/finder-store'
export const dynamic = 'force-dynamic'
export const maxDuration = 40
export async function GET(req:NextRequest) {
  const auth = await requireAdmin(req)
  if ('response' in auth) return auth.response
  const p=req.nextUrl.searchParams
  const hours=Number(p.get('hours'))
  const end=Date.now(), start=end-([1,24,48,168].includes(hours)?hours:24)*3600000
  try {
    const result=await readSearchMetrics(start,end,p.get('language')||'',p.get('kind')||'')
    return Response.json(result,{headers:{'Cache-Control':'private, no-store'}})
  } catch (e) {
    const large=e instanceof Error && e.message==='shorter_period'
    return Response.json({error:large?'shorter_period':'unavailable'},{status:large?413:503})
  }
}
