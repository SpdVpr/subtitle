'use client'

import { useRef } from 'react'
import { CheckCircle2, Search } from 'lucide-react'
import { languageName } from '@/i18n/site'
import { useSite } from '@/i18n/client'
import { useExposure } from '@/hooks/use-translator-trace'
import { track } from '@/lib/traffic/client'
import { episodeInfo, episodeCode } from '@/lib/episode-continuation'
import { getTranslationCredits, type TranslationModel } from '@/lib/credit-policy'
import { CREDIT_PACKS } from '@/lib/stripe-payment-links'
import { creditText } from './quality-choice'
import { CreditPicker } from '@/components/credits/credit-picker'
import { FileUpload } from './file-upload'

type Props = {
  onFile: (file:File)=>Promise<boolean>
  source:string; target:string; model:TranslationModel; variant:string; count:number
  title?:string; anime?:boolean; seriesId?:number|string; balance:number|null; hideOffer:boolean; seriesEnabled:boolean; encoding?:string
}

export function ContinueAfterFree({onFile,source,target,variant,model,count,title,anime,seriesEnabled,encoding,seriesId,balance,hideOffer}:Props) {
  const {tr,uiLocale,localPath}=useSite()
  const ref=useRef<HTMLHeadingElement>(null)
  // No local file name is passed to the finder.
  const episode = !anime && title ? episodeInfo(title) : null
  const next = episode && episode.episode<999 ? episodeCode(episode.season,episode.episode+1) : ''
  const params = new URLSearchParams({targetLanguage:target,translationModel:model,seriesContext:seriesEnabled?'on':'off'})
  params.set('follow',next?'episode':'more')
  if (source && source!=='auto' && source!==target) params.set('searchLanguage',source)
  if (variant) params.set('targetVariant',variant)
  if (anime) params.set('tab','anime')
  if (episode && next) {
    params.set('q',episode.series+' '+next)
    params.set('type','episode')
    if (episode.year) params.set('year',episode.year)
    if (/^[1-9]\d{0,10}$/.test(String(seriesId))) params.set('seriesId',String(seriesId))
  }
  const cost = getTranslationCredits(count,model)
  const pack = CREDIT_PACKS.find(p=>p.credits>=cost)
  const files = pack ? Math.floor(pack.credits/cost) : 0
  const search = <a className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2 text-center text-sm font-semibold bg-primary text-primary-foreground hover:bg-primary/90"
    onClick={()=>{
      track(next?'continue_episode':'continue_search',{model,target})
      if(next) track('next_episode')
    }} href={localPath('/subtitles-search?'+params)}>
    <Search size={16} className="shrink-0"/>{next?tr('Find episode %1',next):tr('Find Subtitles')}
  </a>
  useExposure(ref,'free-next',()=>track('continue_view',{model,target}))
  return <section className="space-y-3 rounded-xl border bg-muted/40 p-3 sm:p-4">
    <div className="flex items-center gap-2 text-sm text-emerald-800 dark:text-emerald-300">
      <CheckCircle2 size={16} className="shrink-0"/>{tr('Your first translation was free')}
    </div>
    <div>
      <h2 ref={ref} className="text-lg font-semibold">{tr('Translate another file')}</h2>
      <p className="mt-1 text-sm font-medium">
        <bdi>{source==='auto'?tr('Detect automatically'):languageName(source,uiLocale)} → {languageName(target,uiLocale)}</bdi>
        {' · '}{model==='premium'?'Premium':'Standard'}
      </p>
    </div>
    <div className="grid items-start gap-2 sm:grid-cols-2">
      {search}
      <FileUpload mediaTarget={target} mediaModel={model} mediaVariant={variant} secondary locale={uiLocale==='cs'?'cs':'en'} compactLabel={tr('Choose the next file')} fallbackEncoding={encoding}
        onBrowse={()=>track('continue_browse',{model,target})}
        onFileSelect={onFile} selectedFile={null} onFileRemove={()=>{}} count={null}/>
      {!next && <span className="text-xs text-muted-foreground sm:col-span-2">{tr('Have a file? Choose SRT, VTT or ZIP. Otherwise search by title.')}</span>}
    </div>
    <p className="text-sm">{tr('Check the exact cost before you start. Choosing a file uses no credits.')}</p>
    {count>0 && !hideOffer && <div className="space-y-2 border-t pt-3 text-sm">
      <div className="flex flex-wrap justify-between gap-1">
        <span>{tr('Another file of this length')}</span><strong>{creditText(cost,uiLocale,tr)}</strong>
      </div>
      {balance!==null && (balance>=cost
        ? <p>{tr('Balance')} · {creditText(balance,uiLocale,tr)}</p>
        : <>
          {pack && files>1 && <p>{tr('A %1 USD pack covers %2 files of this length.',pack.price,files.toLocaleString(uiLocale))}</p>}
          <CreditPicker source="next-file" balance={balance} cost={cost} preserveTab label={tr('View credit packs')}
            className="h-auto min-h-11 w-full whitespace-normal rounded-xl border border-primary/40 bg-card font-semibold text-primary shadow-none hover:bg-muted"/>
        </>)}
    </div>}
  </section>
}
