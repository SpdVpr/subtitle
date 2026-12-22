'use client'

import dynamic from 'next/dynamic'
import {videoRequest,readCheckpoint, saveCheckpoint, finishCheckpoint, sweepVideoStorage, reliable, recordingKey, slot, type Checkpoint} from '@/lib/video-recovery'
import { takeMedia } from '@/lib/media-transfer'
import { useEffect, useRef, useState } from 'react'
import { AudioLines, CheckCircle2, FileVideo, Download, Loader2, LockKeyhole, Plus, X } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useSite } from '@/i18n/client'
import { languageName } from '@/i18n/site'
import { authFetch } from '@/lib/auth-fetch'
import { transcriptionRate, creditsPerMinute, generationPath, plan, timecode, toSrt, type Transcript } from '@/lib/generation'
import { guestPreviewSession, previewState, translatePreview, type Preview } from '@/lib/generation-preview'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'
import { creditText, QualityChoice } from '@/components/translation/quality-choice'
import { VariantPicker } from '@/components/translation/variant-picker'
import { AUTOMATIC_CUES_PER_MINUTE, automaticTranslationLimit, getTranslationCredits, type TranslationModel } from '@/lib/credit-policy'
import { recordingTitle } from '@/lib/translation-context'
import { targetVariantFor, translatedName } from '@/lib/translation-variants'
import { seriesRef } from '@/lib/series-context'
import type { GeneratedTranslation } from '@/lib/generated-translation'
import type { LocalMedia } from '@/lib/generation-media'
import { purchaseChannel, storeDraft } from '@/lib/credit-purchase'
import { deviceType, track } from '@/lib/traffic/client'
import { videoTracker } from '@/lib/traffic/generation-client'
import { Button } from '@/components/ui/button'
import { ResultRating } from '@/components/feedback/result-rating'

type Selection = { file:File; media:LocalMedia; id:number; duration:number }
type Stage = 'reading'|'encoding'|'transcribing'|'translating'|''
const route = '/api/generate-subtitles'
const VideoAccess=dynamic(()=>import('./video-access').then(m=>m.VideoAccess))

export function Generator() {
  const {tr, localPath, uiLocale} = useSite()
  const {user, loading} = useAuth()
  const uid = user?.uid
  const [metrics] = useState(()=>videoTracker(track))
  const fullPanel=useRef<HTMLDivElement>(null)
  const statusArea=useRef<HTMLDivElement>(null)
  const returned=useRef(false)
  const [backToVideo,setBackToVideo]=useState(false)
  const [handoffMiss,setHandoffMiss]=useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const active = useRef<AbortController | null>(null)
  const media = useRef<LocalMedia | null>(null)
  const [selected, setSelected] = useState<Selection>()
  const [available,setAvailable] = useState<boolean>()
  const [canTranslate,setCanTranslate] = useState<boolean>()
  const [hasFree,setHasFree] = useState(false)
  // Freeze the accepted quote for this recording, including when a final
  // response was lost and the server already marked the free file complete.
  const [firstRun,setFirstRun] = useState<boolean>()
  const videoKey = useRef('')
  const checkpoint=useRef<{id:string;data:Checkpoint}|undefined>(undefined)
  const [resumeCheck,setResumeCheck]=useState(false)
  const [resumedParts,setResumedParts]=useState(0)
  const [resumeNote,setResumeNote]=useState('')
  const [attempt,setAttempt]=useState(0)
  const [position,setPosition]=useState({part:0,total:0})
  const [checkAgain,setCheckAgain]=useState(0)
  const [resumeFailed,setResumeFailed]=useState(false)
  const [output,setOutput] = useState<string>()
  const [model,setModel] = useState<TranslationModel>('standard')
  const [variant,setVariant] = useState('')
  const [title,setTitle] = useState('')
  const [translated,setTranslated] = useState<GeneratedTranslation>()
  const [uncertain,setUncertain] = useState(false)
  const [balance,setBalance] = useState<number>()
  const [balanceFailed,setBalanceFailed] = useState(false)
  const [refreshKey,setRefreshKey] = useState(0)
  const [stage,setStage] = useState<Stage>('')
  const [checkingPercent,setCheckingPercent]=useState<number>()
  const [progress,setProgress] = useState(0)
  const [error,setError] = useState('')
  const [failure,setFailure]=useState<{step:string;reason:string;part?:number;parts?:number;mode?:string;format?:string}>()
  const [preview,setPreview] = useState<Preview>()
  const [fullRequested,setFullRequested] = useState(false)
  const [parts,setParts] = useState<Transcript[]>([])
  const [drag,setDrag] = useState(false)
  const [spent,setSpent] = useState(0)
  const [retry,setRetry] = useState(false)
  const [stopping,setStopping] = useState(false)
  const stop = useRef(false)
  const busy = stage==='encoding' || stage==='transcribing' || stage==='translating'
  const requested = selected ? new URLSearchParams(location.search).get('targetLanguage') : null
  const detected = parts.find(p=>p.language)?.language
  const sourceLanguage = SUPPORTED_LANGUAGES.find(l=>l.code===detected)?.code || 'auto'
  const target = output ?? SUPPORTED_LANGUAGES.find(l=>l.code===requested)?.code ?? ''
  const targetLanguage = target!==sourceLanguage ? target : ''
  const targetVariant = targetVariantFor(targetLanguage,variant)
  const modelName = model==='premium' ? 'Premium' : 'Standard'
  const credits = (n:number)=>creditText(n,uiLocale,tr)
  const signedIn = user?.emailVerified
  const clips = selected ? plan(selected.duration) : []
  const free = firstRun ?? hasFree
  const cost = free ? 0 : clips.slice(parts.length).reduce((s,c)=>s+c.cost,0)
  const minutes = clips.reduce((s,c)=>s+c.cost,0)/creditsPerMinute
  const quote = (quality:TranslationModel)=>automaticTranslationLimit(minutes,free,quality)
  const limit = targetLanguage ? quote(model) : 0
  const maximum = cost + limit
  const complete = !!selected && parts.length === clips.length
  const choice={target,variant:targetVariant,model}
  const sampleState=previewState(preview,choice)
  const displayed=parts.length ? translated : sampleState.translated
  const cues = parts.length ? parts.flatMap(part=>part.cues) : sampleState.ready ? preview!.cues : []
  const name = (selected?.file.name.replace(/\.[^.]+$/,'') || 'subtitles') + (complete ? '' : parts.length ? '.partial' : '.preview') + '.srt'
  const errors:Record<string,string> = {
    track: tr('No audio track found. Choose another file.'),
    empty:tr('This file is empty. Choose a video stored on your device.'),
    access:tr('Save the entire video to your device and select it again.'),
    format:tr('Cannot read this recording. Try a local MP4, MOV or MKV, or choose the audio separately.'),
    decode: tr('No readable audio track. Choose a version with AAC audio or select a separate MP3 or WAV file.'),
    encode: tr('This browser cannot convert the audio. Try an updated browser or another device.'),
    network: tr('Connection interrupted. Retry here or select the same file within 24 hours.'),
    codec: tr('This browser cannot read that audio. Try Chrome on a computer or use MP4 with AAC audio.'),
    audio: tr('Could not prepare this audio. Try MP4 with AAC audio.'),
    duration: tr('Choose a recording up to 24 hours long.'),
    credits: tr('Insufficient credits'),
    preview: tr('You can preview one new recording every 24 hours.'),
    versions: tr('You have tried both free translations for this preview. Choose a previous version or the original language.'),
    expired: tr('The preview has expired. Start a new preview.'),
    trial: tr('The free file is no longer available. Review the price before starting again.'),
    restart: tr('Please restart this file. You have not been charged.'),
    account: tr('Sign in and verify your email to continue.'),
    busy: tr('Please wait a minute and try again.'),
    offline: tr('Transcription is currently unavailable. You can still check your file and price.'),
    limit: tr('Translation exceeds the approved price. Review it in the translator.'),
    translation: tr('The translation could not finish. You can still download the original SRT.'),
    unconfirmed: tr('Check your translation history before trying again.'),
    storage: tr('Download the SRT and open it in the translator.'),
  }
  useEffect(()=>{
    const controller = new AbortController()
    fetch(route,{cache:'no-store',signal:controller.signal}).then(r=>r.json()).then(d=>setAvailable(d.available===true))
      .catch(()=>{if(!controller.signal.aborted) setAvailable(false)})
    fetch('/api/translate-stream',{cache:'no-store',signal:controller.signal})
      .then(r=>r.json()).then(d=>setCanTranslate(d.available===true))
      .catch(()=>{if(!controller.signal.aborted) setCanTranslate(false)})
    return ()=>{controller.abort(); active.current?.abort(); media.current?.close()}
  },[])
  useEffect(()=>{
    if(busy) return
    setBalanceFailed(false)
    if (!signedIn || !uid || !available) return
    let cancelled = false
    let seq = 0
    const refresh = async ()=>{
      const request=++seq
      try {
        const response = await authFetch('/api/user/credits')
        if (!response.ok) throw Error()
        const data = await response.json()
        if (!Number.isFinite(data.credits)) throw Error()
        if (!cancelled && request===seq) {
          setBalance(data.credits)
          setHasFree(data.freeTranslationAvailable===true)
          setBalanceFailed(false)
        }
      } catch {
        if (!cancelled && request===seq) {
          setBalance(undefined)
          setBalanceFailed(true)
        }
      }
    }
    void refresh()
    let channel:BroadcastChannel | undefined
    try {
      channel=new BroadcastChannel(purchaseChannel)
      channel.onmessage=event=>{ if(event.data==='confirmed') void refresh() }
    } catch { /* Focus still refreshes the server balance. */ }
    window.addEventListener('focus',refresh)
    return ()=>{cancelled=true; channel?.close(); window.removeEventListener('focus',refresh)}
  },[uid,signedIn,available,busy,refreshKey])

  useEffect(()=>{
    // Defer receipt until the committed mount. A Strict Mode replay must not
    // consume the only local reference to this media file.
    let live=true
    queueMicrotask(()=>{
      if (!live || returned.current) return
      returned.current=true
      const p=new URLSearchParams(location.search)
      if(p.get('videoReturn')==='1') setBackToVideo(true)
      if(p.get('from')!=='translator')return
      if(p.get('translationModel')==='premium')setModel('premium')
      setVariant(p.get('targetVariant')||'')
      const file=takeMedia()
      if (file) void select(file,undefined,true)
      else {
        setHandoffMiss(true)
        metrics.event('generation_step',{step:'handoff_lost'})
      }
    })
    return ()=>{live=false}
  },[])
  useEffect(()=>{sweepVideoStorage()},[])
  // A re-selected recording never starts transcription or debits credits.
  // Match the exact account, track and contents before looking up receipts.
  useEffect(()=>{
    if(!uid || !signedIn || !selected || loading || active.current) {setResumeCheck(false);return}
    const controller=new AbortController(), signal=controller.signal
    const {file,id,duration}=selected
    setResumeCheck(true)
    setResumeFailed(false)
    void (async()=>{
      const storage=await slot(uid,id,file)
      const saved=readCheckpoint(storage)
      if(!saved || saved.duration!==duration || signal.aborted)return
      const key=await recordingKey(file,id,uid,signal,setCheckingPercent)
      if(key!==saved.key || signal.aborted)return
      const data=await reliable(()=>videoRequest(signal,async requestSignal=>{
        const response=await authFetch(route+'/resume',{method:'POST',signal:requestSignal,cache:'no-store',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({duration,trial:saved.trial,digests:saved.digests})})
        if(!response.ok)throw Error(response.status>=500?'transient':'unavailable')
        return response.json()
      },15000),signal,()=>{})
      if(signal.aborted)return
      const count=data.parts?.length
      if(!count){
        setResumeNote(tr('No saved parts were found. Check the price before starting.'))
        return
      }
      checkpoint.current={id:storage,data:saved}
      videoKey.current=data.key||''
      setParts(data.parts);setResumedParts(count)
      setFirstRun(saved.trial)
      setOutput(saved.target);setVariant(saved.variant);setModel(saved.model)
      setRetry(false)
      setResumeNote(tr('Restored %1 of %2 parts. Saved parts will not be charged again.',count,clips.length))
      if(saved.translating&&count===clips.length)setUncertain(true)
      metrics.step('restored',{part:count,parts:clips.length})
    })().catch(()=>{
      if(!signal.aborted)setResumeFailed(true)
    }).finally(()=>{if(!signal.aborted){setCheckingPercent(undefined);setResumeCheck(false)}})
    return ()=>controller.abort()
  },[uid,selected,signedIn,loading,checkAgain])

  const confirmed=useRef(false)
  useEffect(()=>{
    if(!fullRequested || !signedIn || !uid || balance===undefined || loading || busy || confirmed.current) return
    confirmed.current=true
    metrics.step('account_ready',{free,credits:maximum})
    fullPanel.current?.scrollIntoView({block:'center'})
  },[fullRequested,signedIn,uid,balance,loading,busy,free,maximum,metrics])

  function resetResult() {
    checkpoint.current=undefined
    setResumeNote('');setResumeFailed(false);setResumedParts(0);setCheckingPercent(undefined)
    confirmed.current=false
    setFullRequested(false)
    setFirstRun(undefined); videoKey.current=''
    setTranslated(undefined); setUncertain(false)
    setError('');setFailure(undefined); setParts([]); setPreview(undefined); setSpent(0); setRetry(false)
  }
  const lastAccount = useRef(uid)
  useEffect(()=>{
    if (lastAccount.current !== uid) {
      const signedInFromGuest=!lastAccount.current && !!uid
      lastAccount.current=uid
      setBalance(undefined)
      setHasFree(false)
      if (signedInFromGuest) return
      active.current?.abort()
      resetResult()
    }
  },[uid])

  async function select(file?:File, id?:number, transferred=false) {
    if (stage) return
    resetResult()
    if (id===undefined) {
      if (file) {
        setBackToVideo(false)
        setHandoffMiss(false)
        metrics.select(file.name)
        if (transferred) metrics.step('handoff')
      }
      else metrics.remove()
      setTitle(file ? recordingTitle(file.name) : '')
      media.current?.close()
      media.current=null
      setSelected(undefined)
    }
    if (!file) return
    setStage('reading')
    try {
      const current = media.current ?? await (await import('@/lib/generation-media')).inspectFile(file,deviceType()!=='desktop')
      media.current=current
      if(current.safeReader)metrics.step('safe_reader')
      const chosen = id ?? current.audio.find(t=>t.supported)!.id
      const duration = await current.duration(chosen)
      setResumeCheck(!!(uid && signedIn))
      setSelected({media:current,file,id:chosen,duration})
      if (transferred) requestAnimationFrame(()=>document.getElementById('generator')?.scrollIntoView({block:'start'}))
      const codec=current.audio.find(t=>t.id===chosen)?.codec || ''
      metrics.event('generation_ready',{minutes:Math.ceil(duration/60),
        codec:/^(aac|ac3|eac3|dts|mp3|opus|vorbis|flac|pcm)$/.test(codec)?codec:'other'})
    } catch (e) {
      const code=e instanceof Error ? e.message : ''
      const reason=['access','empty','track','duration','codec','decode','encode'].includes(code)?code:'format'
      const ext=file.name.split('.').pop()?.toLowerCase()
      setFailure({step:'reading',reason,format:ext&&/^(mkv|mp4|mov|webm|m4a|mp3|wav|flac|ogg|aac)$/.test(ext)?ext:'other'})
      setError(errors[code] || errors.audio)
      metrics.event('generation_error',{step:'reading',reason})
      if(id===undefined){media.current?.close();media.current=null}
    } finally {setStage('')}
  }
  async function run(sample:boolean) {
    if (!selected || !available || stage || active.current || resumeCheck || resumeFailed) return
    if (!sample && (!signedIn || !uid)) return
    if (targetLanguage && !canTranslate) return
    const controller = new AbortController()
    const {signal} = controller
    active.current=controller
    stop.current=false
    setAttempt(0);setResumeNote('')
    setStopping(false)
    setError('');setFailure(undefined)
    const work=sample ? plan(selected.duration,true) : clips
    let minute=sample ? preview : undefined
    const guest=sample && (!signedIn || !!minute?.guestSession)
    if (sample) setFullRequested(false)
    const ready:Transcript[]=sample ? (minute?[minute]:[]) : [...parts]
    if (!sample) {setRetry(false);setFirstRun(free)}
    const mode=sample?'preview':free?'free':'paid'
    const started=performance.now()
    const elapsed=()=>Math.round((performance.now()-started)/1000)
    let phase='encoding'
    let firstResponse=false
    let part=ready.length
    const context=()=>({mode,step:phase,part,parts:work.length,sec:elapsed()})
    if (sample || ready.length<work.length) {
      metrics.event(sample?'generation_preview':'generation_start',{mode,guest,free:!sample && free,retry:retry || ready.length>0,
        minutes,parts:work.length,...(targetLanguage ? {model,to:targetLanguage} : {})})
    }
    setPosition({part:Math.min(ready.length+1,work.length),total:work.length})
    const reconnect=(n:number)=>{setAttempt(n);metrics.step('reconnecting',{part,parts:work.length})}
    try {
      if(!sample && uid && !checkpoint.current){
        const {file,id,duration}=selected
        setStage('encoding')
        const storage=await slot(uid,id,file)
        setCheckingPercent(0)
        const key=await recordingKey(file,id,uid,signal,setCheckingPercent)
        setCheckingPercent(undefined)
        signal.throwIfAborted()
        checkpoint.current={id:storage,data:{key,at:Date.now(),trial:free,duration,digests:[],target,variant,model}}
      }
      for (let i=ready.length;i<work.length;i++) {
        const clip=work[i]
        part=i+1
        setPosition({part,total:work.length})
        phase='encoding'
        if (i===parts.length || sample) metrics.step(phase,context())
        setStage('encoding')
        setProgress(Math.floor(100*i/work.length))
        let bytes:ArrayBuffer
        try {
          bytes=await selected.media.encode(selected.id,clip,signal,value=>{
            setProgress(Math.floor(100*(i+.35*value)/work.length))
          })
        } catch (e) {throw Error(e instanceof Error && ['codec','encode','decode'].includes(e.message)?e.message:'audio')}
        signal.throwIfAborted()
        phase='transcribing'
        if (i===parts.length || sample) metrics.step(phase,context())
        setStage('transcribing')
        // Keep the first detected speech language across cuts and retries.
        // A later clip can start with music or a voice in another language.
        const language = ready.find(part=>part.language)?.language
        const session=guest ? guestPreviewSession() : undefined
        const check=checkpoint.current
        if(!sample && check){
          const {encodedDigest}=await import('@/lib/generation-media')
          const digest=await encodedDigest(bytes)
          signal.throwIfAborted()
          if(check.data.digests[i] && check.data.digests[i]!==digest)throw Error('restart')
          check.data.digests[i]=digest
          Object.assign(check.data,{target,model,variant})
          saveCheckpoint(check.id,check.data)
        }
        if(selected.media.mime==='audio/mpeg' && i===0)metrics.step('mp3_fallback')
        const result=await reliable(()=>videoRequest(signal,async requestSignal=>{
          const response = await authFetch(route,{
            method:'POST',body:bytes,signal:requestSignal,
            headers:{'Content-Type':selected.media.mime,'x-duration':String(selected.duration),
            'x-part':String(i),'x-mode':sample?'preview':free?'trial':'full','x-credits':String(free ? 0 : clip.cost),
            ...(session?{'x-preview-session':session}:{}),
            ...(!sample && free && i>0 ? {'x-video':videoKey.current} : {}),
            ...(language ? {'x-audio-language':language} : {})},
          })
          const data = await response.json().catch(()=>null)
          if (response.status>=500 && data?.error!=='offline')throw Error('transient')
          if(response.ok && !data)throw Error('network')
          if (!response.ok || !Array.isArray(data?.cues)) throw Error(data?.error || 'provider')
          return data
        }),signal,reconnect)
        signal.throwIfAborted()
        setAttempt(0)
        if (!sample && free) videoKey.current=result.key
        if(!sample&&!firstResponse){
          metrics.step('first_part',{sec:elapsed(),part,parts:work.length})
          firstResponse=true
        }
        ready.push({cues:result.cues,language:result.language})
        if (sample) {
          minute={cues:result.cues,language:result.language,previewKey:result.previewKey,
            guestSession:result.guest?session:undefined}
          setPreview(minute)
        }
        else {
          setParts([...ready])
          setSpent(n=>n+result.charged)
          setBalance(n=>n===undefined ? n : Math.max(0,n-result.charged))
        }
        if (stop.current && ready.length<work.length) {
          metrics.event('generation_stop',context())
          return
        }
      }
      const speech=ready.some(part=>part.cues.length)
      const language=ready.find(part=>part.language)?.language || 'auto'
      if (sample && minute) {
        if (!previewState(minute,choice).ready) {
          phase='translating'
          if (stop.current) {metrics.event('generation_stop',context());return}
          setStage('translating')
          setProgress(0)
          const sampleInput=minute
          minute=await reliable(()=>videoRequest(signal,s=>translatePreview(sampleInput,choice,title,s,authFetch),250000),signal,reconnect)
          setAttempt(0)
          signal.throwIfAborted()
          setPreview(minute)
        }
        requestAnimationFrame(()=>statusArea.current?.scrollIntoView({block:'nearest'}))
        metrics.event('generation_sample_done',{...context(),guest,speech,detected:language,to:target,model,
          translated:!!previewState(minute,choice).translated})
        return
      }
      if (parts.length<work.length) {
        metrics.event('generation_done',{...context(),speech,free,detected:language,to:target})
      }
      if (!sample && uid && speech && target && !stop.current) {
        if (language===target) {
          if(checkpoint.current)finishCheckpoint(checkpoint.current.id,checkpoint.current.data.key)
          return
        }
        const original=ready.flatMap(part=>part.cues)
        phase='translating'
        setStage('translating')
        setProgress(0)
        metrics.event('generation_translate',{to:target,model,automatic:true,mode})
        const {translateGenerated}=await import('@/lib/generated-translation')
        if(checkpoint.current){
          checkpoint.current.data.translating=true
          saveCheckpoint(checkpoint.current.id,checkpoint.current.data)
        }
        const translatedFile=await translateGenerated({
          uid,source:language,target,limit,count:original.length,text:toSrt(original),signal,progress:setProgress,
          model,variant:targetVariant,title:title.trim(),firstVideo:free,
        },authFetch)
        signal.throwIfAborted()
        setTranslated(translatedFile)
        setSpent(n=>n+translatedFile.charged)
        metrics.event('generation_translated',{to:target,model,mode,credits:translatedFile.charged})
      } else if (stop.current && !sample && speech && target && target!==language) {
        metrics.event('generation_stop',{...context(),step:'translating'})
      }
      if(!sample&&checkpoint.current&&(!stop.current||!target))finishCheckpoint(checkpoint.current.id,checkpoint.current.data.key)
    } catch(e) {
      if (!signal.aborted) {
        const code=e instanceof TypeError?'network':e instanceof Error?e.message:''
        const reason=Object.hasOwn(errors,code)?code:phase==='translating'?'translation':'provider'
        setFailure({step:phase,reason,part,parts:work.length,mode})
        if (code==='trial' || code==='restart') {
          if(checkpoint.current)finishCheckpoint(checkpoint.current.id,checkpoint.current.data.key)
          resetResult()
          setFailure({step:phase,reason,part,parts:work.length,mode})
          setBalance(undefined)
          setHasFree(false)
          setRefreshKey(n=>n+1)
        } else if (!sample && code!=='credits' && ready.length<work.length) setRetry(true)
        if (code==='unconfirmed') setUncertain(true)
        if (sample && code==='expired') setPreview(undefined)
        if (sample && phase==='translating' && !['busy','account','expired','versions'].includes(code))
          setError(tr('Preview translation failed. Retry for free or select the original language.'))
        else if (code==='offline') setAvailable(false)
        else setError(errors[code] || tr('Transcription interrupted. Try again to continue.'))
        metrics.event('generation_error',{...context(),reason})
      } else metrics.event('generation_stop',context())
    } finally {
      active.current=null
      setStage('');setStopping(false);setAttempt(0);setCheckingPercent(undefined)
    }
  }
  function download(result?:GeneratedTranslation) {
    const url = URL.createObjectURL(new Blob(['\uFEFF',result?.text ?? toSrt(cues)],{type:'application/x-subrip;charset=utf-8'}))
    const link=document.createElement('a')
    link.href=url;link.download=result ? translatedName(name,result.target,result.variant) : name;link.click()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
    metrics.event('generation_download',{complete,sample:!parts.length,translated:!!result})
  }
  function translate() {
    try {
      const selection=crypto.randomUUID()
      storeDraft(sessionStorage,JSON.stringify({name,content:toSrt(cues),selection,owner:uid,sourceLanguage,targetLanguage,
        translationModel:model,targetVariant,seriesEnabled:!!seriesRef(title.trim()),publicTitle:title.trim() || undefined}))
      metrics.event('generation_translate',{model,automatic:false})
      location.assign(localPath('/translate?from=generator&selection='+selection))
    } catch {
      metrics.event('generation_error',{step:'download',reason:'storage'})
      setFailure({step:'download',reason:'storage'})
      setError(errors.storage)
    }
  }
  const back=localPath(generationPath(target)+(target?'&':'?')+'videoReturn=1')
  const insufficient = balance !== undefined && balance < maximum
  const unavailable = !!targetLanguage && canTranslate===false
  const requestFull=<Button variant={sampleState.ready?'default':'outline'} disabled={!!stage || (!!targetLanguage && !canTranslate)}
    onClick={()=>{metrics.step('full_request',{sample:sampleState.ready});setFullRequested(true)}}>
    {tr('Get subtitles for the full video')}
  </Button>
  useEffect(()=>{
    if (loading || busy || complete || stage || available===undefined) return
    if (available===false) return metrics.gate('offline')
    if (!selected) return
    if (unavailable) return metrics.gate('translator_offline')
    if (!signedIn) return metrics.gate(fullRequested ? (user?'verify':'signin') : '')
    if (balanceFailed) return metrics.gate('balance')
    if (balance===undefined) return
    metrics.gate(insufficient?'credits':'quote',{mode:free?'free':'paid',credits:maximum})
  },[metrics,selected,loading,busy,complete,stage,available,unavailable,signedIn,user,balanceFailed,balance,insufficient,maximum,free,fullRequested])
  return <section className="gen-card" aria-label={tr('Generate subtitles')} id="generator">
    {!selected && backToVideo && <p role="status" className="mb-4 rounded-lg bg-muted p-3">{tr('Return to the tab with your video. This tab has no copy of it.')}</p>}
    {!selected && handoffMiss && <p role="status" className="mb-4 rounded-lg bg-muted p-3">{tr('Choose your video again to continue.')}</p>}
    {!selected && signedIn && <p className="mb-3 text-center">{tr('To resume within 24 hours, choose the same file and audio track on this device.')}</p>}
    {!selected && available && !loading && (free || !user) && <p className="mb-4 text-center font-semibold">
      {user ? tr('Choose one free trial per account. Download a 5-minute subtitle translation or generate subtitles for one video with translation. Full subtitle files use credits.') :
        tr('Try the first minute with translation for free. No account needed.')}
    </p>}
    <input type="file" ref={picker} hidden accept="video/*,audio/*,.mkv,.webm,.m4a,.mp4,.mov,.flac,.wav,.mp3"
      onChange={event=>{const file = event.target.files?.[0]; if (file) void select(file); event.target.value=''}}/>
    {!selected ? <div className={'gen-drop'+(drag?' gen-over':'')}
      onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)}
      onDrop={e=>{e.preventDefault();setDrag(false);void select(e.dataTransfer.files[0])}}>
      <span className="gen-file"><FileVideo size={28}/></span>
      <div className="grow">
        <h2>{tr('Choose a video or audio file')}</h2>
        <p>{tr('Drop a file here')} · MP4, MOV, MKV, WebM, MP3, WAV</p>
      </div>
      <Button size="lg" className="gap-2 min-h-12" disabled={!!stage} onClick={()=>picker.current?.click()}>
        {stage ? <Loader2 className="animate-spin"/> : <Plus size={19}/>} {tr('Choose file')}
      </Button>
    </div> : <>
      <div className="flex items-center gap-3">
        <span className="gen-file"><AudioLines/></span>
        <div className="flex-1 min-w-0">
          <h2 className="truncate" dir="auto">{selected.file.name}</h2>
          <p><bdi dir="ltr">{timecode(selected.duration).split(',')[0]}</bdi>{!complete && signedIn && balance!==undefined && !targetLanguage && <> · {tr('Audio transcription')} · {credits(cost)}</>} {balance!==undefined && <> · {tr('Balance')} · {credits(balance)}</>}</p>
        </div>
        <Button size="icon" variant="outline" aria-label={tr('Remove file')} disabled={!!stage} onClick={()=>void select()}><X size={18}/></Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 my-4">
      {selected.media.audio.length>1 && <label className="grid min-w-0 gap-1 font-medium">{tr('Audio track')}
        <select className="border rounded-lg bg-background p-2 min-h-11 max-w-full" value={selected.id}
          disabled={!!stage || parts.length>0} onChange={e=>void select(selected.file,Number(e.target.value))}>
          {selected.media.audio.map((t,i)=><option key={t.id} value={t.id} disabled={!t.supported}>
            {i+1} · {t.language!=='und' ? languageName(t.language,uiLocale) : tr('Auto-detect')} · {t.codec==='eac3' ? 'E-AC-3' : t.codec==='ac3' ? 'AC-3' : t.codec?.toUpperCase() || '—'}
          </option>)}
        </select>
      </label>}
      <label className="grid min-w-0 gap-1 font-medium">{tr('Subtitle language')}
        <select className="border rounded-lg bg-background p-2 min-h-11 w-full" value={target} disabled={!!stage || complete}
          onChange={event=>{metrics.step('language',{to:event.target.value});setOutput(event.target.value); setVariant('')}}>
          <option value="">{tr('Original audio language')}</option>
          {SUPPORTED_LANGUAGES.map(l=><option key={l.code} value={l.code}>{languageName(l.code,uiLocale,l.name)} · {l.nativeName}</option>)}
        </select>
      </label>
      {selected.media.audio.length===1 && <p className="self-end sm:pb-3">{detected ?
        tr('Audio track')+' · '+languageName(detected,uiLocale) : tr('We detect the spoken language automatically.')}</p>}
      </div>
      {selected.media.audio.some(t=>!t.supported) && <p role="status" className="mb-3">{tr('An unsupported audio track was skipped. Check the selected track before starting.')}</p>}
      {!complete && !busy && (targetLanguage ? <>
        <div className="mb-4 grid items-end gap-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1 text-sm font-medium">{tr('Title for translation context (optional)')}
            <input className="min-w-0 rounded-lg border bg-background px-3 h-11" dir="auto" maxLength={120}
              value={title} onChange={event=>setTitle(event.target.value)} placeholder="The Office S02E03"/>
          </label>
          <VariantPicker language={targetLanguage} value={targetVariant} onChange={setVariant} disabled={!!stage}/>
        </div>
        <fieldset className="min-w-0">
          <legend className="mb-2 text-base font-bold">{tr('Translation quality')}</legend>
          <QualityChoice value={model} onChange={next=>{metrics.step('quality',{model:next});setModel(next)}} translationLimit={quote} disabled={!!stage}/>
        </fieldset>
        {signedIn && balance!==undefined && <section className="gen-quote" aria-live="polite">
          <dl>
            <div><dt>{tr('Audio transcription')} · {transcriptionRate(uiLocale,tr)}</dt><dd>{credits(cost)}</dd></div>
            <div><dt>{tr('Subtitle translation')} · {modelName}</dt><dd>{free ? credits(0) : tr('Up to %1',credits(limit))}</dd></div>
            <div><dt>{tr('Maximum price')}</dt><dd>{credits(maximum)}</dd></div>
          </dl>
          {!free && <p>{tr('The limit assumes %1 subtitles per minute. We charge for the actual number of subtitles and ask before going over the limit.',AUTOMATIC_CUES_PER_MINUTE)}</p>}
          <p>{tr('If the audio is already in this language, you pay for transcription only.')}</p>
        </section>}
        {!signedIn && <details className="my-3 text-sm text-muted-foreground">
          <summary className="cursor-pointer py-2 font-semibold">{tr('Regular price')} · {tr('Up to %1',credits(maximum))}</summary>
          <p>{tr('Audio transcription')} · {credits(cost)} · {tr('Subtitle translation')} · {tr('Up to %1',credits(limit))}</p>
          <p>{tr('If the audio is already in this language, you pay for transcription only.')}</p>
        </details>}
        {unavailable && <p className="mb-3" role="alert">{tr('Automatic translation is unavailable. Select the original language to transcribe only.')}</p>}
      </> : <p className="mb-3">{tr('The result is an SRT in the spoken language. Translation is priced separately.')} {!signedIn && <strong>{tr('Regular price')} · {credits(cost)}</strong>}</p>)}
      {!complete && !busy && (free || !user) && <div className="sb-trial-rate mb-3">
        <CheckCircle2 size={18} className="shrink-0"/>
        {free ? tr('This video is free, including transcription and one Standard or Premium translation.') :
          tr('Choose one free trial per account. Download a 5-minute subtitle translation or generate subtitles for one video with translation. Full subtitle files use credits.')}
      </div>}
      {resumeNote && <p className="mb-3 text-sm" role="status">{resumeNote}</p>}
      {resumeCheck ? <p role="status">{tr('Checking saved parts…')} {checkingPercent!==undefined&&checkingPercent+'%'}</p> : resumeFailed ?
        <div role="alert">{tr('Could not check saved parts. Retry before continuing.')} <Button variant="outline" onClick={()=>setCheckAgain(n=>n+1)}>{tr('Retry')}</Button></div> :
        busy ? <div role="status" className="space-y-2">
        <div className="flex gap-2 items-center"><Loader2 size={18} className="animate-spin"/>
          {checkingPercent!==undefined?tr('Checking the local file…'):stage==='translating'?modelName+' · '+tr('Translating…'):stage==='encoding'?tr('Preparing audio…'):tr('Transcribing audio…')} {checkingPercent??progress}%
        </div>
        {stage!=='translating' && position.total>1 && <p>{tr('Part %1 of %2',position.part,position.total)}</p>}
        {stage!=='translating' && position.total>1 && <p className="text-sm">{tr('Keep this tab visible. You can pause after a part and resume later.')}</p>}
        {attempt>0 && <p>{tr('Reconnecting… Attempt %1 of 4',attempt)}</p>}
        <progress value={checkingPercent??progress} max="100" className="w-full accent-primary"/>
        {(stage!=='translating'||attempt>0) && <Button variant="outline" disabled={stopping} onClick={()=>{
          if (stage==='encoding'||attempt) active.current?.abort()
          else {stop.current=true;setStopping(true)}
        }}>{stage==='encoding'||attempt?tr('Cancel'):tr('Stop after this part')}</Button>}
      </div> : available && !loading && !complete && <>
          <p>
            {tr('Starting a preview or transcription sends audio to DeepInfra. Use recordings you have permission to process.')}
            {targetLanguage && ' '+tr('For a translation, the transcript also goes to the translation service.')}
          </p>
          <div ref={fullPanel} className="gen-primary-actions mt-4 flex flex-wrap gap-3">
            {signedIn && fullRequested && balance!==undefined && <p role="status" className="w-full font-semibold">{tr('Signed in. Review the price and start when ready.')}</p>}
            {!parts.length && !sampleState.ready && <Button variant={signedIn?'outline':'default'} disabled={!!stage || (!!targetLanguage && !canTranslate)} onClick={()=>void run(true)}>
              {tr('Free 1-minute preview')}{target && ' · '+languageName(target,uiLocale)}
            </Button>}
            {!signedIn && !fullRequested && !sampleState.ready && requestFull}
            {signedIn && insufficient && !unavailable && <Button asChild><a href={localPath('/buy-credits')} target="_blank" rel="noopener"
              onClick={()=>metrics.event('generation_store')}>{tr('Buy Credits')}</a></Button>}
            {signedIn && balanceFailed && <Button variant="outline" onClick={()=>setRefreshKey(n=>n+1)}>{tr('Retry')}</Button>}
            {signedIn && (!insufficient || retry) && <Button disabled={!!stage || balance===undefined || (!!targetLanguage && !canTranslate)} onClick={()=>void run(false)}>
              {parts.length || retry ? tr('Continue') : targetLanguage ? tr('Transcribe and translate') : tr('Generate subtitles')}{targetLanguage && ' · '+modelName} · {free ? credits(0) : tr('Up to %1',credits(maximum))}
            </Button>}
          </div>
          {signedIn && insufficient && !unavailable && <p className="mt-2">{tr('Insufficient credits')} · {tr('Return to this tab to keep your file selected.')}</p>}
          {signedIn && balanceFailed && <p role="alert">{tr('Could not load your credit balance.')}</p>}
          {signedIn && <p className="mt-3">{free ? tr('Keep this tab open. Your free SRT will be ready when all parts finish.') : tr('Keep this tab open. Each completed part with speech is charged separately. You can download partial results.')}</p>}
      </>}
      {!stage && !resumeCheck && (sampleState.ready || parts.length>0) && <div ref={statusArea} className="mt-4 border-t pt-4 space-y-3">
        <h2 className="flex items-center gap-2"><CheckCircle2 size={19}/>
          {parts.length ? (resumedParts ? tr('%1 of %2 parts · %3 credits used this session',parts.length,clips.length,spent.toLocaleString(uiLocale)) : tr('%1 of %2 parts · %3 credits used',parts.length,clips.length,spent.toLocaleString(uiLocale))) :
            tr('Free 1-minute preview')+(target?' · '+languageName(target,uiLocale):'')+(displayed?' · '+modelName:'')}</h2>
        {cues.length ? <>
          {complete && translated && <>
            <p>{tr('Audio transcription')} · {credits(spent-translated.charged)}<br/>
              {tr('Subtitle translation')} · {modelName} · {tr('%1 subtitles',cues.length.toLocaleString(uiLocale))} · {credits(translated.charged)}</p>
            {translated.seriesContext && !translated.seriesContext.saved && <p role="status">{tr('Series context could not be saved. Your subtitles are ready.')}</p>}
            {translated.contextFallback && <p role="status">{tr('Scene analysis unavailable. Using nearby dialogue.')}</p>}
          </>}
          {complete && targetLanguage && !translated && !uncertain && <p>{tr('Translation Cost')} · {modelName} · {tr('%1 subtitles',cues.length.toLocaleString(uiLocale))} · {credits(free ? 0 : getTranslationCredits(cues.length,model))}</p>}
          {complete && sourceLanguage===target && <p>{tr('The audio is already in the selected language. No translation charge.')}</p>}
          <pre className="text-sm rounded-lg bg-muted p-3 whitespace-pre-wrap overflow-auto max-h-56" dir="ltr">{displayed?.text ?? toSrt(cues)}</pre>
          <div className="flex flex-wrap gap-3">
            {displayed && <Button className="gap-2" onClick={()=>download(displayed)}><Download size={17}/>{tr('Download SRT')} · {languageName(displayed.target,uiLocale)}</Button>}
            <Button className="gap-2" variant={displayed?'outline':'default'} onClick={()=>download()}><Download size={17}/>{displayed?tr('Original SRT'):tr('Download SRT')}</Button>
            {complete && !translated && !uncertain && (free && targetLanguage ?
              <Button variant="outline" disabled={!canTranslate} onClick={()=>void run(false)}>{tr('Translate Subtitles')} · {languageName(targetLanguage,uiLocale)} · {credits(0)}</Button> :
              <Button variant="outline" onClick={translate}>{tr('Translate Subtitles')}{targetLanguage && ' · '+languageName(targetLanguage,uiLocale)}</Button>)}
            {uncertain && <a className="underline" href={localPath('/dashboard')} target="_blank" rel="noopener">{tr('Translation History')}</a>}
          </div>
          {!signedIn && !loading && available && !fullRequested && sampleState.ready && <div className="gen-primary-actions">{requestFull}</div>}
          {(complete || !parts.length && !fullRequested) && <ResultRating key={complete?'full':'sample-'+target+'-'+model+'-'+targetVariant}
            onRate={stars=>metrics.event('generation_rating',{stars,sample:!complete,translated:!!displayed})}
            source={translated ? 'video-translation' : complete ? 'transcription' : 'preview'}
            attempt={metrics.attempt()} details={{step:complete?'done':'preview',mode:complete?(free?'free':'paid'):'preview',parts:complete?clips.length:1}}
            job={translated?.jobId} target={displayed?.target || (complete?detected:preview?.language)} model={displayed?.model}/>}
        </> : <p>{free && parts.length>0 && !complete ? tr('Keep this tab open. Your free SRT will be ready when all parts finish.') : tr('No speech detected.')}</p>}
      </div>}
      {!signedIn && available && !loading && !stage && !fullRequested && sampleState.ready && !cues.length &&
        <div className="gen-primary-actions mt-4">{requestFull}</div>}
      {!signedIn && available && !stage && fullRequested && <VideoAccess back={back} onStep={step=>metrics.step(step)}/>}
    </>}
    {error && <div className="mt-4 rounded-lg border border-destructive/40 p-3" role="alert">
      <p className="font-medium !text-destructive">{error}</p>
      {!selected && <Button className="mt-3 h-auto min-h-11 whitespace-normal" variant="outline" type="button" onClick={()=>picker.current?.click()}>{tr('Choose another video or audio file')}</Button>}
    </div>}
    {error && !busy && <ResultRating source="error" attempt={metrics.attempt()} model={target?model:undefined} target={target}
      details={{...failure,codec:selected?.media.audio.find(a=>a.id===selected.id)?.codec||undefined}}/>}
    <div className="gen-safe"><LockKeyhole size={15}/>{tr('Video stays on your device. Only audio is sent after you confirm.')}</div>
    {available===false && <p role="status" className="mt-2 text-center">{errors.offline}</p>}
  </section>
}
