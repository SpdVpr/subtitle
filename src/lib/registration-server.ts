import 'server-only'
import { createHash } from 'node:crypto'
import { getAdminDb } from '@/lib/firebase-admin'
import { isDisposableEmail } from '@/lib/disposable-email'
import { mailboxIdentity, registrationScore, trackedTrialAllowed } from '@/lib/registration-policy'

export function registrationIp(headers:Headers) {
  return (headers.get('x-vercel-forwarded-for') || headers.get('x-forwarded-for') ||
    headers.get('x-real-ip') || headers.get('cf-connecting-ip') || '').split(',')[0].trim() || 'unknown'
}

// Only the Admin SDK writes these records. Older registrations have random
// document IDs. An incomplete registration never grants an unverified trial.
export async function serverTrialDecision(uid:string,tx?:FirebaseFirestore.Transaction) {
  const collection=getAdminDb().collection('registration_tracking')
  const ref=collection.doc(uid)
  const record=tx ? await tx.get(ref) : await ref.get()
  if(record.exists) return trackedTrialAllowed(record.data()!,uid)
  const legacy=collection.where('userId','==',uid).limit(2)
  const existing=tx ? await tx.get(legacy) : await legacy.get()
  if(existing.empty) return null
  return existing.docs.every(d=>trackedTrialAllowed(d.data(),uid))
}

type Input = {uid:string; email:string; fingerprint:string; ip:string; method:'email'|'google'
  verified:boolean; agent:string; acquisition:string|null}

export async function saveRegistration(input:Input) {
  const {uid,email,fingerprint,ip,method,verified,agent,acquisition}=input
  const db=getAdminDb()
  const records=db.collection('registration_tracking')
  const ref=records.doc(uid)
  const mailbox=mailboxIdentity(email)
  const owner=(kind:string,value:string)=>db.collection('registration_owners').doc(
    createHash('sha256').update(kind+':'+value).digest('hex'))
  const browser=owner('browser',fingerprint)
  const address=owner('mailbox',mailbox)
  const [ips,browsers,emails]=await Promise.all([
    ip==='unknown' ? null : records.where('ipAddress','==',ip).select('userId').limit(4).get(),
    records.where('browserFingerprint','==',fingerprint).select('userId').limit(3).get(),
    records.where('email','in',[...new Set([email,mailbox])]).select('userId').limit(2).get(),
  ])
  return db.runTransaction(async tx=>{
    if ((await tx.get(ref)).exists) return
    if (!(await tx.get(records.where('userId','==',uid).limit(1))).empty) return
    const device=await tx.get(browser)
    const account=await tx.get(address)
    const profile=await tx.get(db.collection('users').doc(uid))
    if(!profile.exists) throw Error('profile')
    // Claim both keys in the transaction, so simultaneous sign-ups cannot
    // both win even if the historical queries above returned no documents.
    const nBrowser=Math.max(browsers.size,device.exists?1:0)
    const nIp=ips?.size ?? 0
    const score=registrationScore(nIp,nBrowser,isDisposableEmail(email),account.exists || !emails.empty)
    if(!device.exists)tx.create(browser,{uid})
    if(!account.exists)tx.create(address,{uid})
    tx.create(ref,{userId:uid,email,ipAddress:ip,browserFingerprint:fingerprint,userAgent:agent,
      registrationMethod:method,emailVerified:verified,acquisition,createdAt:new Date(),
      duplicateIpCount:nIp,duplicateFingerprintCount:nBrowser,suspiciousScore:score,
      creditsAwarded:0,creditsReduced:false})
    tx.update(profile.ref,{'registrationTracking.suspiciousScore':score,
      'registrationTracking.duplicateDetected':!!(nBrowser || nIp || account.exists || !emails.empty)})
  })
}
