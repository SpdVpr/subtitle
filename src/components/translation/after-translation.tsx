'use client'

import { useState } from 'react'
import { CheckCircle2, FilePlus2, Search } from 'lucide-react'
import { useSite } from '@/i18n/client'
import { TranslationFeedback } from './translation-feedback'
import { Button } from '@/components/ui/button'
import { FileOffer } from '@/components/credits/file-offer'
import { EpisodeContinuation } from './episode-continuation'
import { getTranslationCredits, type TranslationModel } from '@/lib/credit-policy'
import { episodeInfo } from '@/lib/episode-continuation'
import { track } from '@/lib/traffic/client'

type Props = {
  sample?: boolean
  seriesEnabled: boolean; seriesId?: string | number
  source: string; target: string; variant: string; model: TranslationModel; count: number
  balance: number | null; downloaded: boolean; free: boolean; title?: string; filename: string
  hideOffer: boolean; onOfferHidden: (hide:boolean)=>void; anime?: boolean; job?: string; onNew: () => void; onEdit: () => void
}

export function AfterTranslation({ sample, hideOffer, onOfferHidden, anime, seriesEnabled, seriesId, source, target, variant, model, count, balance, downloaded, free, title, filename, job, onNew, onEdit }: Props) {
  const { localPath, tr, uiLocale } = useSite()
  const [choosingSeries, setChoosingSeries] = useState(false)
  const cost = getTranslationCredits(count, model)
  const episode = (title && episodeInfo(title)) || episodeInfo(filename, true)
  const series = !!episode || /episode[\s._-]*\d+/i.test(filename)
  const settings = new URLSearchParams({ seriesContext: seriesEnabled ? 'on' : 'off', targetLanguage: target, targetVariant: variant, translationModel: model })
  if (anime) settings.set('tab', 'anime')
  return <div className="space-y-4">
    {!sample && free && !downloaded && <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100">
      <strong className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4" />{tr('Your first translation was free')}</strong>
      <p className="mt-1">{tr('Regular cost: %1 credits. You paid 0 USD.', cost.toLocaleString(uiLocale))}</p>
    </div>}
    <TranslationFeedback job={job} free={free} downloaded={downloaded} onEdit={onEdit} onHideOffer={onOfferHidden}>
    {(sample || !(free && downloaded)) && <section className="space-y-2 border-t pt-4">
      <h3 className="font-semibold">{downloaded ? tr('Do you have more subtitles to translate?') : tr('Translate another file')}</h3>
      {downloaded && <p className="text-sm text-muted-foreground">{tr('Your language and quality settings are saved.')}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="button" variant="outline" className="h-auto min-h-12 gap-2 whitespace-normal rounded-xl"
          onClick={() => { track('next_file', { series }); onNew() }}>
          <FilePlus2 className="h-4 w-4 shrink-0" />{tr('Choose subtitles')}
        </Button>
        <Button asChild variant="outline" className="h-auto min-h-12 gap-2 whitespace-normal rounded-xl">
          <a href={localPath('/subtitles-search?' + settings)}><Search className="h-4 w-4 shrink-0" />{tr('Find Subtitles')}</a>
        </Button>
      </div>
    </section>}
    </TranslationFeedback>
    {sample ? null : !anime && episode ? <EpisodeContinuation seriesEnabled={seriesEnabled} seriesId={seriesId} onSelection={setChoosingSeries} current={episode} source={source} target={target} variant={variant} model={model} />
      : series && <a className="block min-h-11 text-primary underline" href={localPath('/batch?' + settings)}>{tr('Translate the whole season')}</a>}
    {!sample && !(free && downloaded) && !choosingSeries && !hideOffer && balance !== null && balance < cost &&
      <FileOffer source="next-file" cost={cost} balance={balance} episodes={series} preserveTab />}
  </div>
}
