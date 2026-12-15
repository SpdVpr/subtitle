'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Cat, Clapperboard } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useSite } from '@/i18n/client'
import { HierarchicalSubtitleSearch } from './hierarchical-subtitle-search'

const Quiz = dynamic(() => import('@/components/promo/ultiquiz-teaser').then(m => m.UltiQuizTeaser))
const Anime = dynamic(() => import('./anime-subtitle-search').then(m => m.AnimeSubtitleSearch))

// Keep the film finder server-rendered even when a shared URL opens the Anime tab.
function TabFromUrl({ select }: { select: (anime: boolean) => void }) {
  const params = useSearchParams()
  useEffect(() => { select(params.get('tab') === 'anime') }, [params, select])
  return null
}

export function FinderWorkspace({ locale, children, guide }: { locale: 'cs' | 'en'; children: React.ReactNode; guide: React.ReactNode }) {
  const { tr } = useSite()
  const [anime, setAnime] = useState(false)
  const [transfer,setTransfer] = useState<{query:string;language:string}>()
  const [visited, setVisited] = useState(false)
  useEffect(() => { if (anime) setVisited(true) }, [anime])

  function changeTab(next: boolean) {
    if (anime === next) return
    const url = new URL(location.href)
    url.hash = ''
    if (next) url.searchParams.set('tab', 'anime')
    else url.searchParams.delete('tab')
    window.history.pushState(null, '', url.pathname + url.search)
    setAnime(next)
  }

  return <>
    <Suspense fallback={null}><TabFromUrl select={setAnime}/></Suspense>
    <div className={'sb-finder' + (anime ? ' sb-anime' : '')}>
      <div className="sb-cover" aria-hidden="true"/>
      <div className="sb-finder-heading">
        <h1>{anime ? tr('Anime subtitles') : tr('Find subtitles')}</h1>
        <p>{anime ? tr('Find Japanese subtitles on Jimaku. Pick an episode, then translate it into your language.') : tr('Search by title, then download or translate your subtitles.')}</p>
      </div>
      <div className="sb-switches" role="group" aria-label={tr('Subtitle source')}>
        <button type="button" aria-pressed={!anime} onClick={() => changeTab(false)}>
          <Clapperboard size={19}/>{tr('Movies & TV series')}
        </button>
        <button type="button" aria-pressed={anime} onClick={() => changeTab(true)}>
          <Cat size={20}/>{tr('Anime')}
        </button>
      </div>
      <div hidden={anime}><HierarchicalSubtitleSearch locale={locale} transfer={transfer}>{children}</HierarchicalSubtitleSearch></div>
      {(anime || visited) && <div hidden={!anime}><Anime locale={locale} visible={anime} browse={(query,language)=>{ setTransfer({query,language}); changeTab(false) }} /></div>}
    </div>
    {!anime && <>
      {guide}
      <Quiz />
    </>}
  </>
}
