'use client'

import Link from 'next/link'
import { useRef, useState, useEffect } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { useSite } from '@/i18n/client'
import { Poster } from './poster'

type Item = { imdbId: number; path: string; year: number; title: string; type: 'movie' | 'tv' }
export function TitleShelf({ items,newMovies=[] }: { items: Item[];newMovies?:Item[] }) {
  const { localPath, tr, uiLocale } = useSite()
  const [recent,setRecent]=useState(!!newMovies.length)
  const display=recent?newMovies:items
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState([true, false])
  useEffect(() => {
    const node = ref.current!
    node.scrollLeft=0
    const update = () => setEdges([Math.abs(node.scrollLeft) < 2, Math.abs(node.scrollLeft) + node.clientWidth >= node.scrollWidth - 2])
    update()
    const resize = new ResizeObserver(update)
    resize.observe(node)
    node.addEventListener('scroll', update)
    return () => { resize.disconnect(); node.removeEventListener('scroll', update) }
  }, [recent])
  const move = (sign: number) => {
    const node = ref.current!
    node.scrollBy({ left: sign * (uiLocale === 'ar' ? -1 : 1) * node.clientWidth * 0.94,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }
  return <section className="sb-shelf">
    <div className="sb-shelf-heading">
      <h2>{recent?tr('New releases'):tr('Popular subtitles')}</h2>
      {newMovies.length?<button type="button" className="ms-auto min-h-11 text-sm font-semibold underline underline-offset-4" onClick={()=>setRecent(v=>!v)}>{recent?tr('Popular subtitles'):tr('New releases')}</button>:
        <Link prefetch={false} href={localPath('/subtitles/popular')}>{tr('View all')} <ArrowRight size={16}/></Link>}
      <div className="sb-scroll">
        <button type="button" onClick={() => move(-1)} disabled={edges[0]} aria-label={tr('Previous')}><ChevronLeft size={18}/></button>
        <button type="button" onClick={() => move(1)} disabled={edges[1]} aria-label={tr('Next')}><ChevronRight size={18}/></button>
      </div>
    </div>
    {recent&&<p className="mb-3 text-sm text-muted-foreground">{tr('Check your language first. If subtitles are missing, choose a translation source or use your own video.')}</p>}
    <div className="sb-strip" ref={ref}>
      {display.map(item => <a key={item.path} href={localPath(item.path)}>
        <Poster imdbId={item.imdbId} title={item.title}/>
        <strong><bdi>{item.title}</bdi></strong>
        <small>{item.year} · {item.type === 'movie' ? tr('Movie') : tr('TV series')}</small>
      </a>)}
    </div>
    {!recent&&newMovies.length>0&&<Link prefetch={false} className="mt-2 inline-flex min-h-11 items-center gap-1 font-semibold" href={localPath('/subtitles/popular')}>{tr('View all')} <ArrowRight size={16}/></Link>}
  </section>
}
