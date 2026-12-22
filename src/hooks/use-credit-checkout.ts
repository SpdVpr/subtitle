'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useSite } from '@/i18n/client'
import { useAuth } from '@/hooks/useAuth'
import { authFetch } from '@/lib/auth-fetch'
import { getStoredAttribution } from '@/components/analytics/attribution-tracker'
import { activeFinder } from '@/lib/traffic/finder-client'
import { analytics } from '@/lib/analytics'
import {requestId} from '@/lib/recover-translation'
import {checkoutEvent,createSession,saveReturn,watchDeparture} from '@/lib/traffic/checkout-client'
import {stripeDestination,type CheckoutInfo} from '@/lib/traffic/checkout'
import { deviceType, isOptedOut, flush, track } from '@/lib/traffic/client'
import { checkoutKey, pendingKey, purchaseChannel, validSession, type CheckoutSource } from '@/lib/credit-purchase'
import { CREDIT_PACKS } from '@/lib/stripe-payment-links'

let separateCheckoutUntil = 0

export function useCreditCheckout() {
  const {user}=useAuth()
  const {tr,uiLocale}=useSite()
  const busy=useRef(false)
  const [loading,setLoading]=useState<number|null>(null)
  const [pending,setPending]=useState<{url:string;info:CheckoutInfo;owner:string;at:number}>()
  const account=useRef(user?.uid)
  account.current=user?.uid
  const exit=useRef<(()=>void)|undefined>(undefined)
  const hint=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  useEffect(()=>{
    function reset(){
      busy.current=false
      setLoading(null)
      setPending(undefined)
      clearTimeout(hint.current)
      exit.current?.()
    }
    function show(e:PageTransitionEvent){if(e.persisted)reset()}
    window.addEventListener('pageshow',show)
    return ()=>{window.removeEventListener('pageshow',show);clearTimeout(hint.current);exit.current?.()}
  },[])
  const recovery=pending&&user?.uid===pending.owner?{
    url:pending.url,separate:pending.info.separate,credits:pending.info.credits,
    close(){setPending(undefined);setLoading(null);busy.current=false;exit.current?.()},
    follow(){
      if(Date.now()-pending.at>20*60000){this.close();return false}
      checkoutEvent(pending.info,'fallback')
      checkoutEvent(pending.info,'redirect')
      if(!pending.info.separate){
        saveReturn(pending.info,pending.owner)
        exit.current?.()
        exit.current=watchDeparture(pending.info)
      }else separateCheckoutUntil=Date.now()+3600000
      return true
    }
  }:undefined

  async function checkout(credits:number,source:CheckoutSource,preserveTab=false) {
    const pack=CREDIT_PACKS.find(item=>item.credits===credits)
    if(!user||busy.current||!pack||recovery)return false
    let attempt:string
    try{attempt=requestId()}catch{
      toast.error(tr('Purchase failed. Please try again.'))
      return false
    }
    busy.current=true
    setLoading(credits)
    const info:CheckoutInfo={flow:attempt.replaceAll('-','').slice(0,16),source,credits,separate:preserveTab}
    let leaving=false
    let popup:Window|null=null
    try {
      try{track('pack_click',{source,credits})}catch{}
      let selection=''
      if(source==='translator'&&!preserveTab){
        try {
          const draft=JSON.parse(sessionStorage.getItem(pendingKey)||'null')
          if(draft?.content&&(!draft.owner||draft.owner===user.uid)){
            const id=draft.selection||requestId()
            sessionStorage.setItem(pendingKey,JSON.stringify({...draft,selection:id,owner:user.uid}))
            selection=id
          }
        }catch{selection=''}
      }
      const separate=preserveTab||(source==='translator'&&!selection)
      info.separate=separate
      checkoutEvent(info,'intent')
      if(separate){
        try{
          popup=window.open('about:blank','_blank')
          if(popup){
            popup.opener=null
            popup.document.title=tr('Buy Credits')
            popup.document.body.textContent=tr('Opening secure payment…')
          }
        }catch{popup?.close();popup=null}
        if(!popup)checkoutEvent(info,'popup')
      }
      let attribution:ReturnType<typeof getStoredAttribution>
      try{attribution=getStoredAttribution()||{}}catch{attribution={}}
      const campaign=Object.fromEntries(['utm_source','utm_medium','utm_campaign','utm_content','utm_term']
        .filter(key=>typeof attribution[key]==='string').map(key=>[key,attribution[key].slice(0,150)]))
      const body=JSON.stringify({credits,source,finder:activeFinder(),locale:uiLocale,separate,campaign,attempt,
        measure:!isOptedOut(),device:deviceType()})
      const {id,url}=await createSession(authFetch,body,()=>checkoutEvent(info,'retry'))
      if (!validSession(id)||!stripeDestination(url)||account.current!==user.uid)throw Error('checkout')
      checkoutEvent(info,'created')
      if(selection&&!separate){
        sessionStorage.setItem(checkoutKey,JSON.stringify({sessionId:id,selection,uid:user.uid,createdAt:Date.now()}))
      }
      try {
        analytics.packageSelected(credits, pack.price, 'credits_' + credits)
        analytics.beginCheckout(credits, pack.price, 'credits_' + credits, 'card')
        track('pack_selected',{source,credits})
        flush()
      } catch { /* Optional trackers must not block a redirect. */ }
      const recover=()=>setPending({url,owner:user.uid,info,at:Date.now()})
      if(separate){
        if(!popup||popup.closed){recover();return false}
        separateCheckoutUntil=Date.now()+3600000
        saveReturn(info,user.uid,popup)
        try {popup.location.replace(url)}catch{popup.close();recover();return false}
        checkoutEvent(info,'redirect')
      }else{
        saveReturn(info,user.uid)
        exit.current=watchDeparture(info)
        checkoutEvent(info,'redirect')
        try{window.location.assign(url)}catch{exit.current();recover();return false}
        leaving=true
        hint.current=setTimeout(()=>{if(document.visibilityState==='visible')recover()},5500)
      }
      return true
    } catch {
      popup?.close()
      checkoutEvent(info,'error')
      track('checkout_error',{source})
      toast.error(tr('Purchase failed. Please try again.'))
      return false
    } finally {
      if(!leaving){busy.current=false;setLoading(null)}
    }
  }

  return {checkout,loading,recovery}
}

// Returning to an open batch or result must not clear the File objects. A signal
// only prompts a new authenticated balance read. It never grants any credits.
export function useRefreshOnReturn(refresh: () => void) {
  const latest = useRef(refresh)
  latest.current = refresh
  useEffect(() => {
    let last = 0
    const onFocus = () => {
      if (Date.now() > separateCheckoutUntil || document.visibilityState !== 'visible' || Date.now() - last < 1200) return
      last = Date.now()
      latest.current()
    }
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) onFocus() }
    let channel: BroadcastChannel | undefined
    try {
      channel = new BroadcastChannel(purchaseChannel)
      channel.onmessage = event => {
        if (event.data === 'confirmed') { separateCheckoutUntil = 0; latest.current() }
      }
    } catch {}
    window.addEventListener('focus', onFocus)
    window.addEventListener('pageshow', onShow)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      channel?.close()
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('pageshow', onShow)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [])
}
