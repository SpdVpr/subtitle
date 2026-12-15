'use client'
import { GenerationLink } from '@/components/generation/generation-link'
import { requestId } from '@/lib/recover-translation'

import { useEffect, useRef, useState } from 'react'
import { Download, ExternalLink, Languages, Loader2, Search } from 'lucide-react'
import { useSite } from '@/i18n/client'
import { languageName } from '@/i18n/site'
import { track } from '@/lib/traffic/client'
import { searchStep } from '@/lib/traffic/finder-client'
import { analytics } from '@/lib/analytics'
import { canImportAnime, readAnimeFile, type AnimeFile, type AnimeEntry } from '@/lib/jimaku'
import { storeDraft } from '@/lib/credit-purchase'
import { MobileLanguagePicker } from '@/components/translation/mobile-language-picker'

type Props = {
  finder?: string
  entry: AnimeEntry
  language: string
  setLanguage: (language: string) => void
}

export function AnimeFiles({ entry, language, setLanguage, finder }: Props) {
  const { tr, uiLocale, localPath } = useSite()
  const [number, setNumber] = useState('')
  const [episode, setEpisode] = useState('')
  const [files, setFiles] = useState<AnimeFile[]>([])
  const [format, setFormat] = useState('')
  const [limit, setLimit] = useState(6)
  const [state, setState] = useState<'loading' | 'done' | 'error'>('loading')
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState('')
  const [failed, setFailed] = useState('')
  const active = useRef<AbortController | null>(null)
  const title = entry.english_name || entry.name
  const to = languageName(language, uiLocale)
  const filtered = format ? files.filter(file => file.name.toLowerCase().endsWith('.' + format)) : files
  const waiting = number !== episode
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setEpisode(number), 500)
    return () => clearTimeout(timer)
  }, [number, waiting])
  const manual = new URLSearchParams({ from: 'anime-search', sourceLanguage: 'ja', targetLanguage: language, title, manual: '1' })

  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    setLimit(6)
    setFailed('')
    const query = new URLSearchParams({ id: String(entry.id) })
    if (episode) query.set('episode', episode)
    fetch('/api/jimaku/files?' + query, { signal: controller.signal }).then(async r => {
      if (!r.ok) throw Error('Files unavailable')
      const data: AnimeFile[] = await r.json()
      if (controller.signal.aborted) return
      track('anime_files', { filtered: !!episode, count: data.length, available: data.filter(canImportAnime).length })
      setFiles(data.sort((a, b) => Number(canImportAnime(b)) - Number(canImportAnime(a))))
      setState('done')
    }).catch(() => { if (!controller.signal.aborted) setState('error') })
    return () => { controller.abort(); active.current?.abort() }
  }, [entry.id, episode, retry])

  async function prepare(file: AnimeFile) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    const info = { from: 'anime-search', source: 'ja', to: language }
    track('source_import', { ...info, status: 'start' })
    setBusy(file.url)
    setFailed('')
    try {
      const content = await readAnimeFile(file, entry.id, AbortSignal.any([controller.signal, AbortSignal.timeout(16000)]))
      const { SubtitleProcessor } = await import('@/lib/subtitle-processor')
      if (controller.signal.aborted) return
      if (!SubtitleProcessor.parseSubtitleFile(content, file.name).length) throw Error('Unreadable')
      const selection = requestId()
      const episodeTag = entry.flags.movie ? '' : file.name.match(/\bS\d{1,2}E\d{1,3}\b/i)?.[0]
      const publicTitle = title.slice(0, 105) + (episodeTag ? ' ' + episodeTag : episode ? ' · #' + episode : '')
      const options = new URLSearchParams(location.search)
      const continuing = options.get('targetLanguage') === language
      const draft = { selection, finder, anime: true, name: file.name, publicTitle, movie: entry.flags.movie, content,
        type: 'text/plain', sourceLanguage: 'ja', targetLanguage: language,
        seriesEnabled: options.get('seriesContext') !== 'off',
        targetVariant: continuing ? options.get('targetVariant') || '' : '',
        translationModel: continuing && options.get('translationModel') === 'premium' ? 'premium' : 'standard' }
      storeDraft(sessionStorage, JSON.stringify(draft))
      const params = new URLSearchParams({ from: 'anime-search', sourceLanguage: 'ja', targetLanguage: language, title: publicTitle, selection })
      searchStep(finder,'imported',title)
      track('import_ready', info)
      window.location.assign(localPath('/translate?' + params))
    } catch {
      if (!controller.signal.aborted) {
        track('import_failed', { ...info, status: 'unavailable' })
        setFailed(file.url)
        setBusy('')
        active.current = null
      }
    }
  }

  return <div className="sb-anime-files">
    <div className="sb-episode-controls">
      {!entry.flags.movie && <form onSubmit={event => {
        event.preventDefault()
        setEpisode(number)
        if (episode === number) setRetry(n => n + 1)
      }}>
        <label htmlFor={'ep-' + entry.id}>{tr('Episode number')}</label>
        <div>
          <input id={'ep-' + entry.id} type="text" inputMode="numeric" placeholder={tr('All')} maxLength={5}
            disabled={!!busy} value={number} onChange={event => setNumber(event.target.value.replace(/\D/g,''))}/>
          <button type="submit" disabled={!!busy} aria-label={tr('Search') + ' · ' + tr('Episode number')}><Search size={18}/></button>
        </div>
      </form>}
      <label className="sb-format-picker">{tr('Format')}
        <select value={format} disabled={!!busy} onChange={event => { setFormat(event.target.value); setLimit(6) }}>
          <option value="">{tr('All')}</option>
          {['srt','ass','ssa','vtt'].map(ext => <option key={ext} value={ext}>{ext.toUpperCase()}</option>)}
        </select>
      </label>
      <div>
        <span>{tr('Translate to')}</span>
        <MobileLanguagePicker locale={uiLocale === 'cs' ? 'cs' : 'en'} label={tr('Target language')} value={language}
          onChange={setLanguage} exclude="ja" disabled={!!busy} />
      </div>
      <a href={'https://jimaku.cc/entry/' + entry.id} onClick={() => {searchStep(finder,'external',title); analytics.subtitleSourceOpened('jimaku')}} target="_blank" rel="noopener noreferrer">
        {tr('View on Jimaku')} <ExternalLink size={15}/>
      </a>
    </div>
    {entry.notes && <details><summary>{tr('Notes')}</summary><p dir="auto">{entry.notes}</p></details>}
    {waiting || state === 'loading' ? <p role="status">{tr('Loading subtitles…')}</p> : state === 'error'
      ? <p role="alert">{tr('Could not load files.')} <button className="underline" onClick={() => setRetry(n => n + 1)}>{tr('Try again')}</button></p>
      : <>
        <div className="sb-file-count" role="status">
          <strong>{episode && tr('Episode %1', episode) + ' · '}{tr('Files')} ({filtered.length})</strong>
          {episode && <button type="button" className="underline" disabled={!!busy} onClick={() => { setNumber(''); setEpisode('') }}>{tr('All episodes')}</button>}
        </div>
        {filtered.length ? <ul>
          {filtered.slice(0,limit).map(file => {
            const ext = file.name.split('.').pop()?.toUpperCase().slice(0,6)
            return <li key={file.url}>
              <div>
                <span className="sb-format">{ext}</span>
                <bdi>{file.name}</bdi>
              </div>
              <div className="sb-anime-actions">
                <a href={file.url} target="_blank" rel="noreferrer" onClick={() => { searchStep(finder,'external',title); track('anime_download'); analytics.subtitleSourceOpened('jimaku') }}>
                  <Download size={16}/> {tr('Download')}
                </a>
                {canImportAnime(file) && failed !== file.url && <button type="button" disabled={!!busy} onClick={() => prepare(file)}>
                  {busy === file.url ? <Loader2 className="animate-spin" size={16}/> : <Languages size={17}/>}
                  {tr('Translate')} · {to}
                </button>}
              </div>
              {failed === file.url && <p role="alert">{tr('Direct import is unavailable.')} <a className="underline" href={localPath('/translate?' + manual)}>{tr('Choose my file')}</a></p>}
            </li>
          })}
        </ul> : <><p>{tr('No subtitles found')}</p><GenerationLink from="anime" target={language}/></>}
        {filtered.length>0 && <GenerationLink from="anime-results" target={language} series={!entry.flags.movie}/>}
        {limit < filtered.length && <button className="sb-show-more" onClick={() => setLimit(n => n + 12)}>{tr('Show more')}</button>}
        {filtered.some(file => !canImportAnime(file)) && <p>{tr('Direct translation supports SRT, VTT, ASS and SSA up to 2 MB. Other formats are download only.')}</p>}
      </>}
  </div>
}
