import type { TranslationModel } from '@/lib/credit-policy'
import type { GeneratedTranslation } from '@/lib/generated-translation'
import type { Transcript } from '@/lib/generation'

export type Preview = Transcript & {previewKey:string; translation?:GeneratedTranslation}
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
    method:'POST',signal,headers:{'Content-Type':'application/json'},
    body:JSON.stringify({previewKey:preview.previewKey,...choice,title:title.trim().slice(0,120)}),
  })
  const data=await response.json().catch(()=>null)
  signal.throwIfAborted()
  if (!response.ok || !data?.text || data.target!==choice.target || data.model!==choice.model ||
      data.variant!==choice.variant || data.charged!==0) {
    throw Error(['busy','account','expired'].includes(data?.error)?data.error:'translation')
  }
  return {...preview,translation:data}
}
