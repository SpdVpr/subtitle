'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useSite } from '@/i18n/client'
import { isOptedOut } from '@/lib/traffic/client'
import { exitReasons, type CheckoutInfo, type ExitReason } from '@/lib/traffic/checkout'
import { checkoutEvent, onCheckoutReturn } from '@/lib/traffic/checkout-client'

export function CheckoutFeedback() {
  const { user } = useAuth()
  const { tr } = useSite()
  const [prompt, setPrompt] = useState<{uid:string; info:CheckoutInfo}>()
  const uid = user?.uid

  useEffect(() => {
    if (!uid) return
    const dismiss = () => setPrompt(undefined)
    const stop = onCheckoutReturn(uid, info => {
      if (isOptedOut()) return
      setPrompt({uid, info})
      checkoutEvent(info, 'exit_view')
    })
    window.addEventListener('pagehide', dismiss)
    return () => {
      stop?.()
      window.removeEventListener('pagehide', dismiss)
    }
  }, [uid])

  if (!prompt || prompt.uid !== uid) return null
  const labels: Record<ExitReason, string> = {
    exit_price: tr('Too expensive'),
    exit_method: tr('My payment method was missing'),
    exit_loading: tr('Checkout did not load'),
    exit_declined: tr('Payment was declined'),
    exit_later: tr('I’ll buy later'),
    exit_other: tr('Other'),
  }
  return (
    <aside aria-labelledby="checkout-question"
      className="fixed inset-x-3 bottom-3 z-[90] mx-auto max-h-[50dvh] max-w-md overflow-y-auto rounded-2xl border bg-card p-3 text-card-foreground shadow-xl sm:start-auto sm:end-5 sm:w-96">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold" id="checkout-question">{tr('What stopped you from paying? (Optional)')}</h2>
        <button type="button" aria-label={tr('Skip')} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-muted"
          onClick={() => setPrompt(undefined)}><X size={18}/></button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {exitReasons.map(reason => <button key={reason} type="button"
          className="min-h-11 rounded-lg border px-2 py-2 text-sm leading-tight hover:bg-muted"
          onClick={() => {
            checkoutEvent(prompt.info, reason)
            setPrompt(undefined)
          }}>{labels[reason]}</button>)}
      </div>
    </aside>
  )
}
