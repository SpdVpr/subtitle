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
  useEffect(() => analytics.pricingViewed('cs_pricing'), [])
  return (
    <div className="py-4 sm:py-6 md:py-8">
      <div className="sb-pricing sb-width">
        <PricingIntro />
        <CreditPackages />
        <CreditExample pricing />
        {/* Payment Methods */}
        <div className="text-center mb-12">
          <h2 className="text-2xl font-bold mb-4">Možnosti platby</h2>
          <div className="flex items-center justify-center gap-8 text-muted-foreground">
            <div className="flex items-center gap-2">
              <ExternalLink className="w-5 h-5" />
              <span>Kreditní/debetní karty</span>
            </div>
          </div>
          <p className="text-sm text-muted-foreground mt-2">
            Bezpečné platby zajišťuje Stripe
          </p>
        </div>

        {/* FAQ Section */}
        <div className="max-w-3xl mx-auto mb-12">
          <h2 id="faq" className="text-2xl font-bold text-center mb-8">Často kladené otázky</h2>
          <div className="space-y-6">
            <div>
              <h3 className="font-semibold mb-2">{tr('How much does it cost?')}</h3>
              <p className="text-muted-foreground">{transcriptionExamples(uiLocale,tr)}</p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">Jak fungují kredity?</h3>
              <p className="text-muted-foreground">
                Standard stojí 0,5 kreditu a Premium 1,5 kreditu za každých započatých 20 titulků.
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">Vyprší kredity?</h3>
              <p className="text-muted-foreground">
                Kredity nevyprší. Kdykoli je můžete využít na přepis zvuku i překlad titulků.
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">Do kterých jazyků můžete překládat?</h3>
              <p className="text-muted-foreground">
                Podporujeme 94 jazyků včetně všech hlavních světových jazyků.
                Naše AI poskytuje kontextově přesné překlady pro přesné výsledky.
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">Mohu získat refundaci?</h3>
              <p className="text-muted-foreground">
                Refundaci posuzujeme do 30 dnů od nákupu, pokud nebyl použit žádný ze zakoupených kreditů.
                Kontaktujte náš tým podpory pro pomoc.
              </p>
            </div>
          </div>
        </div>

      </div>
    </div>
  )
}
