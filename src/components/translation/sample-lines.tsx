'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { SubtitleEntry } from '@/types/subtitle'
import { useSite } from '@/i18n/client'

// Display plain text only. Never render HTML found in a subtitle.
const line=(text:string)=>text.replace(/<\/?(?:i|b|u|font)\b[^>]*>/gi,'').trim()
export function firstLine(original:SubtitleEntry[],translated:SubtitleEntry[]){
  return Math.max(0,translated.findIndex((cue,i)=>original[i] && line(cue.text)!==line(original[i].text) && line(cue.text).length>=8))
}
export function SampleLines({original,translated,cursor}:{cursor:[number,(i:number)=>void];original:SubtitleEntry[];translated:SubtitleEntry[]}){
  const {tr}=useSite()
  const n=Math.min(original.length,translated.length)
  const [index,setIndex]=cursor
  if(!n)return null
  const i=Math.min(index,n-1)
  return <div className="overflow-hidden rounded-xl border bg-muted/30">
    <div className="flex items-center justify-between border-b ps-4 text-xs tabular-nums text-muted-foreground">
      <bdi dir="ltr">{translated[i].startTime.split(/[.,]/)[0]} · {i+1} / {n}</bdi>
      <div className="flex">
        <button type="button" className="grid size-11 place-items-center border-s disabled:opacity-40" aria-label={tr('Previous subtitle')} disabled={i===0} onClick={()=>setIndex(i-1)}><ChevronLeft size={18} className="rtl:rotate-180"/></button>
        <button type="button" className="grid size-11 place-items-center border-s disabled:opacity-40" aria-label={tr('Next subtitle')} disabled={i===n-1} onClick={()=>setIndex(i+1)}><ChevronRight size={18} className="rtl:rotate-180"/></button>
      </div>
    </div>
    <div aria-live="polite" className="max-h-52 space-y-1 overflow-y-auto p-4 [overflow-wrap:anywhere]">
      <p dir="auto" className="whitespace-pre-line text-sm text-muted-foreground">{line(original[i].text)}</p>
      <p dir="auto" className="whitespace-pre-line text-lg font-semibold leading-snug">{line(translated[i].text)}</p>
    </div>
  </div>
}
