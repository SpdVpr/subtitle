import 'server-only'
import { randomUUID } from 'node:crypto'
import { getAdminDb } from '@/lib/firebase-admin'
import { serverTrialDecision } from '@/lib/registration-server'
import { firstFileAvailable, firstVideoRef, transcriptHash } from '@/lib/free-translation-server'
import { toSrt, type Clip, type Transcript } from '@/lib/generation'

const day = 86400000
type Video = {
  key:string; ids:string[]; duration:number; expires:FirebaseFirestore.Timestamp
  complete:boolean; lease:string|null; until:number; language:string
}

async function readParts(ids:string[]):Promise<Transcript['cues']> {
  const db=getAdminDb()
  const cues:Transcript['cues']=[]
  // Limit each read, including for very long recordings.
  for(let i=0;i<ids.length;i+=20) {
    const refs=ids.slice(i,i+20).map(id=>db.collection('transcription_cache').doc(id))
    const page=await db.getAll(...refs)
    const byId=new Map(page.map(doc=>[doc.id,doc]))
    for(const ref of refs) {
      const part=byId.get(ref.id)?.data()
      if(!part?.cues) throw Error('restart')
      cues.push(...part.cues)
    }
  }
  return cues
}

// A trial is one file, not a series of independent free five-minute downloads.
// Until the last part only the language and resume key leave the server.
// A failed or abandoned file therefore consumes no allowance. A final transaction
// competes with the normal SRT reservation on the very same user document.
export async function firstVideoPart(
  uid:string,digest:string,clip:Clip,part:number,duration:number,previous:string,
  transcribe:()=>Promise<Transcript>,
) {
  const db=getAdminDb()
  const account=db.collection('users').doc(uid)
  const video=firstVideoRef(uid)
  const key=part===0 ? transcriptHash(JSON.stringify([uid,duration,digest])) : previous
  const id='video-part-'+transcriptHash(JSON.stringify([uid,key,part,digest]))
  const receipt=db.collection('transcription_cache').doc(id)
  const last=clip.end===duration
  const lease=randomUUID()
  const block=await db.runTransaction(async tx=>{
    const user=(await tx.get(account)).data()
    if (!user) throw Error('account')
    const old=(await tx.get(video)).data() as Video|undefined
    const now=Date.now()
    const current=old && old.expires.toMillis()>now ? old : undefined
    const same=current?.key===key && current.duration===duration
    if (same && current.ids[part]===id) return {state:current,cached:true}
    if (!firstFileAvailable(user) || current?.complete || await serverTrialDecision(uid,tx)!==true) throw Error('trial')
    if (current && current.until>now) throw Error('busy')
    if (part && (!same || current.ids.length!==part)) throw Error('restart')
    const state={
      key,duration,ids:same?current.ids:[],complete:false,
      language:same?current.language:'',lease,until:now+120000,
      expires:same?current.expires:new Date(now+day),
    }
    tx.set(video,state)
    return {state,cached:false}
  })
  const {state}=block
  if(block.cached) {
    return {key,language:state.language,charged:0,recovered:true,
      cues:last && state.complete ? await readParts(state.ids) : []}
  }
  try {
    const result=await transcribe()
    const language=state.language || (result.cues.length ? result.language : '')
    const cues=last ? [...await readParts(state.ids),...result.cues] : []
    const complete=last && cues.length>0
    const hash=complete ? transcriptHash(toSrt(cues)) : ''
    await db.runTransaction(async tx=>{
      const current=(await tx.get(video)).data()
      const user=(await tx.get(account)).data()
      if(current?.lease!==lease || current.key!==key || current.ids.length!==part) throw Error('restart')
      if(!user || !firstFileAvailable(user) || (complete && await serverTrialDecision(uid,tx)!==true)) throw Error('trial')
      if(complete) tx.update(account,{
        freeTranslationUsed:true,freeTranslationCompletedAt:new Date(),updatedAt:new Date(),
      })
      tx.set(receipt,{cues:result.cues,expires:state.expires})
      tx.update(video,{lease:null,until:0,ids:[...state.ids,id],language,complete,hash})
    })
    return {key,language,cues,charged:0,recovered:false}
  } catch (error) {
    await db.runTransaction(async tx=>{
      if((await tx.get(video)).get('lease')===lease) tx.update(video,{lease:null,until:0})
    }).catch(()=>{})
    throw error
  }
}
