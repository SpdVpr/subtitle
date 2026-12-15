'use client'

import Link from 'next/link'
import { useRef, useState, useEffect } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { useSite } from '@/i18n/client'
import { Poster } from './poster'

type Item = { imdbId: number; path: string; year: number; title: string; type: 'movie' | 'tv' }
export function TitleShelf({ items }: { items: Item[] }) {
  const { localPath, tr, uiLocale } = useSite()
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState([true, false])
  useEffect(() => {
    const node = ref.current!
    const update = () => setEdges([Math.abs(node.scrollLeft) < 2, Math.abs(node.scrollLeft) + node.clientWidth >= node.scrollWidth - 2])
    update()
    const resize = new ResizeObserver(update)
    resize.observe(node)
    node.addEventListener('scroll', update)
    return () => { resize.disconnect(); node.removeEventListener('scroll', update) }
  }, [])
  const move = (sign: number) => {
    const node = ref.current!
    node.scrollBy({ left: sign * (uiLocale === 'ar' ? -1 : 1) * node.clientWidth * 0.94,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }
  return <section className="sb-shelf">
    <div className="sb-shelf-heading">
      <h2>{tr('Popular subtitles')}</h2>
      <Link prefetch={false} href={localPath('/subtitles/popular')}>{tr('View all')} <ArrowRight size={16}/></Link>
      <div className="sb-scroll">
        <button type="button" onClick={() => move(-1)} disabled={edges[0]} aria-label={tr('Previous')}><ChevronLeft size={18}/></button>
        <button type="button" onClick={() => move(1)} disabled={edges[1]} aria-label={tr('Next')}><ChevronRight size={18}/></button>
      </div>
    </div>
    <div className="sb-strip" ref={ref}>
      {items.map(item => <Link key={item.path} href={localPath(item.path)} prefetch={false}>
        <Poster imdbId={item.imdbId} title={item.title}/>
        <strong><bdi>{item.title}</bdi></strong>
        <small>{item.year} · {item.type === 'movie' ? tr('Movie') : tr('TV series')}</small>
      </Link>)}
    </div>
  </section>
}
