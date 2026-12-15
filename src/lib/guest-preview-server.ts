import 'server-only'
import { createHmac, randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import { getAdminDb } from '@/lib/firebase-admin'
import { partReceiptId } from '@/lib/generation-server'
import type { Transcript } from '@/lib/generation'

const day = 86400000
type Guest = { uid:string; client:string; network:string }

// The random browser key alone cannot reset the allowance. Network-derived
// values are quota keys only and never grant access to another guest's result.
export function previewGuest(headers:Headers):Guest|null {
  const token=headers.get('x-preview-session')
  const secret=process.env.ANALYTICS_SALT || process.env.FIREBASE_ADMIN_PRIVATE_KEY
  if (!secret || !token || !/^[a-f0-9]{48}$/.test(token)) return null
  const site=headers.get('sec-fetch-site')
  if (site && site!=='same-origin') return null
  const raw=(headers.get('x-vercel-forwarded-for') || headers.get('x-forwarded-for') ||
    headers.get('x-real-ip') || '').split(',')[0].trim().toLowerCase()
  if (!isIP(raw)) return null
  // Collapse IPv6 privacy addresses to the network's /64.
  let ip=raw
  if (isIP(raw)===6) {
    const [a,b]=raw.split('::')
    const left=a?a.split(':'):[]
    const right=b?b.split(':'):[]
    ip=[...left,...Array(8-left.length-right.length).fill('0'),...right]
      .slice(0,4).map(n=>Number.parseInt(n,16).toString(16)).join(':')
  }
  const key=(value:string)=>createHmac('sha256',secret).update('guest-preview-v1:'+value).digest('hex')
  return {
    uid:'guest:'+key('session:'+token),
    client:key('browser:'+ip+':'+(headers.get('user-agent')??'').slice(0,400)),
    network:key('network:'+ip),
  }
}

// A different recording is allowed once a day per session and browser/network
// combination. Allow up to three different browsers on one shared network.
// Reserve before calling DeepInfra, commit only on success. A stale claim expires.
export async function runGuestPreview(guest:Guest,digest:string,transcribe:()=>Promise<Transcript>) {
  const db=getAdminDb()
  const cache=db.collection('transcription_cache')
  const receipt=cache.doc(partReceiptId(guest.uid,digest,0,0))
  const guards=[guest.uid,guest.client,guest.network].map((key,i)=>({
    ref:cache.doc('guest-limit-'+key), limit:i===2?3:1,
  }))
  const lease=randomUUID()
  const cached=await db.runTransaction(async tx=>{
    const now=Date.now()
    const prior=(await tx.get(receipt)).data()
    if (prior?.guest===true && prior.expires.toMillis()>now)
      return {cues:prior.cues,language:prior.language,charged:0,recovered:true}
    const snapshots=await Promise.all(guards.map(g=>tx.get(g.ref)))
    for(const [i,{ref,limit}] of guards.entries()) {
      const state=snapshots[i].data()
      if (state?.until>now) throw Error('busy')
      const used:number[]=(state?.used??[]).filter((t:number)=>t>now-day)
      if (used.length>=limit) throw Error('preview')
      tx.set(ref,{used,lease,until:now+120000,expires:new Date(now+day)})
    }
    return null
  })
  if (cached) return cached
  try {
    const {cues,language}=await transcribe()
    await db.runTransaction(async tx=>{
      const snapshots=await Promise.all(guards.map(g=>tx.get(g.ref)))
      const now=Date.now(),expires=new Date(now+day)
      for(const [i,{ref}] of guards.entries()){
        if (snapshots[i].get('lease')!==lease) throw Error('busy')
        tx.set(ref,{used:[...snapshots[i].get('used'),now],expires})
      }
      tx.set(receipt,{guest:true,cues,language,expires})
    })
    return {cues,language,charged:0,recovered:false}
  } catch(error) {
    await db.runTransaction(async tx=>{
      const snapshots=await Promise.all(guards.map(g=>tx.get(g.ref)))
      for(const [i,{ref}] of guards.entries()) {
        if (snapshots[i].get('lease')===lease) tx.update(ref,{lease:null,until:0})
      }
    }).catch(()=>{})
    throw error
  }
}
