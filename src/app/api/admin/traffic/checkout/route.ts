import {type NextRequest} from 'next/server'
import {requireAdmin} from '@/lib/admin-auth-server'
import {paymentReport} from '@/lib/traffic/checkout-store'

export const dynamic='force-dynamic'
export async function GET(req:NextRequest){
  const auth=await requireAdmin(req)
  if('response' in auth)return auth.response
  const days=Number(req.nextUrl.searchParams.get('days'))
  try{
    return Response.json(await paymentReport([1,7,30].includes(days)?days:7),{headers:{'Cache-Control':'private, no-store'}})
  }catch{return Response.json({error:'unavailable'},{status:503})}
}
