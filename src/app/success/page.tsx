'use client'

import {returning} from '@/lib/traffic/checkout-client'
import { Suspense, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { CheckCircle, CircleHelp, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSite } from '@/i18n/client'
import { useAuth } from '@/hooks/useAuth'
import { authFetch } from '@/lib/auth-fetch'
import { trackPurchase } from '@/lib/analytics'
import { track } from '@/lib/traffic/client'
import { checkoutKey, pendingKey, purchaseChannel, resumeSelection, validSession } from '@/lib/credit-purchase'
import { CreditsDisplay } from '@/components/ui/credits-display'

type Receipt = { credits: number; amount: number; currency: string }
type Status = 'waiting' | 'pending' | 'confirmed'

function PurchaseReturn() {
  const { tr, localPath, uiLocale } = useSite()
  const { user, loading } = useAuth()
  const params = useSearchParams()
  const router = useRouter()
  const id = params.get('session_id')
  const cancelled = params.get('cancelled') === '1'
  const separate = params.get('separate') === '1'
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<Status>('waiting')
  const [receipt, setReceipt] = useState<Receipt>()
  const [resume, setResume] = useState('')
  const reported = useRef(false)
  const uid = user?.uid

  useEffect(() => {
    if (!uid || cancelled || !validSession(id)) return
    returning(uid,'return')
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const delays = [1000, 1500, 2000, 3000, 5000, 7500, 10000]
    let step = 0
    setStatus('waiting')
    setReceipt(undefined)
    setResume('')
    async function check() {
      let confirmed: Receipt | undefined
      try {
        const response = await authFetch('/api/stripe/credit-checkout?session_id=' + encodeURIComponent(id!), {
          cache: 'no-store', signal: controller.signal,
        })
        if (response.status === 200) confirmed = (await response.json()).receipt
      } catch { /* The webhook or network may still be catching up. */ }
      if (controller.signal.aborted) return
      if (!confirmed) {
        if (step < delays.length) timer = setTimeout(check, delays[step++])
        else {
          setStatus('pending')
          returning(uid!,'pending')
          track('payment_pending')
        }
        return
      }
      setReceipt(confirmed)
      setStatus('confirmed')
      if (!reported.current) {
        reported.current = true
        returning(uid!,'confirmed')
        try{trackPurchase(id!, confirmed.amount, confirmed.currency)}catch{}
        window.dispatchEvent(new CustomEvent('refreshCredits'))
        try {
          const channel = new BroadcastChannel(purchaseChannel)
          channel.postMessage('confirmed')
          channel.close()
        } catch {}
      }
      if (!separate) {
        try {
          const selected = resumeSelection(sessionStorage.getItem(checkoutKey), sessionStorage.getItem(pendingKey), uid!, id!, Date.now())
          if (selected) {
            const path = localPath('/translate?resumed=1&selection=' + encodeURIComponent(selected))
            setResume(path)
            timer = setTimeout(() => router.replace(path), 2500)
          }
        } catch {}
      }
    }
    void check()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [uid, id, cancelled, separate, attempt, localPath, router])

  const legacy = !validSession(id)
  const waiting = !cancelled && (loading || (!!uid && !legacy && status === 'waiting'))
  const paid = !cancelled && !!uid && !legacy && status === 'confirmed' && !!receipt
  const heading = cancelled ? tr('Payment cancelled') : waiting ? tr('Checking your payment…')
    : !uid ? tr('Sign In') : legacy ? tr('Current Balance:')
    : paid ? tr('Payment successful') : tr('Waiting for confirmation')
  return (
    <main className="mx-auto max-w-lg px-4 py-10 sm:py-20">
      <section className="space-y-5 rounded-2xl border bg-card p-5 text-center shadow-sm sm:p-8" aria-live="polite">
        {waiting ? <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
          : paid ? <CheckCircle className="mx-auto h-12 w-12 text-emerald-600" />
          : <CircleHelp className="mx-auto h-10 w-10 text-muted-foreground" />}
        <h1 className="text-2xl font-bold">{heading}</h1>
        {paid && receipt && <p className="text-lg font-semibold text-emerald-700 dark:text-emerald-300">
          +{tr('%1 credits', receipt.credits.toLocaleString(uiLocale))} · <bdi>{receipt.amount} USD</bdi>
        </p>}
        {!waiting && uid && !cancelled && (legacy || paid) && <CreditsDisplay className="justify-center" showBuyButton={false} />}
        {!waiting && uid && legacy && !cancelled && <Button variant="outline" className="min-h-11 w-full"
          onClick={() => window.dispatchEvent(new CustomEvent('refreshCredits'))}>{tr('Check again')}</Button>}
        {!waiting && !uid && !cancelled && <Button asChild className="h-auto min-h-11 w-full">
          <Link href={localPath('/login?redirect=' + encodeURIComponent(localPath('/success') + '?' + params.toString()))}>{tr('Sign In')}</Link>
        </Button>}
        {!waiting && uid && !legacy && !cancelled && !paid && <>
          <p className="text-sm text-muted-foreground">{tr('We have not confirmed this payment yet. Check again before paying a second time.')}</p>
          <Button className="min-h-11 w-full" onClick={() => setAttempt(n => n + 1)}>{tr('Check again')}</Button>
          <Link href={localPath('/contact')} className="block text-sm text-primary underline">{tr('Contact Us')}</Link>
        </>}
        {resume && paid && <>
          <p>{tr('Taking you back to your translation...')}</p>
          <Button className="min-h-11 w-full" onClick={() => router.replace(resume)}>{tr('Continue now')}</Button>
        </>}
        {separate && (paid || cancelled) && <p>{tr('Return to the original tab to continue with your files.')}</p>}
        {!separate && !resume && !waiting && uid && (legacy || paid || cancelled) && <Button asChild className="min-h-11 w-full">
          <Link href={localPath('/translate')}>{tr('Translate subtitles')}</Link>
        </Button>}
        {!waiting && uid && <Link className="block text-sm text-primary underline" href={localPath('/dashboard#translations')}>{tr('Dashboard')}</Link>}
      </section>
    </main>
  )
}

export default function SuccessPage() {
  return <Suspense fallback={null}><PurchaseReturn /></Suspense>
}
