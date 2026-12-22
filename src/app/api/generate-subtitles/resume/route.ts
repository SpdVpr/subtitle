import type {NextRequest} from 'next/server'
import {verifyUser} from '@/lib/user-auth-server'
import {savedVideo} from '@/lib/video-recovery-server'
import rateLimiter from '@/lib/rate-limiter'

export const runtime='nodejs'
export async function POST(request:NextRequest){
  const user=await verifyUser(request)
  if(!user?.emailVerified)return new Response(null,{status:401})
  if(rateLimiter.isRateLimited('resume-video:'+user.uid,12,60000))return new Response(null,{status:429})
  const size=Number(request.headers.get('content-length'))
  if(!Number.isInteger(size)||size<=0||size>24000||!request.headers.get('content-type')?.startsWith('application/json'))
    return new Response(null,{status:400})
  const body=await request.json().catch(()=>null)
  const result=body && await savedVideo(user.uid,body)
  if(!result)return new Response(null,{status:400})
  return new Response(new Blob([JSON.stringify(result)]).stream(),{
    headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'},
  })
}
