'use client'
import { GenerationLink } from '@/components/generation/generation-link'

import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronDown, Film, Languages, Loader2, Search, Tv } from 'lucide-react'
import { useSite } from '@/i18n/client'
import { MobileLanguagePicker } from '@/components/translation/mobile-language-picker'
import { Poster } from '@/components/catalog/poster'
import { detectPreferredLanguage } from '@/lib/subtitle-catalog-languages'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'
import { track } from '@/lib/traffic/client'
import { recordSearch, searchStep } from '@/lib/traffic/finder-client'
import { analytics } from '@/lib/analytics'
import { rankAnime, type AnimeEntry } from '@/lib/jimaku'
import { AnimeFiles } from './anime-files'

// Editorial starting points. Availability is always checked on Jimaku when selected.
const picks = [
  { id: 729, imdb: 22248376, title: 'Frieren', ja: '葬送のフリーレン' },
  { id: 1073, imdb: 245429, title: 'Spirited Away', ja: '千と千尋の神隠し' },
  { id: 846, imdb: 9335498, title: 'Demon Slayer', ja: '鬼滅の刃' },
  { id: 1251, imdb: 13706018, title: 'Spy x Family', ja: 'スパイファミリー' },
  { id: 1435, imdb: 2560140, title: 'Attack on Titan', ja: '進撃の巨人' },
  { id: 712, imdb: 12343534, title: 'Jujutsu Kaisen', ja: '呪術廻戦' },
]

export function AnimeSubtitleSearch({ locale, visible: tabVisible,browse }: { locale: 'cs' | 'en'; visible: boolean; browse:(query:string,language:string)=>void }) {
  const { tr, uiLocale, localPath } = useSite()
  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState('en')
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [searchInfo,setSearchInfo] = useState<{title:string;finder?:string}>()
  const [results, setResults] = useState<AnimeEntry[]>([])
  const [expanded, setExpanded] = useState<number>()
  const [limit, setLimit] = useState(8)
  const [kind, setKind] = useState<'all' | 'movie' | 'series'>('all')
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLElement>(null)
  const active = useRef<AbortController | null>(null)
  const loading = state === 'loading'
  const wasVisible = useRef(false)
  const followup = useRef(false)
  useEffect(() => {
    if (tabVisible && !wasVisible.current) track('anime_open')
    wasVisible.current = tabVisible
  }, [tabVisible])

  useEffect(() => {
    const supported = new Set(SUPPORTED_LANGUAGES.map(item => item.code))
    supported.delete('ja')
    const requested = new URLSearchParams(location.search).get('targetLanguage')
    followup.current = new URLSearchParams(location.search).get('follow')==='more'
    if (requested && supported.has(requested)) { setLanguage(requested); return }
    let saved = ''
    try { saved = localStorage.getItem('subtitlebot.anime.language') || localStorage.getItem('subtitlebot.catalog.language') || '' } catch {}
    const local = uiLocale === 'pt-br' ? 'pt' : uiLocale
    setLanguage(supported.has(saved) ? saved : (local !== 'en' && supported.has(local) ? local :
      detectPreferredLanguage(navigator.languages || [navigator.language], supported) || 'en'))
    return () => active.current?.abort()
  }, [uiLocale])

  useEffect(() => {
    if (!tabVisible && active.current) {
      active.current.abort()
      setState(s => s === 'loading' ? 'idle' : s)
    }
  }, [tabVisible])

  function changeLanguage(value: string) {
    setLanguage(value)
    try { localStorage.setItem('subtitlebot.anime.language', value) } catch {}
  }

  async function search(term = query, pick?: number) {
    const title = term.trim()
    if (!title) { input.current?.focus(); return }
    input.current?.blur()
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    setQuery(title)
    setState('loading')
    setResults([])
    setKind('all')
    setExpanded(undefined)
    setLimit(8)
    try {
      const params = new URLSearchParams({ query: title, anime: 'true', limit: '50' })
      const response = await fetch('/api/jimaku/search?' + params, { signal: controller.signal })
      if (!response.ok) throw Error()
      const entries = rankAnime(await response.json(), title)
      if (controller.signal.aborted) return
      if (pick) entries.sort((a,b) => Number(b.id === pick) - Number(a.id === pick))
      setSearchInfo({title,finder:recordSearch({query:title,language:language || 'ja',origin:followup.current?'next_search':pick?'shelf':'typed',
        anime:true, medium:'anime',title:entries.length===1 ? entries[0].english_name || entries[0].name : undefined,
        displayed:entries.length,matched:entries.length})})
      followup.current=false
      setResults(entries)
      setExpanded(entries.length === 1 || pick === entries[0]?.id ? entries[0]?.id : undefined)
      setState('done')
      analytics.subtitleSearchCompleted('jimaku', 'ja', entries.length)
    } catch { if (!controller.signal.aborted) setState('error') }
    if (!controller.signal.aborted && (pick || matchMedia('(max-width: 700px)').matches)) {
      requestAnimationFrame(() => list.current?.scrollIntoView({block:'start'}))
    }
  }

  const movies = results.filter(item => item.flags.movie).length
  const visible = results.filter(item => kind === 'all' || item.flags.movie === (kind === 'movie'))
  const manual = new URLSearchParams({from:'anime-search', sourceLanguage:'ja', targetLanguage:language, manual:'1'})
  return <div className="sb-find-content">
    <form className="sb-search" onSubmit={event => { event.preventDefault(); void search() }}>
      <div className="sb-search-line">
        <label className="sb-query">
          <Search aria-hidden="true" size={22} />
          <input ref={input} type="search" enterKeyHint="search" aria-label={tr('Anime title...')} placeholder={tr('Anime title...')}
            required maxLength={160} value={query} disabled={loading} onChange={event => setQuery(event.target.value)} />
        </label>
        <div className="sb-chooser">
          <Languages size={19} aria-hidden="true"/>
          <MobileLanguagePicker label={tr('Target language')} locale={locale} value={language}
            onChange={changeLanguage} exclude="ja" disabled={loading}/>
        </div>
        <button className="sb-submit" type="submit" disabled={loading}>
          {loading ? <Loader2 className="animate-spin" size={18}/> : null}
          {loading ? tr('Searching...') : tr('Search')}<ArrowRight size={18}/>
        </button>
      </div>
      <a className="sb-manual-link" href={localPath('/translate?' + manual)}>{tr('Already have a subtitle file?')} <ArrowRight size={16}/></a>
    </form>
    {state !== 'idle' && <section ref={list} className="sb-anime-results" aria-busy={loading}>
      {loading ? <p role="status">{tr('Searching...')}</p> : state === 'error'
        ? <p role="alert">{tr('Search error')} · Jimaku <button className="underline" onClick={() => search()}>{tr('Try again')}</button></p>
        : results.length === 0 ? <div className="space-y-3">
          <p role="status">{tr('No subtitles found')}. {tr('Try the English, Japanese or romanized title.')}</p>
          {searchInfo && <button className="inline-flex min-h-11 items-center gap-2 rounded-xl border bg-card px-4 py-2 text-start font-semibold text-primary"
            onClick={()=>{searchStep(searchInfo.finder,'switch');browse(searchInfo.title,language || 'en')}}>
            <Film size={18}/>{tr('Search movies and TV series instead')}<ArrowRight size={17}/>
          </button>}
          <GenerationLink from="anime" target={language}/>
        </div>
        : <>
          <div className="sb-anime-head">
            <h2 className="sb-subhead" role="status">{tr('Results: %1', results.length)}</h2>
            {movies > 0 && movies < results.length && <div>
              {(['all','movie','series'] as const).map(key => <button key={key} type="button" aria-pressed={kind === key}
                onClick={() => {setKind(key);setLimit(8);setExpanded(undefined)}}>
                {key === 'all' ? tr('All') : key === 'movie' ? tr('Movie') + ' · ' + movies : tr('TV series') + ' · ' + (results.length - movies)}
              </button>)}
            </div>}
          </div>
          {visible.slice(0,limit).map(entry => {
            const open = expanded === entry.id
            const pick = picks.find(item => item.id === entry.id)
            const title = entry.english_name || entry.name
            const aliases = [...new Set([entry.name, entry.japanese_name])].filter(name => name && name !== title)
            return <article className="sb-anime-row" key={entry.id}>
              <h3>
                <button aria-expanded={open} onClick={() => setExpanded(open ? undefined : entry.id)}>
                  {pick ? <Poster imdbId={pick.imdb} title={title}/> :
                    <span className="sb-anime-format">{entry.flags.movie ? <Film size={23}/> : <Tv size={23}/>}</span>}
                  <span>
                    <small>{entry.flags.movie ? tr('Movie') : tr('TV series')}{entry.flags.unverified ? ' · ' + tr('Unverified') : ''}</small>
                    <strong><bdi>{title}</bdi></strong>
                    {aliases.length > 0 && <span dir="auto">{aliases.join(' · ')}</span>}
                  </span>
                  <span>{tr('Files')}<ChevronDown size={18}/></span>
                </button>
              </h3>
              {open && tabVisible && <AnimeFiles finder={searchInfo?.finder} entry={entry} language={language} setLanguage={changeLanguage}/>}
            </article>
          })}
          {visible.length > limit && <button className="sb-show-more" onClick={() => setLimit(n => n + 12)}>{tr('Show more')}</button>}
        </>}
    </section>}
    <section className="sb-shelf sb-anime-shelf">
      <div className="sb-shelf-heading"><h2>{tr('Explore anime')}</h2></div>
      <div className="sb-strip">
        {picks.map(pick => <button type="button" key={pick.id} onClick={() => search(pick.title, pick.id)} disabled={loading}>
          <Poster imdbId={pick.imdb} title={pick.title}/>
          <strong><bdi>{pick.title}</bdi></strong>
          <small lang="ja">{pick.ja}</small>
        </button>)}
      </div>
    </section>
  </div>
}
