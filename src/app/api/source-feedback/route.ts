import {createHash} from 'node:crypto'
import {NextRequest} from 'next/server'
import {getAdminDb} from '@/lib/firebase-admin'
import {pragueDay,visitorId,deviceOf,isBot} from '@/lib/traffic/core'
import {isLocale} from '@/i18n/site'
import {parseLinkReport} from '@/lib/result-feedback'
import rateLimiter from '@/lib/rate-limiter'

export async function POST(request:NextRequest){
  const agent=request.headers.get('user-agent')||''
  const salt=process.env.ANALYTICS_SALT||process.env.FIREBASE_ADMIN_PRIVATE_KEY
  if(!salt || isBot(agent) || request.headers.get('sec-fetch-site')!=='same-origin' ||
    !request.headers.get('content-type')?.startsWith('application/json')||Number(request.headers.get('content-length'))>1024)
    return new Response(null,{status:400})
  const data=await request.json().catch(()=>null)
  const input=parseLinkReport(data)
  const device=deviceOf(data?.device)
  if(!input||!device||!isLocale(data.locale))return new Response(null,{status:400})
  const ip=(request.headers.get('x-forwarded-for')||'unknown').split(',')[0].trim()
  const visitor=visitorId(ip,agent,pragueDay(),salt)
  if(rateLimiter.isRateLimited('source-feedback:'+visitor,20,60000))return new Response(null,{status:429})
  const id=createHash('sha256').update(JSON.stringify(['release',visitor,input.ref==='unknown'?input.page||input.ref:input.ref,pragueDay()])).digest('hex')
  try {
    await getAdminDb().collection('source_feedback').doc(id).set({...input,device,at:Date.now(),locale:data.locale})
    return new Response(null,{status:204})
  }catch{return new Response(null,{status:503})}
}
