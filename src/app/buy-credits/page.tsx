'use client'

import { useEffect } from 'react'
import { useSite } from '@/i18n/client'
import { useAuth } from '@/hooks/useAuth'
import { useCredits } from '@/contexts/credits-context'
import { CreditsDisplay } from '@/components/ui/credits-display'
import { VoucherRedemption } from '@/components/ui/voucher-redemption'
import { CreditPackages, PricingIntro } from '@/components/credits/credit-packages'
import { CreditExample } from '@/components/translation/credit-example'
import { analytics } from '@/lib/analytics'

export default function BuyCreditsPage() {
  const { tr, uiLocale } = useSite()
  const { user } = useAuth()
  const { refreshCredits } = useCredits()
  useEffect(() => analytics.pricingViewed(uiLocale === 'cs' ? 'cs_buy_credits' : 'buy_credits'), [uiLocale])
  return <div className="sb-pricing sb-width py-8">
    <PricingIntro store />
    {user && <div className="mb-6 flex flex-wrap items-center justify-center gap-3">
      <span>{tr('Current Balance:')}</span>
      <CreditsDisplay showBuyButton={false}/>
    </div>}
    <CreditPackages store />
    {user && <VoucherRedemption onRedemptionSuccess={()=>refreshCredits()}/>}
    <CreditExample pricing />
  </div>
}
