import { getTranslationCredits, type TranslationModel } from '@/lib/credit-policy'
import { seriesRef, type SeriesStatus } from '@/lib/series-context'
import { targetVariantFor } from '@/lib/translation-variants'
import { recoverTranslation, requestId } from '@/lib/recover-translation'

export type GeneratedTranslation = {
  text:string; target:string; charged:number; model:TranslationModel; variant:string
  seriesContext?:SeriesStatus; contextFallback?:boolean; jobId?:string
}
type Request = (path:string, init?:RequestInit)=>Promise<Response>
type Job = {
  source:string; target:string; text:string; count:number; uid:string; limit:number
  model:TranslationModel; variant:string; title:string; firstVideo?:boolean
  signal:AbortSignal; progress:(value:number)=>void
}

// Persist only a retry token for the exact transcript, account and language.
async function retryKey(job:Job,seriesEnabled:boolean) {
  const identity=JSON.stringify([job.uid,job.source,job.target,job.variant,job.model,job.title,seriesEnabled,job.text])
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity))
  return 'subtitlebot.generated.' + Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
}

export async function translateGenerated(job:Job,request:Request):Promise<GeneratedTranslation> {
  const {source,target,signal,limit,text,model}=job
  const variant=targetVariantFor(target,job.variant)
  if (!target || target===source || !text || !job.count) throw Error('translation')
  if (limit>0 && getTranslationCredits(job.count,model)>limit) throw Error('limit')
  const seriesEnabled=!!seriesRef(job.title)
  const key=await retryKey(job,seriesEnabled)
  let attempt=requestId()
  try {
    const saved=JSON.parse(sessionStorage.getItem(key) || 'null')
    if(saved?.at>Date.now()-86400000 && /^[a-f0-9-]{36}$/.test(saved.token)) attempt=saved.token
    else sessionStorage.setItem(key,JSON.stringify({token:attempt,at:Date.now()}))
  } catch { /* Tab storage can be disabled. The active call still has a token. */ }

  const clear=()=>{try {sessionStorage.removeItem(key)} catch {}}
  const body=new FormData()
  body.set('file',new Blob([text],{type:'application/x-subrip'}),'subtitles.srt')
  body.set('attempt',attempt)
  body.set('sourceLanguage',source)
  body.set('targetLanguage',target)
  if (variant) body.set('targetVariant',variant)
  if (job.title) body.set('publicTitle',job.title)
  body.set('translationModel',model)
  body.set('maxCredits',String(limit))
  if (job.firstVideo) body.set('firstVideo','1')
  body.set('seriesContext',seriesEnabled?'on':'off')
  const result=(data:{translatedContent:string;creditsCharged?:number;targetLanguage?:string;seriesContext?:SeriesStatus;contextFallback?:boolean;jobId?:string})=>{
    if(!data.translatedContent || (data.targetLanguage && data.targetLanguage!==target)) throw Error('recover')
    return {text:data.translatedContent,target,charged:data.creditsCharged || 0,model,variant,
      seriesContext:data.seriesContext,contextFallback:data.contextFallback,jobId:data.jobId==='pending'?undefined:data.jobId}
  }
  signal.throwIfAborted()
  try {
    const response=await request('/api/translate-stream',{method:'POST',body,signal})
    if(!response.ok || !response.body) throw Error(response.status>=500?'recover':'translation')
    const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer=''
    try {
      while(true) {
        const {value,done}=await reader.read()
        if(done) break
        const lines=(buffer+value).split('\n')
        buffer=lines.pop() || ''
        for(const line of lines) {
          if(!line.startsWith('data: ')) continue
          const event=JSON.parse(line.slice(6))
          if(event.type==='result') return result(event)
          if(event.type==='progress' && Number.isFinite(event.progress)) job.progress(Math.min(99,Math.floor(event.progress)))
          if(event.type==='error') {
            if(event.code==='TRANSLATION_LIMIT') throw Error('limit')
            if(event.code==='INSUFFICIENT_CREDITS') throw Error('credits')
            throw Error('recover')
          }
        }
      }
    } finally {reader.releaseLock()}
  } catch(e) {
    signal.throwIfAborted()
    if(e instanceof Error && ['limit','credits','translation'].includes(e.message)) {
      clear()
      throw e
    }
  }
  // Recover the same attempt, even if the stream dropped after payment.
  const recovered=await recoverTranslation(attempt,request,signal)
  signal.throwIfAborted()
  if(recovered.status==='completed') return result(recovered.data)
  if(recovered.status==='failed' || recovered.status==='missing') clear()
  throw Error(recovered.status==='unconfirmed'?'unconfirmed':'translation')
}
