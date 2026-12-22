'use client'

import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Star, X } from 'lucide-react'
import { useSite } from '@/i18n/client'
import { useAuth } from '@/hooks/useAuth'
import { authFetch } from '@/lib/auth-fetch'
import { choices, reasonText, type Reason, type Surface, type RatingDetails } from '@/lib/result-feedback'
import { deviceType, track } from '@/lib/traffic/client'
import { requestId } from '@/lib/recover-translation'
import { Button } from '@/components/ui/button'

type Props={details?:RatingDetails;attempt?:string;source:Surface;job?:string;model?:string;target?:string;onRate?:(stars:number)=>void;revisit?:boolean;onClose?:()=>void}
export function ResultRating({source,details,attempt,job,model,target,onRate,revisit,onClose}:Props) {
  const {tr,uiLocale,localPath}=useSite()
  const {user}=useAuth()
  const id=useRef('')
  const root=useRef<HTMLElement>(null)
  const [stars,setStars]=useState(0)
  const [reason,setReason]=useState<Reason|''>('')
  const [comment,setComment]=useState('')
  const [reply,setReply]=useState(false)
  const [saved,setSaved]=useState(false)
  const [busy,setBusy]=useState(!!revisit)
  const [closed,setClosed]=useState(false)
  const [failed,setFailed]=useState(false)
  const question=source==='search' || source==='missing' ? tr('How useful was this search?') :
    source==='translation' ? tr('How was the translation?') :
    source==='error' ? tr('How was your experience?') : tr('How good are these subtitles?')
  const rated=stars>0
  const close=()=>{setClosed(true);onClose?.()}
  useEffect(()=>{
    if(!job || !revisit)return
    const controller=new AbortController()
    authFetch('/api/result-feedback?job='+encodeURIComponent(job),{signal:controller.signal,cache:'no-store'})
      .then(async r=>{
        if(!r.ok)throw Error()
        const {vote}=await r.json()
        if(vote && !controller.signal.aborted){
          setStars(vote.stars);setReason(vote.reason || '');setSaved(!!vote.commented)
        }
      }).catch(()=>{}).finally(()=>{if(!controller.signal.aborted)setBusy(false)})
    return ()=>controller.abort()
  },[job,revisit])
  useEffect(()=>{
    if(!root.current || typeof IntersectionObserver==='undefined')return
    const observer=new IntersectionObserver(rows=>{
      if(rows.some(row=>row.isIntersecting && row.intersectionRatio>=.5)){
        track('rating_view',{source})
        observer.disconnect()
      }
    },{threshold:.5})
    observer.observe(root.current)
    return ()=>observer.disconnect()
  },[source])
  async function save(n:number,why:Reason|'',send=false) {
    if(busy || !n || (send && !comment.trim()))return
    setBusy(true);setFailed(false)
    if(!id.current)id.current=requestId()
    try {
      const response=await authFetch('/api/result-feedback',{method:'POST',keepalive:true,
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({source,job,details,attempt,model,target,stars:n,reason:why,result:id.current,locale:uiLocale,device:deviceType(),
          ...(send?{comment:comment.trim(),reply}:{}),
        }),
      })
      if(!response.ok)throw Error()
      setStars(n);setReason(why);onRate?.(n)
      if(send){setSaved(true);setComment('')}
      track(send?'rating_comment':why?'rating_reason':'rating_saved',{source,stars:n,reason:why})
    } catch {setFailed(true)}
    finally {setBusy(false)}
  }
  if(closed)return null
  return <section ref={root} aria-label={question} className="sb-rating my-4 rounded-xl border bg-card px-4 py-3 text-start text-card-foreground">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
      <h3 className="text-base font-semibold">{question}</h3>
      <div role="group" aria-label={question} className="col-span-2 row-start-2 flex max-w-full sm:col-span-1 sm:row-start-auto">
        {[1,2,3,4,5].map(n=><button type="button" aria-pressed={n===stars} aria-label={n+' / 5'} key={n}
          className="grid min-h-11 w-11 flex-1 place-items-center rounded-lg hover:bg-muted" disabled={busy}
          onClick={()=>void save(n,n===stars?reason:'')}>
          <Star size={23} className={n<=stars?'fill-amber-400 text-amber-500':'text-muted-foreground'}/>
        </button>)}
      </div>
      <button type="button" aria-label={tr('Skip')} className="col-start-2 row-start-1 grid min-h-11 w-11 place-items-center rounded-lg hover:bg-muted sm:col-start-3" onClick={close}><X size={16}/></button>
    </div>
    {rated && <div className="mt-1 space-y-3">
      <div role="status" className="flex items-center gap-2 text-sm font-medium"><CheckCircle2 size={17} className="shrink-0 text-emerald-600"/>{tr('Thank you for your feedback!')}</div>
      {!saved && <>
        <div>
          <p className="mb-2 text-sm font-medium">{stars>=4 ? tr('What worked well?') : tr('What could we improve?')}</p>
          <div className="flex flex-wrap gap-2">{choices(source,stars).map(key=>
            <button type="button" key={key} aria-pressed={reason===key} disabled={busy}
              onClick={()=>void save(stars,reason===key?'':key)}
              className="min-h-11 rounded-xl border px-3 py-2 text-sm font-medium hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary">
              {reasonText(key,tr)}
            </button>
          )}</div>
        </div>
        <textarea rows={2} maxLength={600} className="w-full rounded-xl border bg-background p-3 text-base" value={comment}
          aria-label={tr('Optional comment')} placeholder={tr('Optional comment')} disabled={busy}
          onChange={event=>setComment(event.target.value)}/>
        {user && comment.trim() && <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 shrink-0" checked={reply} onChange={event=>setReply(event.target.checked)}/>
          {tr('Link this comment to my account so I can receive a reply.')}
        </label>}
        <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">{tr('Your rating is saved. Comments are optional.')}</span>
          {comment.trim()?<Button type="button" disabled={busy} onClick={()=>void save(stars,reason,true)}>{tr('Send comment')}</Button>
            : <Button type="button" variant="outline" onClick={close}>{tr('Done')}</Button>}
        </div>
      </>}
      {saved && user && reply && <a className="inline-flex items-center text-primary underline" href={localPath('/my-feedback')}>{tr('My Feedback')}</a>}
    </div>}
    {failed && <div role="alert" className="text-sm text-destructive">{tr('Could not save your rating. Please try again.')}</div>}
  </section>
}
