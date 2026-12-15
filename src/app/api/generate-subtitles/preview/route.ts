import { createHash, randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { verifyUser } from '@/lib/user-auth-server'
import { getAdminDb } from '@/lib/firebase-admin'
import { partReceiptId } from '@/lib/generation-server'
import { timecode, toSrt, type Cue } from '@/lib/generation'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'
import { targetVariantFor } from '@/lib/translation-variants'
import { PremiumTranslationService } from '@/lib/premium-translation-service'
import { measureTranslation } from '@/lib/ai-usage-server'
import { openSeries } from '@/lib/series-store'
import { isLlmConfigured } from '@/lib/llm'
import rateLimiter, { RATE_LIMITS } from '@/lib/rate-limiter'

export const runtime='nodejs'
export const maxDuration=240
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})

// Only a verified account's minute-zero, zero-cost receipt is eligible.
// Never accept subtitles or timecodes from the browser here, or reserve
// a full-file translation, consume its trial, or overwrite episode notes.
export async function POST(request:NextRequest) {
  const account=await verifyUser(request)
  if (!account?.emailVerified) return json({error:'account'},account?403:401)
  const {uid}=account
  const limit=RATE_LIMITS.TRANSLATION
  if (rateLimiter.isRateLimited('video-preview:'+uid,limit.maxRequests,limit.windowMs)) return json({error:'busy'},429)
  if (Number(request.headers.get('content-length'))>4096) return json({error:'translation'},413)
  const body=await request.json().catch(()=>null)
  const {previewKey,target,model}=body??{}
  if (typeof previewKey!=='string' || !/^[0-9a-f]{64}$/.test(previewKey) ||
      !SUPPORTED_LANGUAGES.some(l=>l.code===target) || (model!=='standard' && model!=='premium'))
    return json({error:'translation'},400)
  const variant=targetVariantFor(target,body.variant)
  if (body.variant && !variant) return json({error:'translation'},400)
  const language=variant||target
  const title=typeof body.title==='string'?body.title.trim().slice(0,120):''
  const db=getAdminDb()
  const cache=db.collection('transcription_cache')
  const receiptId=partReceiptId(uid,previewKey,0,0)
  const source=cache.doc(receiptId)
  const key=createHash('sha256').update(JSON.stringify([receiptId,language,model])).digest('hex')
  const result=cache.doc('preview-'+key)
  const lease=randomUUID()
  const reply=(text:string)=>json({text,target,model,variant,charged:0})
  try {
    const saved=await db.runTransaction(async tx=>{
      const receipt=(await tx.get(source)).data()
      if (!receipt || !(receipt.expires?.toMillis()>Date.now())) return null
      const cues=receipt.cues as Cue[]
      if (!cues?.length || cues.some(c=>c.start<0 || c.end>60)) return null
      if (receipt.language===target) return {text:toSrt(cues)}
      const previous=(await tx.get(result)).data()
      if (previous && previous.expires?.toMillis()>Date.now()) {
        if (previous.text) return {text:String(previous.text)}
        if (previous.until>Date.now()) return {busy:true}
      }
      tx.set(result,{lease,until:Date.now()+250000,expires:receipt.expires})
      return {cues,sourceLanguage:String(receipt.language||'auto')}
    })
    if (!saved) return json({error:'expired'},410)
    if (saved.busy) return json({error:'busy'},429)
    if (saved.text) return reply(saved.text)
    if (!saved.cues || !isLlmConfigured()) throw Error('translation')
    const cues=saved.cues
    const entries=cues.map((c,i)=>({index:i+1,startTime:timecode(c.start),endTime:timecode(c.end),text:c.text}))
    const usage=measureTranslation(model)
    usage.kind='free'
    const translator=new PremiumTranslationService(model,usage.meter)
    const series=await openSeries(uid,title,language,null,true,entries)
    const translated=await translator.translateSubtitles(entries,language,saved.sourceLanguage,title||'subtitles.srt',undefined,series)
    if (translated.length!==cues.length || translated.some(line=>!line.text.trim())) throw Error('translation')
    const text=toSrt(cues.map((cue,i)=>({...cue,text:translated[i].text})))
    await db.runTransaction(async tx=>{
      if ((await tx.get(result)).get('lease')!==lease) throw Error('translation')
      tx.update(result,{text,lease:null,until:0})
    })
    usage.completed=true
    return reply(text)
  } catch {
    await db.runTransaction(async tx=>{
      if ((await tx.get(result)).get('lease')===lease) tx.update(result,{lease:null,until:0})
    }).catch(()=>{})
    return json({error:'translation'},502)
  }
}
