'use client'

import {useEffect, useRef, useState} from 'react'
import {useAuth} from '@/hooks/useAuth'
import {useSite} from '@/i18n/client'
import {RegisterForm} from '@/components/forms/register-form'
import {LoginForm} from '@/components/forms/login-form'
import {Button} from '@/components/ui/button'
import {analytics} from '@/lib/analytics'

type Step='register'|'login'|'verify_click'
export function VideoAccess({onStep,back}:{onStep:(step:Step)=>void;back:string}) {
  const {tr,uiLocale}=useSite()
  const {user,loading,sendVerificationEmail,refreshEmailVerification}=useAuth()
  const [signup,setSignup]=useState(true)
  const [message,setMessage]=useState('')
  const [waiting,setWaiting]=useState(false)
  const locked=useRef(false)
  const ref=useRef<HTMLDivElement>(null)
  const locale=uiLocale==='cs'?'cs':'en'
  useEffect(()=>{
    ref.current?.scrollIntoView({block:'nearest'})
  },[user?.uid])
  useEffect(()=>{
    if(!user || user.emailVerified) return
    let disposed=false
    async function check() {
      if(locked.current || document.visibilityState!=='visible')return
      locked.current=true
      try {
        if (await refreshEmailVerification() && !disposed) analytics.emailVerified('email_link_other_tab')
      } finally {locked.current=false}
    }
    const timer=setInterval(check,8000)
    window.addEventListener('focus',check)
    document.addEventListener('visibilitychange',check)
    return ()=>{disposed=true;clearInterval(timer);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check)}
  },[user?.uid,user?.emailVerified,refreshEmailVerification])
  const change=()=>setSignup(v=>!v)
  const onAttempt=()=>onStep(signup?'register':'login')
  async function verify(resend:boolean) {
    if(waiting || locked.current) return
    locked.current=true
    setWaiting(true)
    try {
      if(resend){
        await sendVerificationEmail(back)
        setMessage(tr('Verification email sent! Check your inbox.'))
      } else {
        onStep('verify_click')
        if(await refreshEmailVerification())analytics.emailVerified('email_link_other_tab')
        else setMessage(tr('Not verified yet. Open the link in the email we sent, then come back to this tab.'))
      }
    } catch {setMessage(tr('Check your connection and try again.'))}
    finally{setWaiting(false);locked.current=false}
  }
  return <div ref={ref} className="gen-inline-access">
    {user?<div className="space-y-2" role="status">
      <h3 className="font-bold">{tr('Verify your email to continue.')}</h3>
      <p>{tr('Return to this tab to keep your file selected.')}</p>
      <Button disabled={loading||waiting} onClick={()=>void verify(false)}>{tr("I've verified my email, continue")}</Button>
      <Button disabled={loading||waiting} variant="link" onClick={()=>void verify(true)}>{tr('Resend Verification Email')}</Button>
      {message && <p>{message}</p>}
    </div>:<>
      <h3 className="font-bold">{tr('Sign in or create an account for the full video.')}</h3>
      <p>{tr('Your video and preview stay here. You choose when to start.')}</p>
      <div className="my-3 flex gap-2">
        <Button type="button" disabled={loading} aria-pressed={signup} variant={signup?'default':'outline'} onClick={()=>{if(!signup)change()}}>{tr('Sign Up')}</Button>
        <Button type="button" disabled={loading} aria-pressed={!signup} variant={signup?'outline':'default'} onClick={()=>{if(signup)change()}}>{tr('Sign In')}</Button>
      </div>
      {signup?<RegisterForm locale={locale} inline={{change,back,onAttempt}}/>:<LoginForm locale={locale} inline={{change,back,onAttempt}}/>}
    </>}
  </div>
}
