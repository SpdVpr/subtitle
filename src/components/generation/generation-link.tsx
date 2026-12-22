'use client'

import Link from 'next/link'
import { AudioLines, ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSite } from '@/i18n/client'
import { searchStep } from '@/lib/traffic/finder-client'
import { track } from '@/lib/traffic/client'
import { generationPath } from '@/lib/generation'
import { languageName } from '@/i18n/site'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'

type Source = 'search'|'catalog'|'anime'|'results'|'catalog-results'|'anime-results'|'season-results'
export function GenerationLink({from,target,series=false,finder}:{finder?:string;from:Source;target?:string|null;series?:boolean}) {
  const {tr,localPath,uiLocale} = useSite()
  const empty = from==='search' || from==='anime'
  const ref = useRef<HTMLAnchorElement>(null)
  const [available,setAvailable] = useState(empty)
  useEffect(()=>{
    if (empty) return
    const controller = new AbortController()
    fetch('/api/generate-subtitles',{signal:controller.signal})
      .then(r=>r.json()).then(data=>setAvailable(data.available===true)).catch(()=>{})
    return ()=>controller.abort()
  },[empty])
  useEffect(()=>{
    if (!ref.current || typeof IntersectionObserver==='undefined') return
    const observer = new IntersectionObserver(entries=>{
      if (entries.some(r=>r.isIntersecting && r.intersectionRatio>=.5)) {
        track('generation_offer',{from})
        observer.disconnect()
      }
    },{threshold:.5})
    observer.observe(ref.current)
    return ()=>observer.disconnect()
  },[from,available,target])
  if (!empty && !available) return null
  function clicked() {
    track('generation_click',{from})
    searchStep(finder,'video')
  }
  const href=localPath(generationPath(target))
  const output=SUPPORTED_LANGUAGES.find(l=>l.code===target)
  if (from.endsWith('results')) return <div className={'sb-generate-action'+(from==='results' ? '' : ' sb-generate-inline')}>
    <span>{series ? tr('Missing an episode or can’t find matching subtitles?') : tr('Subtitles don’t match your video?')}</span>
    <Link ref={ref} prefetch={false} href={href} onClick={clicked}>
      <AudioLines size={19} aria-hidden="true"/>{tr('Create subtitles from video')}
    </Link>
  </div>
  return <Link ref={ref} prefetch={false} href={href}
    onClick={clicked}
    className="my-3 flex items-center gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 hover:border-primary">
    <AudioLines className="shrink-0 text-primary"/>
    <span className="grow">
      <strong className="block text-base">{tr('Generate subtitles from video')}{output && ' · '+languageName(output.code,uiLocale,output.name)}</strong>
      <span className="text-sm text-muted-foreground">{tr('Choose your video. We detect the language and create an SRT in your chosen language.')}</span>
    </span>
    <ArrowRight size={18} className="shrink-0"/>
  </Link>
}
