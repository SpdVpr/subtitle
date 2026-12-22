'use client'
import {useSite} from '@/i18n/client'
import type {useCreditCheckout} from '@/hooks/use-credit-checkout'
import {CREDIT_PACKS} from '@/lib/stripe-payment-links'
import {Button} from '@/components/ui/button'

export function CheckoutRecovery({item}:{item:ReturnType<typeof useCreditCheckout>['recovery']}){
  const {tr}=useSite()
  if(!item)return null
  return <div role="status" className="my-3 w-full space-y-2 rounded-xl border bg-card p-3 text-start text-sm">
    <p>{tr('Checkout did not open? Continue with the same payment request.')}</p>
    <Button asChild className="min-h-12 h-auto w-full whitespace-normal py-3">
      <a href={item.url} target={item.separate?'_blank':undefined} rel="noreferrer noopener"
        onClick={e=>{if(!item.follow())e.preventDefault()}}>
        {tr('Continue to Stripe · %1 USD',CREDIT_PACKS.find(p=>p.credits===item.credits)?.price||0)}
      </a>
    </Button>
    <button className="min-h-11 w-full underline" type="button" onClick={()=>item.close()}>{tr('Cancel')}</button>
  </div>
}
