'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useSite } from '@/i18n/client'
import { useAuth } from '@/hooks/useAuth'
import { authFetch } from '@/lib/auth-fetch'
import { getStoredAttribution } from '@/components/analytics/attribution-tracker'
import { activeFinder } from '@/lib/traffic/finder-client'
import { analytics } from '@/lib/analytics'
import { flush, track } from '@/lib/traffic/client'
import { checkoutKey, pendingKey, purchaseChannel, validSession, type CheckoutSource } from '@/lib/credit-purchase'
import { CREDIT_PACKS } from '@/lib/stripe-payment-links'

let separateCheckoutUntil = 0

export function useCreditCheckout() {
  const { user } = useAuth()
  const { tr, uiLocale } = useSite()
  const busy = useRef(false)
  const [loading, setLoading] = useState<number | null>(null)

  useEffect(() => {
    const reset = () => { busy.current = false; setLoading(null) }
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [])

  async function checkout(credits: number, source: CheckoutSource, preserveTab = false) {
    const pack = CREDIT_PACKS.find(item => item.credits === credits)
    if (!user || busy.current || !pack) return false
    busy.current = true
    setLoading(credits)
    let leaving = false
    track('pack_click', { source, credits })
    let popup: Window | null = null
    try {
      // Only leave a translation tab when there is a readable, matching draft.
      // Files and filenames stay in this browser, never in Stripe metadata or the return URL.
      let selection = ''
      if (source === 'translator' && !preserveTab) {
        try {
          const draft = JSON.parse(sessionStorage.getItem(pendingKey) || 'null')
          if (draft?.content && (!draft.owner || draft.owner === user.uid)) {
            selection = draft.selection || crypto.randomUUID()
            sessionStorage.setItem(pendingKey, JSON.stringify({ ...draft, selection, owner: user.uid }))
          }
        } catch { selection = '' }
      }
      const separate = preserveTab || (source === 'translator' && !selection)
      if (separate) {
        popup = window.open('about:blank', '_blank')
        if (!popup) {
          track('checkout_error', { source, reason: 'popup' })
          toast.error(tr('Allow a new tab to keep your files open during payment.'))
          return false
        }
        popup.opener = null
        popup.document.title = tr('Buy Credits')
        popup.document.body.textContent = tr('Opening secure payment…')
      }
      const attribution = getStoredAttribution() || {}
      const campaign = Object.fromEntries(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']
        .filter(key => typeof attribution[key] === 'string').map(key => [key, attribution[key].slice(0, 150)]))
      const response = await authFetch('/api/stripe/credit-checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credits, source, finder: activeFinder(), locale: uiLocale, separate, campaign, attempt: crypto.randomUUID() }),
      })
      if (!response.ok) throw new Error('Checkout unavailable')
      const { id, url } = await response.json()
      if (!validSession(id) || new URL(url).origin !== 'https://checkout.stripe.com') throw new Error('Invalid checkout')
      if (selection && !separate) {
        sessionStorage.setItem(checkoutKey, JSON.stringify({ sessionId: id, selection, uid: user.uid, createdAt: Date.now() }))
      }
      analytics.packageSelected(credits, pack.price, 'credits_' + credits)
      analytics.beginCheckout(credits, pack.price, 'credits_' + credits, 'card')
      track('pack_selected', { source, credits })
      flush()
      if (popup) {
        if (popup.closed) return false
        separateCheckoutUntil = Date.now() + 60 * 60 * 1000
        popup.location.replace(url)
      } else {
        window.location.assign(url)
        leaving = true
      }
      return true
    } catch {
      popup?.close()
      track('checkout_error', { source })
      toast.error(tr('Purchase failed. Please try again.'))
      return false
    } finally {
      if (!leaving) { busy.current = false; setLoading(null) }
    }
  }

  return { checkout, loading }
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
