import type { TranslationModel } from '@/lib/credit-policy'
import type { GeneratedTranslation } from '@/lib/generated-translation'
import type { Transcript } from '@/lib/generation'

export type Preview = Transcript & {previewKey:string; guestSession?:string; translation?:GeneratedTranslation}

// Generated only when someone actually requests a guest preview. A browser
// without storage can still translate the receipt in the same open tab.
let memory:{token:string;expires:number}|undefined
export function guestPreviewSession() {
  const key='sb-guest-preview'
  const now=Date.now()
  try {
    const previous=JSON.parse(localStorage.getItem(key) || 'null')
    if (previous?.expires>now && /^[a-f0-9]{48}$/.test(previous.token)) return String(previous.token)
  } catch { /* use memory below */ }
  if (!memory || memory.expires<=now) {
    const token=Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('')
    memory={token,expires:now+86400000}
    try { localStorage.setItem(key,JSON.stringify(memory)) } catch { /* private browsing */ }
  }
  return memory.token
}
type Choice = {target:string; variant:string; model:TranslationModel}

export function previewState(preview:Preview|undefined,{target,variant,model}:Choice) {
  const needsTranslation=!!target && !!preview?.cues.length && preview.language!==target
  const result=preview?.translation
  const translated=needsTranslation && result?.target===target && result.variant===variant && result.model===model
    ? result : undefined
  return {ready:!!preview && (!needsTranslation || !!translated),translated}
}

export async function translatePreview(preview:Preview,choice:Choice,title:string,signal:AbortSignal,
  request:(path:string, init?:RequestInit)=>Promise<Response>):Promise<Preview> {
  if (previewState(preview,choice).ready) return preview
  const response=await request('/api/generate-subtitles/preview',{
    method:'POST',signal,headers:{'Content-Type':'application/json',
      ...(preview.guestSession?{'x-preview-session':preview.guestSession}:{})},
    body:JSON.stringify({previewKey:preview.previewKey,...choice,title:title.trim().slice(0,120)}),
  })
  if(response.status>=500)throw Error('translation-transient')
  const data=await response.json().catch(()=>null)
  if(!data&&response.ok)throw Error('network')
  signal.throwIfAborted()
  if (!response.ok || !data?.text || data.target!==choice.target || data.model!==choice.model ||
      data.variant!==choice.variant || data.charged!==0) {
    throw Error(['busy','account','expired','versions'].includes(data?.error)?data.error:'translation')
  }
  return {...preview,translation:data}
}
