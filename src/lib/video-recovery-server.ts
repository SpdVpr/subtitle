import 'server-only'
import {getAdminDb} from '@/lib/firebase-admin'
import {firstVideoRef, transcriptHash} from '@/lib/free-translation-server'
import {creditsPerMinute, plan, type Transcript} from '@/lib/generation'
import {partReceiptId} from '@/lib/generation-server'

// No client-provided database IDs. A paid receipt is valid for one account,
// encoded part, offset and number of minutes. Never expose a partial free file.
export async function savedVideo(uid:string,body:Record<string,unknown>,now=Date.now()){
  const {duration,trial,digests}=body
  if(typeof duration!=='number'||!(duration>0&&duration<=86400)||typeof trial!=='boolean'||
    !Array.isArray(digests)||!digests.length||digests.length>288||
    !digests.every(s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)))return null
  const clips=plan(duration)
  if(digests.length>clips.length)return null
  const db=getAdminDb()
  const parts:Transcript[]=[]
  let key=''
  if(trial){
    const state=(await firstVideoRef(uid).get()).data()
    if(!state||!(state.expires?.toMillis()>now)||state.duration!==duration)return {parts}
    key=transcriptHash(JSON.stringify([uid,duration,digests[0]]))
    if(key!==state.key || state.ids.length>digests.length ||
       state.ids.some((id:string,i:number)=>id!=='video-part-'+transcriptHash(JSON.stringify([uid,key,i,digests[i]]))))return {parts}
    for(const id of state.ids)parts.push({language:state.language||'',cues:[]})
    if(!state.complete || parts.length!==clips.length)return {key,parts}
    // Check once more on the final part. Only that part contains the combined SRT.
    const all:Transcript['cues']=[]
    for(let i=0;i<state.ids.length;i+=16){
      const refs=state.ids.slice(i,i+16).map((id:string)=>db.collection('transcription_cache').doc(id))
      for(const doc of await db.getAll(...refs)){
        const cues=doc.get('cues')
        if(!Array.isArray(cues))return {parts:[]}
        all.push(...cues)
      }
    }
    parts[parts.length-1].cues=all
    return {key,parts}
  }
  for(let i=0;i<digests.length;i+=16){
    const refs=digests.slice(i,i+16).map((digest,j)=>{
      const clip=clips[i+j]
      return db.collection('transcription_cache').doc(partReceiptId(uid,digest,clip.start,clip.cost/creditsPerMinute))
    })
    for(const doc of await db.getAll(...refs)){
      const receipt=doc.data()
      if(!receipt || !(receipt.expires?.toMillis()>now) || !Array.isArray(receipt.cues))return {parts}
      parts.push({cues:receipt.cues,language:receipt.language||''})
    }
  }
  return {parts}
}
