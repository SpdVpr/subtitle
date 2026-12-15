'use client'

import { useEffect } from 'react'
import { ExternalLink } from 'lucide-react'
import { CreditPackages, PricingIntro } from '@/components/credits/credit-packages'
import { CreditExample } from '@/components/translation/credit-example'
import { analytics } from '@/lib/analytics'
import { transcriptionExamples } from '@/lib/generation'
import { useSite } from '@/i18n/client'

export default function PricingPage() {
  const { tr,uiLocale } = useSite()
  useEffect(() => analytics.pricingViewed('pricing'), [])
  return (
    <div className="py-4 sm:py-6 md:py-8">
      <div className="sb-pricing sb-width">
        <PricingIntro />
        <CreditPackages />
        <CreditExample pricing />
        {/* Payment Methods */}
        <div className="text-center mb-12">
          <h2 className="text-2xl font-bold mb-4">{tr("Payment Options")}</h2>
          <div className="flex items-center justify-center gap-8 text-muted-foreground">
            <div className="flex items-center gap-2">
              <ExternalLink className="w-5 h-5" />
              <span>{tr("Credit/Debit Cards")}</span>
            </div>
          </div>
          <p className="text-sm text-muted-foreground mt-2">
            {tr("Secure payments powered by Stripe")}
          </p>
        </div>

        {/* FAQ Section */}
        <div className="max-w-3xl mx-auto mb-12">
          <h2 id="faq" className="text-2xl font-bold text-center mb-8">{tr("Frequently Asked Questions")}</h2>
          <div className="space-y-6">
            <div>
              <h3 className="font-semibold mb-2">{tr('How much does it cost?')}</h3>
              <p className="text-muted-foreground">{transcriptionExamples(uiLocale,tr)}</p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">{tr("How do credits work?")}</h3>
              <p className="text-muted-foreground">
                {tr("Standard translation costs 0.5 credits per 20 subtitles, Premium costs 1.5 credits per 20 subtitles. Credits are deducted based on the actual number of lines processed and the model you choose.")}
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">{tr("Do credits expire?")}</h3>
              <p className="text-muted-foreground">
                {tr("Credits never expire")}
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">{tr("Which translation languages are available?")}</h3>
              <p className="text-muted-foreground">
                {tr("We support 94 languages including all major world languages. Our AI provides context-aware translations for accurate results.")}
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">{tr("Can I get a refund?")}</h3>
              <p className="text-muted-foreground">
                {tr("We consider refunds within 30 days of purchase when none of the purchased credits have been used. Contact our support team for assistance.")}
              </p>
            </div>
          </div>
        </div>

      </div>
    </div>
  )
}
