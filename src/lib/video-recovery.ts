// The browser keeps only an expiring checkpoint, never video, text or filenames.
// Receipts are independently authenticated and checked on the server.
export type Checkpoint = {
  key:string; at:number; trial:boolean; duration:number; digests:string[]
  target:string; model:'standard'|'premium'; variant:string; translating?:boolean
}
const prefix='subtitlebot.video.v1.'
const ttl=86400000
const hex=/^[a-f0-9]{64}$/
export async function checksum(bytes:BufferSource){
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
}
const hash=(text:string)=>checksum(new TextEncoder().encode(text))
export async function slot(uid:string,track:number,file:File){
  return prefix+await hash(JSON.stringify([uid,track,file.size,file.lastModified]))
}
// Verify the entire file before restoring any parts. Bound memory on phones.
export async function recordingKey(file:File,track:number,uid:string,signal:AbortSignal,progress?:(percent:number)=>void){
  let shown=-1
  const pieces:string[]=[]
  const block=4*1024*1024
  for(let i=0;i<file.size;i+=block){
    signal.throwIfAborted()
    const chunk=await file.slice(i,i+block).arrayBuffer().catch(()=>{throw Error('access')})
    pieces.push(await checksum(chunk))
    const value=Math.min(100,Math.floor((i+block)/file.size*100))
    if(value!==shown&&!signal.aborted){progress?.(value);shown=value}
  }
  signal.throwIfAborted()
  return hash(JSON.stringify([uid,track,file.size,pieces]))
}
export function readCheckpoint(id:string,now=Date.now()):Checkpoint|undefined{
  try {
    const data=JSON.parse(localStorage.getItem(id)||'null')
    if(!data)return
    if(!id.startsWith(prefix)||!hex.test(data.key)||!(data.at<=now&&data.at>now-ttl)||
       !Array.isArray(data.digests)||!data.digests.length||data.digests.length>288||
       !data.digests.every((s:unknown)=>typeof s==='string'&&hex.test(s))||
       !['standard','premium'].includes(data.model)||typeof data.target!=='string'||
       typeof data.variant!=='string'||typeof data.trial!=='boolean')return
    return data
  } catch {return}
}
export function sweepVideoStorage(clear=false){
  try {
    for(const id of Object.keys(localStorage))if(id.startsWith(prefix)&&(clear||!readCheckpoint(id)))localStorage.removeItem(id)
  } catch {}
}
export function saveCheckpoint(id:string,record:Checkpoint){
  try {
    const current=readCheckpoint(id)
    if(current?.key===record.key&&current.digests.length>record.digests.length)return
    localStorage.setItem(id,JSON.stringify(record))
  } catch { /* The same tab can still continue. */ }
}
export function finishCheckpoint(id:string,key:string){
  try{if(readCheckpoint(id)?.key===key)localStorage.removeItem(id)}catch{}
}
export function waitToRetry(ms:number,signal:AbortSignal){
  return new Promise<void>((resolve,reject)=>{
    signal.throwIfAborted()
    function done(){signal.removeEventListener('abort',cancel);resolve()}
    function cancel(){clearTimeout(timer);reject(signal.reason)}
    const timer=setTimeout(done,ms)
    signal.addEventListener('abort',cancel,{once:true})
  })
}
// Only for requests with an idempotent, content-bound server receipt.
export async function reliable<T>(operation:()=>Promise<T>,signal:AbortSignal,notify:(n:number)=>void,
  pause=waitToRetry):Promise<T>{
  let interrupted=false
  for(let n=0;;n++){
    signal.throwIfAborted()
    try{return await operation()}
    catch(e){
      signal.throwIfAborted()
      const reason=e instanceof Error?e.message:''
      const network=e instanceof TypeError || reason==='network'
      if(network)interrupted=true
      if(n>=4||(!network&&reason!=='transient'&&reason!=='translation-transient'&&!(reason==='busy'&&interrupted)))throw e
      notify(n+1)
      await pause([1500,3500,7500,15000][n],signal)
    }
  }
}

// A dropped connection can otherwise keep a phone busy indefinitely.
export async function videoRequest<T>(outer:AbortSignal,run:(s:AbortSignal)=>Promise<T>,limit=130000){
  outer.throwIfAborted()
  const controller=new AbortController()
  const cancel=()=>controller.abort()
  outer.addEventListener('abort',cancel,{once:true})
  const timer=setTimeout(cancel,limit)
  try {
    return await run(controller.signal)
  } catch(e) {
    outer.throwIfAborted()
    if(controller.signal.aborted)throw Error('network')
    throw e
  } finally {clearTimeout(timer);outer.removeEventListener('abort',cancel)}
}
