'use client'

import { useRef } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { useSite } from '@/i18n/client'
import { Poster } from '@/components/catalog/poster'
import type { SearchChoice } from '@/lib/opensubtitles-title-search'

export function TitleChoices({ choices, pick, suggestion, correct, selected }: {
  choices: SearchChoice[]; pick: (item: SearchChoice) => void; suggestion?: string
  correct: (word: string) => void; selected?: string
}) {
  const { tr, uiLocale } = useSite()
  const track = useRef<HTMLDivElement>(null)
  if (suggestion) return <div className="flex flex-wrap items-center gap-x-3 rounded-xl border bg-card px-4 py-2">
    <span>{tr('Did you mean')}</span>
    <button className="inline-flex min-h-11 items-center gap-2 text-start font-semibold text-primary underline underline-offset-4 [overflow-wrap:anywhere]"
      onClick={()=>correct(suggestion)}><bdi>{suggestion}</bdi><ArrowRight size={17} className="shrink-0"/></button>
  </div>
  if (choices.length < 2) return null
  return <section className="mt-5 min-w-0">
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">{tr('Choose a film or series')}</h2>
      <div className="flex">
        {[-1,1].map(n=><button type="button" key={n} className="grid h-11 w-11 place-items-center rounded-lg hover:bg-muted rtl:rotate-180"
          aria-label={n===1?tr('Next'):tr('Previous')} onClick={()=>{
            const rail = track.current
            if (rail) rail.scrollBy({left: n * (uiLocale === 'ar' ? -1 : 1) * rail.clientWidth * .85})
          }}>{n === 1 ? <ChevronRight size={18} style={{transform:"none"}}/> : <ChevronLeft size={18}/>}</button>)}
      </div>
    </div>
    <div ref={track} className="flex snap-x gap-3 overflow-x-auto pb-2">
      {choices.map(c=><button type="button" key={c.type+c.imdbId} onClick={()=>pick(c)}
        aria-pressed={selected === c.imdbId}
        className="flex w-[min(74%,260px)] shrink-0 snap-start items-center gap-3 rounded-xl border bg-card p-2 text-start hover:border-primary focus-visible:outline-offset-[-3px] aria-pressed:border-primary">
        <span className="w-14 shrink-0 text-[9px]"><Poster title={c.title} imdbId={Number(c.imdbId)}/></span>
        <span className="min-w-0">
          <small className="text-muted-foreground">{c.year} · {c.type==='movie'?tr('Movie'):tr('TV series')}</small>
          <bdi className="mt-0.5 line-clamp-3 text-sm font-semibold leading-snug [overflow-wrap:anywhere]">{c.title}</bdi>
          {c.original && <bdi className="mt-1 block truncate text-xs text-muted-foreground">{c.original}</bdi>}
        </span>
      </button>)}
    </div>
  </section>
}
