import { NextRequest, NextResponse } from 'next/server'
import { verifyUser } from '@/lib/user-auth-server'
import { registrationIp, saveRegistration } from '@/lib/registration-server'
import { validFingerprint } from '@/lib/registration-policy'

export async function POST(request:NextRequest) {
  const user=await verifyUser(request)
  if(!user?.email) return NextResponse.json({error:'Unauthorized'},{status:401})
  const body=await request.json().catch(()=>null)
  if(!validFingerprint(body?.browserFingerprint) || !['email','google'].includes(body?.registrationMethod))
    return NextResponse.json({error:'Invalid registration'},{status:400})
  if(body.userId!==user.uid) return NextResponse.json({error:'User mismatch'},{status:403})
  try {
    await saveRegistration({
      uid:user.uid,email:user.email,verified:user.emailVerified,ip:registrationIp(request.headers),
      agent:(request.headers.get('user-agent') || 'unknown').slice(0,512),
      fingerprint:body.browserFingerprint,method:body.registrationMethod,
      acquisition:typeof body.acquisition==='string'?body.acquisition.slice(0,2000):null,
    })
    return NextResponse.json({success:true})
  } catch {
    return NextResponse.json({success:false,error:'Registration check unavailable'},{status:503})
  }
}
