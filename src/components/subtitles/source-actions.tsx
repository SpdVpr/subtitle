'use client'
import dynamic from 'next/dynamic'
import {useExternalCheck} from '@/components/feedback/external-check'
import {obsoleteImport, removedRelease, publicRelease} from '@/lib/subtitle-availability.mjs'
import { requestId } from '@/lib/recover-translation'
import { languageName } from '@/i18n/site'
import { targetVariantFor } from '@/lib/translation-variants'
import { useSite } from '@/i18n/client'

import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Languages, Loader2 } from 'lucide-react'
import { MobileLanguagePicker } from '@/components/translation/mobile-language-picker'
import { Button } from '@/components/ui/button'
import { storeDraft } from '@/lib/credit-purchase'
import { searchStep, forgetFinder } from '@/lib/traffic/finder-client'
import { analytics } from '@/lib/analytics'
import { anotherSource, resumeSource, sourcePage } from '@/lib/opensubtitles-source'
import { fromOpenSubtitlesLanguageCode } from '@/lib/subtitle-catalog-languages'
import { importClick, importHeaders, importLimit, importReset, resetLabel } from '@/lib/traffic/import-client'
import { track } from '@/lib/traffic/client'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'

const SavedFile = dynamic(()=>import('@/components/translation/file-upload').then(m=>m.FileUpload))

type Props = {
  attributes: {
    feature_details?: { feature_type?: string; parent_imdb_id?: number | string; feature_id?: number }
    language: string
    files?: Array<{ ticket?: string; file_id: number; file_name: string | null }>
    legacy_subtitle_id?:number|string
    download_url?: string | null
    url?: string | null
    slug?: string
  }
  title: string
  releases?: Parameters<typeof anotherSource>[1]
  locale: 'cs' | 'en'
  target?: string | null
  missing?: boolean
  finder?: string
  actionText?: string
  catalog?: { slug: string; type: 'movie' | 'tv' }
  compact?: boolean
}

export function SourceActions({ attributes, title, locale, target, missing, catalog, compact, finder, actionText, releases }: Props) {
  const { tr, localPath, uiLocale } = useSite()

  const cs = locale === 'cs'
  const external=useExternalCheck(releases ? () => anotherSource(attributes, releases) : undefined)
  const page = sourcePage(attributes)
  const release=publicRelease(page,attributes.legacy_subtitle_id)
  const files = (attributes.files || []).filter(file => !obsoleteImport(file.file_id) && (file.ticket || catalog))
  const [index, setIndex] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [blocked,setBlocked] = useState<{os?:string; reset?:number; limit?:ReturnType<typeof importLimit>}>()
  useEffect(()=>{
    const reset=blocked?.reset
    if (!reset) return
    const t=setTimeout(()=>setBlocked(prev=>prev?.reset===reset ? {...prev,reset:undefined} : prev),Math.max(1,reset-Date.now()))
    return ()=>clearTimeout(t)
  },[blocked?.reset])
  const [storageFailed,setStorageFailed] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const lang = fromOpenSubtitlesLanguageCode(attributes.language).code
  const source = SUPPORTED_LANGUAGES.some(l => l.code === lang) ? lang : 'auto'
  const to = SUPPORTED_LANGUAGES.find(l => l.code === target && l.code !== source)
  const preferDownload = !catalog && !missing && !to && !!page
  const from = catalog ? (compact ? 'subtitle-catalog-table' : 'subtitle-catalog') : missing ? 'subtitle-search-missing' : 'subtitle-search'
  const promptId = useRef<string | undefined>(undefined)
  const [picked, setPicked] = useState('')
  const params = new URLSearchParams({ from, sourceLanguage: source, title: title.slice(0, 120) })
  if (to || picked) params.set('targetLanguage', to?.code || picked)
  const href = (cs ? '/cs' : '') + '/translate?' + params

  async function openSaved(file:File) {
    const { SubtitleProcessor } = await import('@/lib/subtitle-processor')
    const content = await file.text()
    if (!SubtitleProcessor.parseSubtitleFile(content,file.name).length) return false
    const code = to?.code || picked
    const settings = new URLSearchParams(location.search)
    const continuing = code === settings.get('targetLanguage')
    try {
      const selection = requestId()
      storeDraft(sessionStorage,JSON.stringify({
        selection, name:file.name, type:file.type,content, manualOs:blocked?.os, finder,
        publicTitle:title.slice(0,120), sourceLanguage:source,targetLanguage:code,
        seriesId:attributes.feature_details?.parent_imdb_id, seriesEnabled:settings.get('seriesContext') !== 'off',
        movie:attributes.feature_details?.feature_type==='Movie'||catalog?.type==='movie',
        translationModel:continuing && settings.get('translationModel')==='premium'?'premium':'standard',
        targetVariant:continuing ? targetVariantFor(code,settings.get('targetVariant')):'',
      }))
      if (blocked?.os) track('os_manual_ready',{os:blocked.os,from,source,to:code})
      forgetFinder()
      const destination = new URLSearchParams(params)
      destination.set('selection',selection)
      window.location.assign(localPath('/translate?'+destination))
    } catch { setStorageFailed(true) }
    return true
  }

  async function prepare(code: string) {
    if (code === source || !SUPPORTED_LANGUAGES.some(l => l.code === code)) return
    const destination = new URLSearchParams(params)
    destination.set('targetLanguage', code)
    setPicked(code)
    const ticket = files[index]?.ticket
    if ((!ticket && !catalog) || !files[index] || active.current) return
    if (catalog) analytics.catalogTranslateClicked(catalog.slug, code, compact ? 'table' : 'offer')
    const controller = new AbortController()
    active.current = controller
    setLoading(true)
    setError('')
    setBlocked(undefined)
    setStorageFailed(false)
    const os = promptId.current || importClick()
    promptId.current = undefined
    const props = { from, source, to: code, os, part: 1, release:release||undefined }
    let limit: ReturnType<typeof importLimit>
    track('source_import', { ...props, status: 'start' })
    let reason = 'unavailable'
    try {
      const sourceFileId = files[index].file_id
      reason = 'storage'
      const draft = resumeSource(sessionStorage.getItem('subtitlebot_pending_translation'), sourceFileId)
      let data = draft
      if (!data) {
        reason = 'unavailable'
        const response = await fetch('/api/opensubtitles/import', {
          method: 'POST', headers: { 'Content-Type': 'application/json', ...importHeaders(os) },
          body: JSON.stringify(catalog ? { catalog, fileId: sourceFileId } : { ticket }), signal: controller.signal,
        })
        if (!response.ok) {
          limit = importLimit(response)
          if (limit) setBlocked({os,limit,reset:importReset(response)})
          reason = response.status === 429 ? 'quota' : response.status===410 ? 'removed' : response.status===406 ? 'refused' : 'unavailable'
          throw new Error(reason)
        }
        data = await response.json()
      }
      if (!data) throw new Error('Empty file')
      const { name, content } = data
      if (controller.signal.aborted) return
      reason = 'storage'
      const selection = requestId()
      const options = new URLSearchParams(location.search)
      const continuing = code === options.get('targetLanguage') && options.has('translationModel')
      storeDraft(sessionStorage, JSON.stringify({
        seriesId: attributes.feature_details?.parent_imdb_id, seriesEnabled: options.get('seriesContext') !== 'off',
        selection, os, finder, name, content, movie: attributes.feature_details?.feature_type === 'Movie' || catalog?.type === 'movie', publicTitle: title.slice(0, 120), sourceFileId, importedAt: Date.now(), type: 'application/x-subrip',
        translationModel: continuing && options.get('translationModel') === 'premium' ? 'premium' : 'standard',
        targetVariant: continuing ? targetVariantFor(code, options.get('targetVariant')) : '',
        sourceLanguage: source, targetLanguage: code,
      }))
      if (finder) searchStep(finder,'imported',title)
      else forgetFinder()
      track(draft ? 'import_reused' : 'import_ready', props)
      destination.set('selection', selection)
      window.location.assign(localPath('/translate?' + destination))
    } catch {
      if (controller.signal.aborted) return
      track(limit || reason === 'quota' ? 'import_quota' : 'import_failed', { ...props, status: reason, limit })
      setError(reason)
      active.current = null
      setLoading(false)
    }
  }

  if(removedRelease(attributes))return null
  const translate = <Button type="button" variant={preferDownload ? 'outline' : 'default'}
    className="h-auto min-h-11 whitespace-normal" disabled={loading} onClick={to ? () => void prepare(to.code) : undefined}>
    {loading ? <Loader2 className="me-2 h-4 w-4 animate-spin"/> : <Languages className="me-2 h-4 w-4"/>}
    {loading ? tr('Loading subtitles…') : to ? actionText || tr('Translate') + ' · ' + languageName(to.code, uiLocale, to.name)
      : (cs ? 'Přeložit pomocí AI' : tr('Translate with AI'))}
  </Button>

  const download = error==='removed'? null : page ? (
    <Button asChild variant={preferDownload ? 'default' : 'outline'} className="h-auto min-h-11 whitespace-normal">
      <a href={page} data-release={release} rel="noopener noreferrer" target="_blank" onClick={() => {
          external.open(page,attributes.language,catalog?'catalog':missing?'offer':'results',release)
          if (blocked?.os) track('os_manual_open',{os:blocked.os,from,source,to:to?.code||picked})
          searchStep(finder,'external',title)
          if (catalog) analytics.catalogSourceOpened(catalog.slug, source)
          else analytics.subtitleSourceOpened('opensubtitles')
        }}>
        <ExternalLink className="me-2 h-4 w-4" />{tr('Open on OpenSubtitles')}
      </a>
    </Button>
  ) : files.length > 0 && !error ? (
    <p className="text-xs text-muted-foreground">{tr('External download unavailable')}</p>
  ) : null

  return (
    <div className={compact ? 'sb-source sb-compact' : 'sb-source'}>
      {files.length > 1 && (
        <select className="w-full rounded-md border bg-background p-2 text-sm" disabled={loading}
          aria-label={cs ? 'Část titulků' : tr("Subtitle file")} value={index}
          onChange={event => { setIndex(Number(event.target.value)); setError(''); setPicked(''); setBlocked(undefined); setStorageFailed(false) }}>
          {files.map((file, i) => <option key={file.file_id} value={i}>{file.file_name || (tr("CD") + ' ') + (i + 1)}</option>)}
        </select>
      )}
      {preferDownload && !blocked && download}
      {files.length > 0 && !error && (to ? translate :
        <MobileLanguagePicker trigger={translate} label={tr('Choose a target language')} locale={locale}
          value="" exclude={source} onChange={code => void prepare(code)}
          onInteraction={(action, code, _, empty) => {
            if (action === 'open') promptId.current = importClick()
            track(action === 'open' ? 'os_target_open' : action === 'pick' ? 'os_target_pick' : 'os_target_dismiss',
              { os: promptId.current, from, source, to: code, empty })
            if (action === 'dismiss') promptId.current = undefined
          }} />)}
      {blocked && <section className="w-full min-w-0 space-y-3 rounded-xl border bg-muted/40 p-3 text-start">
        <p role="status" className="text-sm font-semibold">
          {blocked.reset ? tr('Direct import is paused until around %1.',resetLabel(blocked.reset,uiLocale))
            : blocked.limit==='rate'||blocked.limit==='local' ? tr('Too many requests. Try again shortly.') : tr('Direct import limit reached.')}
        </p>
        <p className="text-sm text-muted-foreground">{page
          ? tr('Download the subtitles from OpenSubtitles, then choose the file here. Your languages are saved.')
          : tr('Choose another release or use your own file.')}</p>
        {download}
        {!storageFailed && <SavedFile key={index} mediaTarget={to?.code || picked} locale={locale} compactLabel={tr('Choose the downloaded file')} onFileSelect={openSaved}
          selectedFile={null} onFileRemove={()=>{}} count={null}/>}
        {storageFailed && <a className="block text-primary underline" href={localPath(href+'&manual=1')}>{tr('Choose my file')}</a>}
        {!blocked.reset && <button type="button" className="text-sm font-medium underline"
          onClick={()=>void prepare(to?.code || picked)}>{tr('Try again')}</button>}
      </section>}
      {!blocked && (error || !files.length) && (
        <p role="status" className="text-sm text-muted-foreground">
          {error==='removed'||error==='refused' ? tr('This release is unavailable. Try another version or choose your own subtitle file.') : error === 'quota'
            ? (cs ? 'Limit přímého načítání byl vyčerpán. ' : (tr("Direct import limit reached.") + ' '))
            : (cs ? 'Přímé načtení není dostupné. ' : (tr("Direct import is unavailable.") + ' '))}
          {error==='removed'||error==='refused' ? null : page ? (cs ? 'Stáhněte soubor na OpenSubtitles a vyberte jej v překladači.' : tr("Download the file on OpenSubtitles, then select it in the translator."))
            : (cs ? 'Zkuste jinou verzi nebo vlastní soubor.' : tr("Choose another release or use your own file."))}
        </p>
      )}
      {!preferDownload && !blocked && download}
      {external.widget}
      {!blocked && (error || !files.length) && <Button asChild variant="secondary">
        <a href={localPath(href + '&manual=1')}>{cs ? 'Vybrat vlastní soubor' : tr("Choose my file")}</a>
      </Button>}
    </div>
  )
}

export function CatalogImport({ item, media, locale, target, compact }: {
  item: { language: string; publicId?:string; sourceUrl: string; fileIds: number[]; season?: number; episode?: number }
  media: { slug: string; type: 'movie' | 'tv'; title: string; year: number; imdbId?: number }
  locale: 'cs' | 'en'
  target?: string
  compact?: boolean
}) {
  const part = media.type === 'tv' && item.season != null && item.episode != null
    ? ' S' + String(item.season).padStart(2, '0') + 'E' + String(item.episode).padStart(2, '0') : ''
  return <SourceActions locale={locale} catalog={{ slug: media.slug, type: media.type }}
    compact={compact} title={media.title + ' (' + media.year + ')' + part} target={target}
    attributes={{
      feature_details: part ? { parent_imdb_id: media.imdbId } : undefined,
      language: item.language, url: item.sourceUrl,legacy_subtitle_id:item.publicId,
      files: item.fileIds.map(file_id => ({ file_id, file_name: null })),
    }} />
}
