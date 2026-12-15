'use client'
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
import { resumeSource, sourcePage } from '@/lib/opensubtitles-source'
import { fromOpenSubtitlesLanguageCode } from '@/lib/subtitle-catalog-languages'
import { importClick, importHeaders, importLimit } from '@/lib/traffic/import-client'
import { track } from '@/lib/traffic/client'
import { SUPPORTED_LANGUAGES } from '@/types/subtitle'

type Props = {
  attributes: {
    feature_details?: { feature_type?: string; parent_imdb_id?: number | string }
    language: string
    files?: Array<{ ticket?: string; file_id: number; file_name: string | null }>
    download_url?: string | null
    url?: string | null
    slug?: string
  }
  title: string
  locale: 'cs' | 'en'
  target?: string | null
  missing?: boolean
  finder?: string
  actionText?: string
  catalog?: { slug: string; type: 'movie' | 'tv' }
  compact?: boolean
}

export function SourceActions({ attributes, title, locale, target, missing, catalog, compact, finder, actionText }: Props) {
  const { tr, localPath, uiLocale } = useSite()

  const cs = locale === 'cs'
  const page = sourcePage(attributes)
  const files = (attributes.files || []).filter(file => file.ticket || catalog)
  const [index, setIndex] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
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
    const os = promptId.current || importClick()
    promptId.current = undefined
    const props = { from, source, to: code, os, part: 1 }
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
          reason = response.status === 429 ? 'quota' : 'unavailable'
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

  const translate = <Button type="button" variant={preferDownload ? 'outline' : 'default'}
    className="h-auto min-h-11 whitespace-normal" disabled={loading} onClick={to ? () => void prepare(to.code) : undefined}>
    {loading ? <Loader2 className="me-2 h-4 w-4 animate-spin"/> : <Languages className="me-2 h-4 w-4"/>}
    {loading ? tr('Loading subtitles…') : to ? actionText || tr('Translate') + ' · ' + languageName(to.code, uiLocale, to.name)
      : (cs ? 'Přeložit pomocí AI' : tr('Translate with AI'))}
  </Button>

  const download = page ? (
    <Button asChild variant={preferDownload ? 'default' : 'outline'} className="h-auto min-h-11 whitespace-normal">
      <a href={page} rel="noopener noreferrer" target="_blank" onClick={() => {
          searchStep(finder,'external',title)
          if (catalog) analytics.catalogSourceOpened(catalog.slug, source)
          else analytics.subtitleSourceOpened('opensubtitles')
        }}>
        <ExternalLink className="me-2 h-4 w-4" />{catalog ? 'OpenSubtitles' : (cs ? 'Stáhnout' : tr("Download")) + ' · OpenSubtitles'}
      </a>
    </Button>
  ) : files.length > 0 && !error ? (
    <p className="text-xs text-muted-foreground">{cs ? 'Odkaz ke stažení chybí.' : tr("No external download link.")}</p>
  ) : null

  return (
    <div className={compact ? 'sb-source sb-compact' : 'sb-source'}>
      {files.length > 1 && (
        <select className="w-full rounded-md border bg-background p-2 text-sm" disabled={loading}
          aria-label={cs ? 'Část titulků' : tr("Subtitle file")} value={index}
          onChange={event => { setIndex(Number(event.target.value)); setError(''); setPicked('') }}>
          {files.map((file, i) => <option key={file.file_id} value={i}>{file.file_name || (tr("CD") + ' ') + (i + 1)}</option>)}
        </select>
      )}
      {preferDownload && download}
      {files.length > 0 && !error && (to ? translate :
        <MobileLanguagePicker trigger={translate} label={tr('Choose a target language')} locale={locale}
          value="" exclude={source} onChange={code => void prepare(code)}
          onInteraction={(action, code, _, empty) => {
            if (action === 'open') promptId.current = importClick()
            track(action === 'open' ? 'os_target_open' : action === 'pick' ? 'os_target_pick' : 'os_target_dismiss',
              { os: promptId.current, from, source, to: code, empty })
            if (action === 'dismiss') promptId.current = undefined
          }} />)}
      {(error || !files.length) && (
        <p role="status" className="text-sm text-muted-foreground">
          {error === 'quota'
            ? (cs ? 'Limit přímého načítání byl vyčerpán. ' : (tr("Direct import limit reached.") + ' '))
            : (cs ? 'Přímé načtení není dostupné. ' : (tr("Direct import is unavailable.") + ' '))}
          {page ? (cs ? 'Stáhněte soubor na OpenSubtitles a vyberte jej v překladači.' : tr("Download the file on OpenSubtitles, then select it in the translator."))
            : (cs ? 'Zkuste jinou verzi nebo vlastní soubor.' : tr("Choose another release or use your own file."))}
        </p>
      )}
      {!preferDownload && download}
      {(error || !files.length) && <Button asChild variant="secondary">
        <a href={localPath(href + '&manual=1')}>{cs ? 'Vybrat vlastní soubor' : tr("Choose my file")}</a>
      </Button>}
    </div>
  )
}

export function CatalogImport({ item, media, locale, target, compact }: {
  item: { language: string; sourceUrl: string; fileIds: number[]; season?: number; episode?: number }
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
      language: item.language, url: item.sourceUrl,
      files: item.fileIds.map(file_id => ({ file_id, file_name: null })),
    }} />
}
