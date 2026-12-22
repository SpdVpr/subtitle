'use client'

import {useExposure} from '@/hooks/use-translator-trace'
import { useEffect, useRef } from 'react'
import { LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CreditPicker } from './credit-picker'
import { useSite } from '@/i18n/client'
import {CheckoutRecovery} from './checkout-recovery'
import { useCreditCheckout } from '@/hooks/use-credit-checkout'
import { CREDIT_PACKS } from '@/lib/stripe-payment-links'
import { packOptions } from '@/lib/credit-purchase'
import { analytics } from '@/lib/analytics'
import { track } from '@/lib/traffic/client'

type Props = {
  sample?: boolean
  source: 'next-file' | 'translator'
  cost: number; balance: number; episodes?: boolean; preserveTab?: boolean; continuing?:boolean
}

export function FileOffer({ sample, source, cost, balance, episodes, preserveTab, continuing }: Props) {
  const { tr, uiLocale } = useSite()
  const { loading, checkout, recovery } = useCreditCheckout()
  const { recommended, shortfall } = packOptions(CREDIT_PACKS, balance, cost)
  const ref = useRef<HTMLElement>(null)
  const seen = useRef(false)
  const buy=useRef<HTMLButtonElement>(null)
  useExposure(buy,recommended&&shortfall?source+'-'+recommended.credits:'',()=>{
    track('purchase_visible',{source,credits:recommended?.credits})
    if(sample)track('sample_offer',{credits:cost})
    if(continuing)track('continue_visible',{credits:cost})
  },1000)
  const price = (value: number) => value.toLocaleString(uiLocale, { style: 'currency', currency: 'USD', currencyDisplay: 'code', minimumFractionDigits: 2, maximumFractionDigits: 3 })
  const fmt = (n: number) => n.toLocaleString(uiLocale)
  const separate = source === 'next-file' || !!preserveTab
  useEffect(() => {
    if (!ref.current || seen.current || !shortfall) return
    const observe = () => {
      if (seen.current) return
      seen.current = true
      if (continuing) track('continue_cost',{credits:cost})
      analytics.pricingViewed(source)
      track('pack_offer', { source, need: shortfall, inline: true })
    }
    if (!('IntersectionObserver' in window)) { observe(); return }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { observe(); observer.disconnect() }
    })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [source, shortfall, continuing, cost])
  if (!shortfall) return null
  return <section ref={ref} className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
    <h3 className="font-semibold">{sample ? tr('Complete the full translation') : source === 'next-file' ? tr('Another file of this length') : tr('Your file is ready to translate')}</h3>
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <span>{tr('Translation Cost')} · <strong>{tr('%1 credits', fmt(cost))}</strong></span>
      {recommended && <span className={sample ? 'text-sm font-semibold text-primary' : 'text-sm'}>
        {sample ? tr('At the pack rate ≈ %1', price(cost * recommended.price / recommended.credits))
          : <>≈ <bdi>{price(cost * recommended.price / recommended.credits)}</bdi></>}
      </span>}
    </div>
    {source === 'translator' && !sample && <p className="text-sm">{tr('Balance')} · {tr('%1 credits', fmt(balance))} · {tr('You need %1 more credits.', fmt(shortfall))}</p>}
    {recommended && <>
      {sample && recommended.files > 1 && <p className="text-sm">
        {tr('This pack covers about %1 translations like this one.', fmt(recommended.files))}
      </p>}
      {!sample && recommended.files > 0 && <p className="text-sm">
        {episodes ? tr('This pack covers %1 episodes of this length.', fmt(recommended.files))
          : tr('About %1 files of this length', fmt(recommended.files))}
      </p>}
      {source==='translator'&&<p className="text-sm font-semibold" aria-live="polite">
        {tr('After this translation, you will have %1 credits left.',fmt(recommended.remaining))}
      </p>}
      <Button ref={buy} type="button" className="h-auto min-h-12 w-full gap-2 whitespace-normal rounded-xl"
        variant={source === 'next-file' ? 'outline' : 'default'} disabled={loading !== null||!!recovery}
        onClick={() => { if(sample)track('sample_checkout',{credits:recommended.credits}); if (continuing) track('continue_pack',{credits:recommended.credits}); void checkout(recommended.credits, source, separate) }}>
        <LockKeyhole className="h-4 w-4 shrink-0" />
        {loading ? tr('Opening secure payment…') : tr('Buy %1 credits · %2 USD', fmt(recommended.credits), recommended.price)}
      </Button>
      <CheckoutRecovery item={recovery}/>
      <p className="text-xs text-muted-foreground">{tr('One-time purchase. Credits never expire.')} {separate
        ? tr('Payment opens in another tab so your files stay here.')
        : tr('Your file will be ready when you return. You choose when to start.')}</p>
    </>}
    {!loading && !recovery && <CreditPicker source={source} balance={balance} cost={cost} preserveTab={separate} sample={sample}
      label={recommended ? tr('Other packs') : tr('Buy credits')}
      className={recommended ? 'min-h-11 w-full bg-transparent text-primary shadow-none hover:bg-primary/10' : 'min-h-11 w-full'} />}
  </section>
}
