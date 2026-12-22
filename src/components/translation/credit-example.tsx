'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { useSite } from '@/i18n/client'
import { AUTOMATIC_CUES_PER_MINUTE, automaticTranslationLimit, getTranslationCredits, TYPICAL_MOVIE_LINES, TYPICAL_EPISODE_LINES, SUBTITLES_PER_CREDIT_BATCH } from '@/lib/credit-policy'
import { creditText, QualityExplanation } from './quality-choice'
import { transcriptionRate, creditsPerMinute, exampleEpisodeMinutes, exampleFilmMinutes } from '@/lib/generation'

export function CreditExample({pricing=false}:{pricing?:boolean}) {
  const { tr, uiLocale, localPath } = useSite()
  const [size, setSize] = useState(String(TYPICAL_MOVIE_LINES))
  const [minutes,setMinutes] = useState(String(exampleEpisodeMinutes))
  const [lines,setLines] = useState('')
  const [audio,setAudio] = useState(pricing)
  const count = Number(audio ? minutes : size)
  const examples = audio ? [exampleEpisodeMinutes, exampleFilmMinutes] : [TYPICAL_EPISODE_LINES, TYPICAL_MOVIE_LINES]
  const update = audio ? setMinutes : setSize
  return <section className="sb-estimate">
    <div>
      <h2>{tr('How many credits will I need?')}</h2>
      <p>{tr('5 minutes free · Full files use credits')}</p>
      <p>{audio ? tr('The limit assumes %1 subtitles per minute. We charge for the actual number of subtitles and ask before going over the limit.',AUTOMATIC_CUES_PER_MINUTE) :
        tr('Both keep the original timing. Each file is billed in blocks of %1 subtitles, rounded up.', SUBTITLES_PER_CREDIT_BATCH)}</p>
      <Link prefetch={false} href={localPath(pricing ? (audio?'/generate-subtitles':'/translate') : '/pricing')}>
        {pricing ? (audio ? tr('Generate subtitles') : tr('Translate subtitles')) : tr('Pricing')} <ArrowRight size={17}/>
      </Link>
    </div>
    <div>
      <div className="sb-estimate-input mb-5">
        <button type="button" aria-pressed={!audio} onClick={()=>setAudio(false)}>{tr('Subtitle translation')}</button>
        <button type="button" aria-pressed={audio} onClick={()=>setAudio(true)}>{tr('Audio transcription')}</button>
      </div>
      <div className="sb-estimate-input">
        <label>{audio ? tr('Minutes') : tr('Subtitle count')}<input type="text" inputMode="numeric" dir="ltr" value={audio ? minutes : size} maxLength={audio ? 4 : 6}
          onChange={event => update(event.target.value.replace(/\D/g, ''))} /></label>
        {examples.map(n => <button key={n} type="button" aria-pressed={n === count}
          onClick={() => update(String(n))}>{n.toLocaleString(uiLocale)}</button>)}
      </div>
      {audio && <div className="sb-estimate-input mt-2">
        <label>{tr('Subtitle count (if known)')}<input type="text" inputMode="numeric" dir="ltr" value={lines} placeholder="—" maxLength={6}
          onChange={event=>setLines(event.target.value.replace(/\D/g,''))}/></label>
      </div>}
      <div className="sb-estimate-values" aria-live="polite">
        <p>{tr('Regular price')}</p>
        {audio ? <><div>
          <div><strong>{tr('Audio transcription')}</strong>
            <b>{count ? creditText(count * creditsPerMinute,uiLocale,tr) : '—'}</b>
          </div>
          <p>{transcriptionRate(uiLocale,tr)}</p>
        </div>
        {(['standard','premium'] as const).map(model=>{
          const known=Number(lines)>0
          const extra=known ? getTranslationCredits(Number(lines),model) : automaticTranslationLimit(count,false,model)
          const format=(value:number)=>known ? creditText(value,uiLocale,tr) : tr('Up to %1',creditText(value,uiLocale,tr))
          return <div key={model}>
            <div><strong>{tr('Audio transcription')} + {model==='standard'?'Standard':'Premium'}</strong>
              <b>{count ? format(count*creditsPerMinute+extra) : '—'}</b>
            </div>
            {count>0 && <p>{tr('Translation only')} · {format(extra)}</p>}
          </div>
        })}</> : (['standard', 'premium'] as const).map(model => <div key={model}>
          <div><strong>{model === 'premium' ? 'Premium' : 'Standard'}</strong>
            <b>{count ? creditText(getTranslationCredits(count, model), uiLocale, tr) : '—'}</b>
          </div>
          <p><QualityExplanation model={model}/></p>
        </div>)}
      </div>
    </div>
  </section>
}
