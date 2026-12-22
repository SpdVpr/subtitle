import 'server-only'
import { createHash } from 'node:crypto'
import { getAdminDb } from '@/lib/firebase-admin'
import { subtitleSample } from '@/lib/subtitle-sample'
import type { SubtitleEntry } from '@/types/subtitle'
import type { PremiumTranslationService } from '@/lib/premium-translation-service'
import type { measureTranslation } from '@/lib/ai-usage-server'
import type { openSeries } from '@/lib/series-store'

const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const lifetime=48*3600000
type Series=Awaited<ReturnType<typeof openSeries>>
type Options={
  uid:string; source:string; target:string; title:string; entries:SubtitleEntry[]
  series:Series; seriesId:FormDataEntryValue|null; video:boolean; imported:boolean
  translator:PremiumTranslationService; operation:ReturnType<typeof measureTranslation>
  progress?:Parameters<PremiumTranslationService['translateSubtitles']>[4]
}

// Only the server can supply a prefix. Never trust a client flag, a job's
// editable metadata, a release name or a user's copy of the translated text.
export async function translateFile(options:Options){
  const {uid,entries,source,target,title,series,translator,operation,video}=options
  const possible=video?null:subtitleSample(entries)
  const sample=operation.kind==='free'?possible:null
  const digest=hash(entries.map(e=>[e.startTime,e.endTime,e.text]))
  // Bump when prompts or model versions change. The title is a context hint.
  const signature=hash(['subtitle-v1',digest,source,target,operation.quality,operation.provider,
    title,options.seriesId,series?.episode,series?.notes])
  const scope=hash([uid,signature])
  const ref=possible?getAdminDb().collection('transcription_cache').doc('subtitle-'+scope):null
  let saved:FirebaseFirestore.DocumentData | undefined
  if(!sample && ref){
    try{
      const data=(await ref.get()).data()
      if(data && data.expires?.toMillis?.()>Date.now() && data.scope===scope &&
        Array.isArray(data.prefix) && data.prefix.length===possible?.count &&
        data.prefix.every((t:unknown)=>typeof t==='string')) saved=data
    }catch{ /* The original is available for a normal paid run. */ }
  }
  const until=sample?.count ?? entries.length
  const translated=await translator.translateSubtitles(entries,target,source,title,options.progress,series,
    {until,prefix:saved?.prefix,plan:saved?.plan,draft:saved?.draft})
  if(translated.length!==until)throw Error('Incomplete subtitle result')
  if(sample && ref){
    try{
      await ref.set({scope,expires:new Date(Date.now()+lifetime),
        prefix:translated.map(x=>x.text), plan:translator.plan??null,
        ...(translator.draft?{draft:translator.draft}:{})})
    }catch{console.warn('Could not retain subtitle preview for continuation')}
  }
  // Aggregate hashes stay in server-only usage records. Imported is an
  // analytics hint, never a permission to share a translation across accounts.
  if(!video) operation.file={
    language:hash([digest,target]), config:hash([signature,until]),
    imported:options.imported && !series, reused:!!saved,
    stage:sample?'sample':operation.kind==='free'?'short':'full',
    total:entries.length, count:until
  }
  return {sample,translated}
}
