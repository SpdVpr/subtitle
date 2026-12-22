'use client'

import {useEffect,useRef,useState} from 'react'
import {useSite} from '@/i18n/client'
import {deviceType} from '@/lib/traffic/client'
import {releasePath} from '@/lib/result-feedback'
import {publicRelease} from '@/lib/subtitle-availability.mjs'
import {Button} from '@/components/ui/button'
import {X} from 'lucide-react'

// Only the last link opened in this tab asks for feedback. Do not equate
// clicking an external link with a successful download.
const opened='subtitlebot-open-source'
type Selection={page?:string;ref:string;language:string;place:string}
type Alternative = {url:string; id?:string|number}
export function useExternalCheck(findAlternative?:()=>Alternative|undefined){
  const [check,setCheck]=useState<{info:Selection;attempt:number;alternative?:Alternative}>()
  const serial=useRef(0)
  const pending=useRef<(()=>void)|undefined>(undefined)
  useEffect(()=>()=>{pending.current?.()},[])
  function open(page:string,language:string,place:'catalog'|'results'|'offer',legacyId?:string|number,alternate=false){
    window.dispatchEvent(new Event(opened))
    const ref=publicRelease(page,legacyId)||'unknown'
    // Put the inline prompt in the originating tab. Some phone browsers
    // restore tabs without firing focus/visibilitychange, so don't depend on them.
    function cancel(){
      window.removeEventListener(opened,cancel)
      setCheck(undefined)
      pending.current=undefined
    }
    pending.current=cancel
    window.addEventListener(opened,cancel)
    setCheck({info:{ref,language,place,page:releasePath(page)},attempt:++serial.current,
      alternative:alternate ? undefined : findAlternative?.()})
  }
  return {open,widget:check?<Question key={check.attempt} info={check.info} close={()=>pending.current?.()}
    alternative={check.alternative} onAlternative={next=>open(next.url,check.info.language,'results',next.id,true)}/>:null}
}
function Question({info,close,alternative,onAlternative}:{
  info:Selection;close:()=>void;alternative?:Alternative;onAlternative:(next:Alternative)=>void
}){
  const {tr,uiLocale,localPath}=useSite()
  const [state,setState]=useState<'ask'|'why'|'sending'|'ok'|'failed'|'retry'>('ask')
  const [again,setAgain]=useState('')
  const choices=[
    ['removed',tr('Page removed')],['verification',tr('Verification blocked me')],
    ['version',tr('Wrong version')],['other',tr('Other')],
  ]
  async function send(answer:string){
    if(state==='sending')return
    setAgain(answer)
    setState('sending')
    try{
      // An explicit answer is sent independently from optional usage analytics.
      const response=await fetch('/api/source-feedback',{method:'POST',credentials:'omit',keepalive:true,
          headers:{'Content-Type':'application/json'},body:JSON.stringify({...info,answer,locale:uiLocale,device:deviceType()})})
      if(!response.ok)throw Error()
      setState(answer==='ok'?'ok':'failed')
    }catch{setState('retry')}
  }
  return <section className="w-full min-w-0 basis-full rounded-lg border bg-muted/40 p-3 text-start text-sm" aria-live="polite">
    <div className="flex items-start justify-between gap-2">
      <strong className="mt-1">{state==='ask'?tr('Did the download from OpenSubtitles work?'):
        state==='why'?tr('What went wrong?'):state==='sending'?tr('Saving…'):state==='retry'?tr('Check your connection and try again.'):tr('Thank you for your feedback!')}</strong>
      <button type="button" aria-label={tr('Skip')} className="flex h-10 w-10 shrink-0 items-center justify-center" onClick={close}><X size={17}/></button>
    </div>
    <div className="flex flex-wrap gap-2">
      {state==='ask' && <>
        <Button type="button" className="min-h-11" variant="outline" onClick={()=>void send('ok')}>{tr('Yes')}</Button>
        <Button type="button" className="min-h-11" variant="outline" onClick={()=>setState('why')}>{tr('No, report a problem')}</Button>
      </>}
      {state==='why' && choices.map(([key,text])=><Button type="button" key={key} variant="outline" className="h-auto min-h-11 max-w-full whitespace-normal" onClick={()=>void send(key)}>{text}</Button>)}
      {state==='retry' && <Button type="button" onClick={()=>void send(again)}>{tr('Retry')}</Button>}
      {state==='failed' && <>
        <p className="basis-full">{tr('Try another available release or create subtitles from your own video.')}</p>
        {alternative && <Button asChild variant="outline" className="h-auto min-h-11 whitespace-normal">
          <a href={alternative.url} rel="noopener noreferrer" target="_blank" onClick={()=>onAlternative(alternative)}>
            {tr('Try another release')}
          </a>
        </Button>}
        <a className="py-2 font-semibold underline" href={localPath('/generate-subtitles')}>{tr('Generate subtitles')}</a>
        <a className="py-2 font-semibold underline" href={localPath('/translate?manual=1')}>{tr('I have a subtitle file')}</a>
      </>}
    </div>
  </section>
}
