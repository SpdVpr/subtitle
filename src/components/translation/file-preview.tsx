'use client'

import { Captions, Check, ChevronLeft, ChevronRight, FileText } from 'lucide-react'
import { useState } from 'react'
import { useSite } from '@/i18n/client'
import type { SubtitleEntry } from '@/types/subtitle'

export function FilePreview({ cues, done, anime, cursor }: { cursor?: [number,(i:number)=>void]; cues: SubtitleEntry[]; done: boolean; anime?: boolean }) {
  const { tr } = useSite()
  const local = useState(0)
  const [position,setIndex] = cursor ?? local
  const index = Math.min(position, Math.max(cues.length - 1, 0))
  const cue = cues[index]
  return <aside className="sb-preview">
    <div className={anime ? 'sb-screen sb-screen-anime' : 'sb-screen'}>
      <span className="sb-cc"><Captions size={23}/></span>
      <div className="sb-caption" dir="auto">
        <span>{cue ? cue.text.replace(/<[^>]+>|\{\\[^}]+\}/g, '') : tr('We made it just in time.')}</span>
      </div>
      {cues.length > 1 ? (
        <input className="sb-seek" type="range" min={0} max={cues.length - 1} value={index}
          aria-label={tr('Preview')} aria-valuetext={cue.startTime}
          onChange={event => setIndex(event.currentTarget.valueAsNumber)} />
      ) : <div className="sb-timeline"><span style={{ width: cue ? '100%' : '37%' }} /></div>}
    </div>
    <div className="sb-preview-bar">
      <div>
        <strong>{done ? tr('Preview') : cue ? tr('Original subtitles') : tr('Example')}</strong>
        <small dir="ltr">{cue ? cue.startTime + ' – ' + cue.endTime : '00:01:23,400 – 00:01:26,100'}</small>
      </div>
      {cues.length > 1 && <div className="flex items-center gap-1">
        <button type="button" className="sb-square" aria-label={tr('Previous')} disabled={index === 0} onClick={() => setIndex(index - 1)}><ChevronLeft size={18}/></button>
        <button type="button" className="sb-square" aria-label={tr('Next')} disabled={index >= cues.length - 1} onClick={() => setIndex(index + 1)}><ChevronRight size={18}/></button>
      </div>}
    </div>
    <div className="sb-preview-help">
      <p><Check size={18}/>{tr('Original timing preserved')}</p>
      <p><FileText size={17}/>{tr('Output format: SRT')}</p>
    </div>
  </aside>
}
