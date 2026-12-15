'use client'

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
import { track } from '@/lib/traffic/client'
import { videoTracker } from '@/lib/traffic/generation-client'
import { Button } from '@/components/ui/button'
import { ResultRating } from '@/components/feedback/result-rating'

type Selection = { file:File; media:LocalMedia; id:number; duration:number }
type Stage = 'reading'|'encoding'|'transcribing'|'translating'|''
const route = '/api/generate-subtitles'

export function Generator() {
  const {tr, localPath, uiLocale} = useSite()
  const {user, loading} = useAuth()
  const uid = user?.uid
  const [metrics] = useState(()=>videoTracker(track))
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
  const [progress,setProgress] = useState(0)
  const [error,setError] = useState('')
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

  function resetResult() {
    setFullRequested(false)
    setFirstRun(undefined); videoKey.current=''
    setTranslated(undefined); setUncertain(false)
    setError(''); setParts([]); setPreview(undefined); setSpent(0); setRetry(false)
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

  async function select(file?:File, id?:number) {
    if (stage) return
    resetResult()
    if (id===undefined) {
      if (file) metrics.select(file.name)
      else metrics.remove()
      setTitle(file ? recordingTitle(file.name) : '')
      media.current?.close()
      media.current=null
      setSelected(undefined)
    }
    if (!file) return
    setStage('reading')
    try {
      const current = media.current ?? await (await import('@/lib/generation-media')).inspectFile(file)
      media.current=current
      const chosen = id ?? current.audio.find(t=>t.supported)!.id
      const duration = await current.duration(chosen)
      setSelected({media:current,file,id:chosen,duration})
      const codec=current.audio.find(t=>t.id===chosen)?.codec || ''
      metrics.event('generation_ready',{minutes:Math.ceil(duration/60),
        codec:/^(aac|ac3|eac3|mp3|opus|vorbis|flac|pcm)$/.test(codec)?codec:'other'})
    } catch (e) {
      const code=e instanceof Error ? e.message : ''
      setError(errors[code] || errors.audio)
      metrics.event('generation_error',{step:'reading',reason:['track','duration','codec'].includes(code)?code:'format'})
    } finally {setStage('')}
  }
  async function run(sample:boolean) {
    if (!selected || !available || stage || active.current) return
    if (!sample && (!signedIn || !uid)) return
    if (targetLanguage && !canTranslate) return
    const controller = new AbortController()
    const {signal} = controller
    active.current=controller
    stop.current=false
    setStopping(false)
    setError('')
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
    let part=ready.length
    const context=()=>({mode,step:phase,part,parts:work.length,sec:elapsed()})
    if (sample || ready.length<work.length) {
      metrics.event(sample?'generation_preview':'generation_start',{mode,guest,free:!sample && free,retry:retry || ready.length>0,
        minutes,parts:work.length,...(targetLanguage ? {model,to:targetLanguage} : {})})
    }
    try {
      for (let i=ready.length;i<work.length;i++) {
        const clip=work[i]
        part=i+1
        phase='encoding'
        if (i===parts.length || sample) metrics.step(phase,context())
        setStage('encoding')
        setProgress(Math.floor(100*i/work.length))
        let bytes:ArrayBuffer
        try {
          bytes=await selected.media.encode(selected.id,clip,signal,value=>{
            setProgress(Math.floor(100*(i+.35*value)/work.length))
          })
        } catch (e) {throw Error(e instanceof Error && e.message==='codec'?'codec':'audio')}
        signal.throwIfAborted()
        phase='transcribing'
        if (i===parts.length || sample) metrics.step(phase,context())
        setStage('transcribing')
        // Keep the first detected speech language across cuts and retries.
        // A later clip can start with music or a voice in another language.
        const language = ready.find(part=>part.language)?.language
        const session=guest ? guestPreviewSession() : undefined
        const response = await authFetch(route,{
          method:'POST',body:bytes,signal,
          headers:{'Content-Type':'audio/webm','x-duration':String(selected.duration),
            'x-part':String(i),'x-mode':sample?'preview':free?'trial':'full','x-credits':String(free ? 0 : clip.cost),
            ...(session?{'x-preview-session':session}:{}),
            ...(!sample && free && i>0 ? {'x-video':videoKey.current} : {}),
            ...(language ? {'x-audio-language':language} : {})},
        })
        const result = await response.json().catch(()=>{throw Error('provider')})
        signal.throwIfAborted()
        if (!response.ok || !Array.isArray(result.cues)) throw Error(result.error || 'provider')
        if (!sample && free) videoKey.current=result.key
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
          minute=await translatePreview(minute,choice,title,signal,authFetch)
          signal.throwIfAborted()
          setPreview(minute)
        }
        metrics.event('generation_sample_done',{...context(),guest,speech,detected:language,to:target,model,
          translated:!!previewState(minute,choice).translated})
        return
      }
      if (parts.length<work.length) {
        metrics.event('generation_done',{...context(),speech,free,detected:language,to:target})
      }
      if (!sample && uid && speech && target && !stop.current) {
        if (language===target) return
        const original=ready.flatMap(part=>part.cues)
        phase='translating'
        setStage('translating')
        setProgress(0)
        metrics.event('generation_translate',{to:target,model,automatic:true,mode})
        const {translateGenerated}=await import('@/lib/generated-translation')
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
    } catch(e) {
      if (!signal.aborted) {
        const code = e instanceof Error ? e.message : ''
        if (code==='trial' || code==='restart') {
          resetResult()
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
        metrics.event('generation_error',{...context(),reason:Object.hasOwn(errors,code)?code:
          e instanceof TypeError?'network':phase==='translating'?'translation':'provider'})
      } else metrics.event('generation_stop',context())
    } finally {
      active.current=null
      setStage('');setStopping(false)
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
      setError(errors.storage)
    }
  }
  const auth = '?redirect='+encodeURIComponent(localPath(generationPath(target)))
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
    {!selected && available && !loading && (free || !user) && <p className="mb-4 text-center font-semibold">
      {user ? tr('One free file per new account. Translate your subtitles or generate them from a video, including translation.') :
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
        <p>{tr('Drop a file here')} · MP4, MKV, WebM, MP3, WAV</p>
      </div>
      <Button size="lg" className="gap-2 min-h-12" disabled={!!stage} onClick={()=>picker.current?.click()}>
        {stage ? <Loader2 className="animate-spin"/> : <Plus size={19}/>} {tr('Choose file')}
      </Button>
    </div> : <>
      <div className="flex items-center gap-3">
        <span className="gen-file"><AudioLines/></span>
        <div className="flex-1 min-w-0">
          <h2 className="truncate" dir="auto">{selected.file.name}</h2>
          <p><bdi dir="ltr">{timecode(selected.duration).split(',')[0]}</bdi>{!complete && !targetLanguage && <> · {tr('Audio transcription')} · {credits(cost)}</>} {balance!==undefined && <> · {tr('Balance')} · {credits(balance)}</>}</p>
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
        <section className="gen-quote" aria-live="polite">
          <dl>
            <div><dt>{tr('Audio transcription')} · {transcriptionRate(uiLocale,tr)}</dt><dd>{credits(cost)}</dd></div>
            <div><dt>{tr('Subtitle translation')} · {modelName}</dt><dd>{free ? credits(0) : tr('Up to %1',credits(limit))}</dd></div>
            <div><dt>{tr('Maximum price')}</dt><dd>{credits(maximum)}</dd></div>
          </dl>
          {!free && <p>{tr('The limit assumes %1 subtitles per minute. We charge for the actual number of subtitles and ask before going over the limit.',AUTOMATIC_CUES_PER_MINUTE)}</p>}
          <p>{tr('If the audio is already in this language, you pay for transcription only.')}</p>
        </section>
        {unavailable && <p className="mb-3" role="alert">{tr('Automatic translation is unavailable. Select the original language to transcribe only.')}</p>}
      </> : <p className="mb-3">{tr('The result is an SRT in the spoken language. Translation is priced separately.')}</p>)}
      {!complete && !busy && (free || !user) && <div className="sb-trial-rate mb-3">
        <CheckCircle2 size={18} className="shrink-0"/>
        {free ? tr('This video is free, including transcription and one Standard or Premium translation.') :
          tr('One free file per new account. Translate your subtitles or generate them from a video, including translation.')}
      </div>}
      {busy ? <div role="status" className="space-y-2">
        <div className="flex gap-2 items-center"><Loader2 size={18} className="animate-spin"/>
          {stage==='translating'?modelName+' · '+tr('Translating…'):stage==='encoding'?tr('Preparing audio…'):tr('Transcribing audio…')} {progress}%
        </div>
        <progress value={progress} max="100" className="w-full accent-primary"/>
        {stage!=='translating' && <Button variant="outline" disabled={stopping} onClick={()=>{
          if (stage==='encoding') active.current?.abort()
          else {stop.current=true;setStopping(true)}
        }}>{stage==='encoding'?tr('Cancel'):tr('Stop after this part')}</Button>}
      </div> : available && !loading && !complete && <>
          <p>
            {tr('Starting a preview or transcription sends audio to DeepInfra. Use recordings you have permission to process.')}
            {targetLanguage && ' '+tr('For a translation, the transcript also goes to the translation service.')}
          </p>
          <div className="flex flex-wrap gap-3 mt-4">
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
      {!stage && (sampleState.ready || parts.length>0) && <div className="mt-4 border-t pt-4 space-y-3">
        <h2 className="flex items-center gap-2"><CheckCircle2 size={19}/>
          {parts.length ? tr('%1 of %2 parts · %3 credits used',parts.length,clips.length,spent.toLocaleString(uiLocale)) :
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
          {(complete || !parts.length) && <ResultRating key={complete?'full':'sample-'+target+'-'+model+'-'+targetVariant}
            onRate={stars=>metrics.event('generation_rating',{stars,sample:!complete,translated:!!displayed})}
            source={translated ? 'video-translation' : complete ? 'transcription' : 'preview'}
            job={translated?.jobId} target={displayed?.target || (complete?detected:preview?.language)} model={displayed?.model}/>}
        </> : <p>{free && parts.length>0 && !complete ? tr('Keep this tab open. Your free SRT will be ready when all parts finish.') : tr('No speech detected.')}</p>}
      </div>}
      {!signedIn && available && !loading && !stage && !fullRequested && sampleState.ready &&
        <div className="mt-4">{requestFull}</div>}
        {!signedIn && !loading && available && !stage && fullRequested && <div className="gen-auth">
          <div className="gen-auth-copy">
            <h3>{user ? tr('Verify your email to continue.') : tr('Sign in or create an account for the full video.')}</h3>
            <p>{tr('Return to this tab to keep your file selected.')}</p>
          </div>
          <div className="gen-auth-actions">
            <Button asChild>
              <a href={localPath((user ? '/verify-email' : '/login')+auth)} target="_blank" rel="noopener"
                onClick={()=>metrics.step(user?'verify_click':'login')}>
                {user ? tr('Verify Email') : tr('Sign In')}
              </a>
            </Button>
            {!user && <Button asChild variant="outline">
              <a target="_blank" rel="noopener" href={localPath('/register'+auth)} onClick={()=>metrics.step('register')}>{tr('Sign Up')}</a>
            </Button>}
          </div>
        </div>}
    </>}
    {error && <p className="mt-3 text-destructive" role="alert">{error}</p>}
    {error && !cues.length && !busy && <ResultRating source="error"/>}
    <div className="gen-safe"><LockKeyhole size={15}/>{tr('Video stays on your device. Only audio is sent after you confirm.')}</div>
    {available===false && <p role="status" className="mt-2 text-center">{errors.offline}</p>}
  </section>
}
