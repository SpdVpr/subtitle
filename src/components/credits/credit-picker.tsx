'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useState } from 'react'
import { Coins, CheckCircle2, X, LockKeyhole, Loader2 } from 'lucide-react'
import { useSite } from '@/i18n/client'
import {CheckoutRecovery} from './checkout-recovery'
import { useCreditCheckout } from '@/hooks/use-credit-checkout'
import { Button } from '@/components/ui/button'
import { CREDIT_PACKS } from '@/lib/stripe-payment-links'
import { packOptions, type CheckoutSource } from '@/lib/credit-purchase'
import { analytics } from '@/lib/analytics'
import { track } from '@/lib/traffic/client'

type Props = {
  source: Exclude<CheckoutSource, 'store'>
  balance: number
  cost: number
  sample?: boolean
  preserveTab?: boolean
  className?: string
  label?: string
}

export function CreditPicker({ source, balance, cost, sample, preserveTab = false, className, label }: Props) {
  const { tr, uiLocale } = useSite()
  const { checkout, loading, recovery } = useCreditCheckout()
  const [open, setOpen] = useState(false)
  const [choice, setChoice] = useState(0)
  const { choices, shortfall, recommended } = packOptions(CREDIT_PACKS, balance, cost)
  const selected = choices.find(item => item.credits === choice) || recommended
  const fmt = (n: number) => n.toLocaleString(uiLocale, { maximumFractionDigits: 1 })
  const separate = preserveTab || source !== 'translator'

  // Close the restored picker when the user returns with the browser Back button.
  // Keep the manual recovery link visible if navigation never happened.
  useEffect(() => {
    if (!open) return
    const restored = (event: PageTransitionEvent) => { if (event.persisted) setOpen(false) }
    window.addEventListener('pageshow', restored)
    return () => window.removeEventListener('pageshow', restored)
  }, [open])

  return (
    <Dialog.Root open={open} onOpenChange={next => {
      if (loading && !recovery) return
      if(!next)recovery?.close()
      setOpen(next)
      if (next) {
        setChoice(recommended?.credits || 0)
        if (source==='next-file') track('continue_prices',{credits:cost})
        analytics.pricingViewed(source)
        track('pack_offer', { source, need: shortfall })
      }
    }}>
      <Dialog.Trigger asChild>
        <Button type="button" className={className}>
          <Coins className="me-2 h-4 w-4 shrink-0" />{label || tr('Buy credits')}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[92] bg-slate-950/55" />
        <Dialog.Content dir={uiLocale === 'ar' ? 'rtl' : 'ltr'} lang={uiLocale}
          className="fixed bottom-0 left-1/2 z-[93] max-h-[94dvh] w-full max-w-lg -translate-x-1/2 overflow-y-auto rounded-t-2xl bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:p-6">
          <div className="mb-1 flex items-center justify-between gap-3">
            <Dialog.Title className="text-xl font-bold">{tr('Buy Credits')}</Dialog.Title>
            <Dialog.Close className="grid h-11 w-11 shrink-0 place-items-center rounded-lg hover:bg-muted" aria-label={tr('Close')}>
              <X className="h-5 w-5" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="text-sm text-muted-foreground">
            {tr('One-time purchase. Credits never expire.')}
          </Dialog.Description>
          <div className="my-4 space-y-1 rounded-xl bg-muted p-3 text-sm">
            <div className="flex items-center justify-between gap-2"><span>{tr('Balance')}</span><bdi>{tr('%1 credits', fmt(balance))}</bdi></div>
            {cost > 0 && <div className="flex justify-between gap-2">
              <span>{source === 'next-file' ? tr('Another file of this length') : tr('Translation Cost')}</span>
              <bdi>{tr('%1 credits', fmt(cost))}</bdi>
            </div>}
            {shortfall > 0 && source !== 'next-file' && <p className="font-semibold text-primary">
              {tr('You need %1 more credits.', fmt(shortfall))}
            </p>}
          </div>
          <fieldset disabled={loading !== null} className="space-y-2">
            <legend className="sr-only">{tr('Buy Credits')}</legend>
            {choices.map(pack => (
              <label key={pack.credits} className={'flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border p-3 ' +
                (pack.credits === selected?.credits ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted/50')}>
                <input type="radio" name="credit-pack" value={pack.credits} className="h-5 w-5 shrink-0 accent-primary"
                  checked={pack.credits === selected?.credits} onChange={() => {recovery?.close();setChoice(pack.credits)}} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{tr('%1 credits', fmt(pack.credits))}</span>
                  {pack.credits === recommended?.credits && shortfall > 0 && (
                    <span className="block text-xs font-medium text-primary">{tr('Smallest pack that covers the cost')}</span>
                  )}
                  {source !== 'batch' && pack.files > 0 && <span className="block text-xs text-muted-foreground">
                    {tr('About %1 files of this length', fmt(pack.files))}
                  </span>}
                </span>
                <bdi className="shrink-0 text-lg font-bold">{pack.price} USD</bdi>
              </label>
            ))}
          </fieldset>
          <div className="my-3 flex items-start gap-2 text-sm" role="status">
            {selected?.enough ? <>
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              {tr('Balance after purchase: %1 credits', fmt(balance + selected.credits))}
            </> : <p className="font-medium text-amber-700 dark:text-amber-300">
              {selected ? tr('Still missing %1 credits after purchase.', fmt(-selected.remaining))
                : tr('No single pack covers this amount. Try fewer files or a different quality.')}
            </p>}
          </div>
          <Button type="button" className="h-auto min-h-12 w-full gap-2 whitespace-normal rounded-xl"
            disabled={!selected || loading !== null||!!recovery}
            onClick={async () => {
              if (!selected) return
              if (sample) track('sample_checkout', {credits:selected.credits, source:'picker'})
              if (await checkout(selected.credits, source, separate) && separate) setOpen(false)
            }}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockKeyhole className="h-4 w-4" />}
            {loading ? tr('Opening secure payment…') : selected ? tr('Continue to Stripe · %1 USD', selected.price) : tr('Buy Credits')}
          </Button>
          <CheckoutRecovery item={selected?.credits===recovery?.credits?recovery:undefined}/>
          <p className="mt-2 text-center text-xs text-muted-foreground">{separate
            ? tr('Payment opens in another tab so your files stay here.')
            : tr('Your file will be ready when you return. You choose when to start.')}</p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
