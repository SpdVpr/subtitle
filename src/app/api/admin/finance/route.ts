import {type NextRequest} from 'next/server'
import {requireAdmin} from '@/lib/admin-auth-server'
import {financeReport} from '@/lib/finance-server'

export const runtime='nodejs'
export const dynamic='force-dynamic'
export const maxDuration=60
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}})

export async function GET(req:NextRequest){
  const auth=await requireAdmin(req)
  if('response' in auth)return auth.response
  const params=req.nextUrl.searchParams
  try{
    const report=await financeReport(params.get('period')??'measured',params.get('from')||'',params.get('to')||'')
    return report?reply(report):reply({error:'invalid_range'},400)
  }catch(e){
    return reply({error:'unavailable'},e instanceof Error&&e.message==='shorter_period'?413:503)
  }
}
