'use client'

import Link from 'next/link'
import { AudioLines, Captions, ExternalLink, Star } from 'lucide-react'
import { useSite } from '@/i18n/client'
import { useAuth } from '@/hooks/useAuth'
import {CheckoutRecovery} from './checkout-recovery'
import { useCreditCheckout } from '@/hooks/use-credit-checkout'
import { Button } from '@/components/ui/button'
import { CREDIT_PACKS } from '@/lib/stripe-payment-links'
import { getLinesForCredits } from '@/lib/credit-policy'
import { exampleEpisodeMinutes, exampleFilmMinutes, generationCapacity } from '@/lib/generation'

export function PricingIntro({store=false}:{store?:boolean}) {
  const {tr,localPath} = useSite()
  return <header className="mb-5 text-center">
    <h1 className="mb-3 text-4xl font-bold">{store ? tr('Buy Credits') : tr('Credits for transcription and translation')}</h1>
    <p className="text-muted-foreground">{tr('One-time purchase. Credits never expire.')}</p>
    <p className="mx-auto mt-3 max-w-2xl">{tr('Choose one free trial per account. Download a 5-minute subtitle translation or generate subtitles for one video with translation. Full subtitle files use credits.')}</p>
    <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-1">
      <Link prefetch={false} className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline"
        href={localPath('/generate-subtitles')}><AudioLines size={18}/>{tr('Create subtitles from video')}</Link>
      <Link prefetch={false} className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline"
        href={localPath('/translate')}><Captions size={18}/>{tr('Translate subtitles')}</Link>
    </div>
  </header>
}

export function CreditPackages({ store = false }: { store?: boolean }) {
  const { tr, localPath, uiLocale } = useSite()
  const { user, loading:authLoading } = useAuth()
  const { checkout, loading, recovery } = useCreditCheckout()
  const number = (n: number) => n.toLocaleString(uiLocale)
  return <section className="sb-packs mx-auto mb-12 max-w-5xl">
    <p className="mx-auto mb-7 max-w-2xl text-center text-sm text-muted-foreground">
      {store && <span className="mb-2 block font-semibold">{tr('Secure checkout with Stripe. You will return here after payment.')}</span>}
      {tr('Use one balance for both services. Each example shows what the full pack covers on its own.')}
    </p>
    <div className="grid gap-5 lg:grid-cols-3">
      {CREDIT_PACKS.map(pack=>{
        const { credits, price, popular } = pack
        const { minutes, episodes, movies } = generationCapacity(credits)
        const id = 'pack-' + credits
        const target = localPath('/buy-credits#' + id)
        const href = user ? target : localPath('/login?redirect=' + encodeURIComponent(target))
        const variant = popular ? 'default' : 'outline'
        return <article key={credits} id={id} className={'relative scroll-mt-28 border bg-card p-5 sm:p-6 ' + (popular ? 'border-primary' : '')}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold">{credits===500 ? tr('Starter Pack') : credits===1200 ? tr('Popular Pack') : tr('Professional Pack')}</h2>
            {popular && <Star aria-label={tr('Most Popular')} className="shrink-0 fill-primary text-primary" size={18}/>}
          </div>
          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-1">
            <strong className="text-3xl tabular-nums">{number(credits)} <span className="text-sm font-medium">{uiLocale==='cs'?'kreditů':tr('credits')}</span></strong>
            <bdi dir="ltr" className="text-xl font-bold">{price} USD</bdi>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{credits===500 ? tr('Credits never expire') : tr('Includes %1 bonus credits',number(credits===1200 ? 200 : 500))}</p>
          <div className="sb-pack-details my-5 grid gap-4 text-sm">
            <div className="rounded-xl bg-primary/5 p-3">
              <h3 className="mb-1.5 flex items-center gap-2 font-bold"><AudioLines size={17} className="shrink-0 text-primary"/>{tr('Audio transcription')}</h3>
              <p className="font-semibold">{tr('%1 minutes of audio',number(minutes))}</p>
              <p className="mt-1 text-muted-foreground">{tr('%1 films of %2 minutes or %3 episodes of %4 minutes',number(movies),number(exampleFilmMinutes),number(episodes),number(exampleEpisodeMinutes))}</p>
            </div>
            <div className="px-3">
              <h3 className="mb-1.5 flex items-center gap-2 font-bold"><Captions size={17} className="shrink-0 text-primary"/>{tr('Subtitle translation')}</h3>
              <p>{tr('Up to %1 Standard subtitle lines',number(getLinesForCredits(credits,'standard')))}</p>
              <p>{tr('Up to %1 Premium subtitle lines',number(getLinesForCredits(credits,'premium')))}</p>
            </div>
          </div>
          {store && user ?
            <Button className="mt-auto h-auto min-h-12 w-full gap-2 whitespace-normal py-3" onClick={()=>void checkout(credits,'store')} variant={variant} disabled={loading!==null||!!recovery}>
              {loading===credits ? tr('Opening secure payment…') : tr('Continue to Stripe · %1 USD',price)}<ExternalLink size={16}/>
            </Button> :
            <Button className="mt-auto w-full" asChild variant={variant}>
              <Link prefetch={false} href={href}>{!authLoading && user ? tr('Buy Now') : tr('Sign In to Purchase')}</Link>
            </Button>}
          {recovery?.credits===credits && <CheckoutRecovery item={recovery}/>}
        </article>
      })}
    </div>
  </section>
}
