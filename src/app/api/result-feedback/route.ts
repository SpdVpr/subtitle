import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { verifyUser } from '@/lib/user-auth-server'
import { requireAdmin } from '@/lib/admin-auth-server'
import { getAdminDb } from '@/lib/firebase-admin'
import { isLocale } from '@/i18n/site'
import { deviceOf, pragueDay, visitorId } from '@/lib/traffic/core'
import rateLimiter from '@/lib/rate-limiter'
import { parseVote, ratingDetails, type Vote } from '@/lib/result-feedback'

const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
const hash=(data:unknown)=>createHash('sha256').update(JSON.stringify(data)).digest('hex')

export async function POST(request:NextRequest){
  try{
    if(Number(request.headers.get('content-length'))>6000) return reply({},413)
    const body=await request.json().catch(()=>null)
    const input=body && parseVote(body)
    const device=deviceOf(body?.device)
    if(!input || !isLocale(body.locale) || !device) return reply({},400)
    const user=await verifyUser(request)
    const {source,job,stars,reason,comment,result}=input
    if(!user && !['search','missing','error','preview'].includes(source))return reply({},401)
    const ip=request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-forwarded-for') || 'unknown'
    const visitor=visitorId(ip,request.headers.get('user-agent') || '',pragueDay(),process.env.ANALYTICS_SALT || process.env.FIREBASE_ADMIN_PRIVATE_KEY || '')
    const actor=user?.uid || visitor
    if(rateLimiter.isRateLimited('rating:'+actor,30,60000) ||
        (comment && rateLimiter.isRateLimited('comment:'+actor,6,3600000)))return reply({},429)
    const db=getAdminDb()
    let model=['standard','premium'].includes(body.model)?body.model:''
    let target=typeof body.target==='string' && /^[a-z]{2,3}(-[a-zA-Z0-9]{2,4})?$/.test(body.target)?body.target:''
    if(job){
      const [translation]=await db.getAll(db.collection('translation_jobs').doc(job),{
        fieldMask:['userId','status','translationModel','targetLanguage','targetVariant'],
      })
      if(translation.get('userId')!==user?.uid || translation.get('status')!=='completed') return reply({},404)
      model=translation.get('translationModel')==='premium'?'premium':'standard'
      target=translation.get('targetVariant') || translation.get('targetLanguage') || ''
    }
    // A verified job has a single editable vote. Other responses are keyed
    // by the result shown, with at most one anonymous vote per surface/day.
    const daily=source==='search'||source==='missing'||source==='error'
    const id=job ? hash(['job',job]) : hash([actor,source,!daily && user && result ? result : pragueDay()])
    const ref=db.collection('result_feedback').doc(id)
    const note=db.collection('feedback').doc('rating-'+id)
    const now=Date.now()
    const canReply=user && body.reply===true
    const details=ratingDetails(body.details)
    const attempt=typeof body.attempt==='string'&&/^(?:[a-f0-9]{16}|[a-f0-9-]{36})$/.test(body.attempt)?body.attempt:result
    // A reference cannot be used to access a job, search or account.
    details.reference=hash(['vote',job||attempt||id,source]).slice(0,12)
    const saved=await db.runTransaction(async tx=>{
      const prior=(await tx.get(ref)).data()
      const record:Vote={source:prior?.source ?? source,stars,reason,locale:body.locale,device,model,target,
        at:prior?.at ?? now,changedAt:now,details,commented:!!(comment || prior?.commented)}
      if(comment && prior?.commented) return false
      tx.set(ref,record)
      if(job) tx.set(db.collection('translation_ratings').doc(job),{at:record.at,stars,locale:body.locale,device})
      const rating={source:record.source,stars,reason,model,target}
      if(comment) {
        tx.create(note,{rating,feedback:comment,timestamp:new Date(now),submittedAt:new Date(now).toISOString(),
          locale:body.locale,status:'new',priority:stars<=2?'high':'normal',
          userId:canReply ? user.uid : null,userEmail:canReply ? user.email : null,userName:null})
      } else if(prior?.commented) tx.update(note,{rating})
      return true
    })
    return saved ? reply({ok:true}) : reply({ok:false},409)
  } catch {return reply({ok:false},503)}
}

export async function GET(request:NextRequest){
  const job=request.nextUrl.searchParams.get('job')
  if(job!==null) {
    const user=await verifyUser(request)
    if(!user)return reply({},401)
    if(!/^[a-zA-Z0-9_-]{1,120}$/.test(job))return reply({},400)
    try {
      const db=getAdminDb()
      const [translation]=await db.getAll(db.collection('translation_jobs').doc(job),{fieldMask:['userId','status']})
      if(translation.get('userId')!==user.uid || translation.get('status')!=='completed') return reply({},404)
      const vote=(await db.collection('result_feedback').doc(hash(['job',job])).get()).data()
      return reply({vote:vote?{stars:vote.stars,reason:vote.reason,commented:vote.commented}:null})
    } catch {return reply({},503)}
  }
  const admin=await requireAdmin(request)
  if('response' in admin)return admin.response
  try {
    const days=Number(request.nextUrl.searchParams.get('days') || 30)
    if(![7,30,90].includes(days))return reply({},400)
    const since=Date.now()-days*86400000
    const list=(name:string)=>getAdminDb().collection(name).where('at','>=',since).orderBy('at','desc').limit(3001).get()
    const [snap,links]=await Promise.all([list('result_feedback'),list('source_feedback')])
    return reply({votes:snap.docs.slice(0,3000).map(doc=>doc.data()),limited:snap.size>3000,
      links:links.docs.slice(0,3000).map(doc=>doc.data()),linksLimited:links.size>3000})
  } catch {return reply({},503)}
}
