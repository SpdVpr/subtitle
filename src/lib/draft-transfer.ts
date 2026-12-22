// Same-browser handoff for a verification link opened in another tab.
// Persist one encrypted payload, never the secret selection, UID or filename.
// The selection is random, never inferred from a title or a "last file" lookup.
const dbName='subtitlebot-verify-v1'
const lifetime=30*60_000
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const slot='verification'
const marker='subtitlebot.verification-expiry.v1'
const bytes=(s:string)=>new TextEncoder().encode(s)
type RecordData={id:string; expires:number; iv:Uint8Array<ArrayBuffer>; data:ArrayBuffer}
const digest=async(value:string)=>crypto.subtle.digest('SHA-256',bytes(value))
const tag=async(selection:string)=>Array.from(new Uint8Array(await digest('id/'+selection)),v=>v.toString(16).padStart(2,'0')).join('')
async function key(uid:string,selection:string){
  return crypto.subtle.importKey('raw',await digest(JSON.stringify(['draft',uid,selection])),{name:'AES-GCM'},false,['encrypt','decrypt'])
}
export async function encryptDraft(raw:string,uid:string,selection:string,now=Date.now()):Promise<RecordData|undefined> {
  if(!uid||!uuid.test(selection)||raw.length>4*1024*1024) return
  const draft=JSON.parse(raw)
  if(!draft?.content || !draft.name || draft.selection!==selection || draft.owner && draft.owner!==uid) return
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const id=await tag(selection),expires=now+lifetime
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:bytes(id+'/'+expires)},await key(uid,selection),bytes(JSON.stringify({...draft,owner:uid})))
  return {id,iv,expires,data}
}
export async function decryptDraft(record:RecordData,uid:string,selection:string,now=Date.now()){
  if(!uid||!uuid.test(selection)||record.id!==await tag(selection))return {reason:'missing'}
  if(!(record.expires>now && record.expires<=now+lifetime))return {reason:'expired'}
  try {
    const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:bytes(record.id+'/'+record.expires)},await key(uid,selection),record.data)
    const draft=JSON.parse(new TextDecoder().decode(data))
    if (draft.owner===uid && draft.selection===selection && draft.content && draft.name) return {draft}
  } catch { /* Wrong account or unusable data. */ }
  return {reason:'owner'}
}
async function access(change:(store:IDBObjectStore,prior?:RecordData)=>void):Promise<void> {
  return new Promise((resolve,reject)=>{
    const db=indexedDB.open(dbName,1)
    let expired=false
    const timer=setTimeout(()=>{expired=true; reject(Error('storage'))},1500)
    db.onupgradeneeded=()=>db.result.createObjectStore('draft')
    db.onerror=()=>{clearTimeout(timer);reject(Error('storage'))}
    db.onsuccess=()=>{
      const handle=db.result
      if(expired){handle.close();return}
      const tx=handle.transaction('draft','readwrite')
      const store=tx.objectStore('draft')
      const request=store.get(slot)
      request.onsuccess=()=>{if(!expired)change(store,request.result)}
      tx.oncomplete=()=>{clearTimeout(timer);handle.close();resolve()}
      tx.onabort=()=>{clearTimeout(timer);handle.close();reject(Error('storage'))}
    }
  })
}
export async function clearTransfer(selection?:string,expiredOnly=false){
  try{
    if (selection && !uuid.test(selection))return
    const id=selection?await tag(selection):undefined
    await access((store,prior)=>{
      if(prior&&(!id||prior.id===id)&&(!expiredOnly||prior.expires<=Date.now())){
        store.delete(slot)
        try { localStorage.removeItem(marker) } catch {}
      }
    })
  }catch{ /* Same-tab storage remains independent. */ }
}
export async function keepForVerification(uid:string,redirect:string){
  try{
    const url=new URL(redirect,location.origin)
    const selection=url.searchParams.get('selection')
    if(url.origin!==location.origin||!/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?translate\/?$/.test(url.pathname)||
      !selection||!uuid.test(selection)||url.searchParams.has('manual')) return
    const raw=sessionStorage.getItem('subtitlebot_pending_translation')
    if(!raw)return
    const encrypted=await encryptDraft(raw,uid,selection)
    if(!encrypted)return
    // Bind the original tab too, without replacing a newer selection.
    if(sessionStorage.getItem('subtitlebot_pending_translation')!==raw)return
    try {
      sessionStorage.setItem('subtitlebot_pending_translation',JSON.stringify({...JSON.parse(raw),owner:uid}))
    } catch { /* The encrypted backup may still fit in IndexedDB. */ }
    await access(store=>store.put(encrypted,slot))
    try { localStorage.setItem(marker,String(encrypted.expires)) } catch {}
    setTimeout(()=>void clearTransfer(selection,true),lifetime+100)
  }catch{ /* No IndexedDB or privacy mode. Use the original tab. */ }
}
export async function recoverVerifiedDraft(uid:string,selection:string) {
  try {
    if(!uid||!uuid.test(selection))return {reason:'missing'}
    let record:RecordData|undefined
    await access((store,prior)=>{
      record=prior
      if(prior && prior.expires<=Date.now())store.delete(slot)
    })
    if(!record)return {reason:'missing'}
    return await decryptDraft(record,uid,selection)
  }catch{return {reason:'storage'}}
}
