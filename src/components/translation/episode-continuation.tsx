'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { useSite } from '@/i18n/client'
import { Button } from '@/components/ui/button'
import { episodeChoices, episodeCode, type EpisodeChoice, type EpisodeInfo } from '@/lib/episode-continuation'
import { matchingSources, type SourceResult } from '@/lib/opensubtitles-source'
import { toOpenSubtitlesLanguageCodes } from '@/lib/subtitle-catalog-languages'
import { SubtitleProcessor } from '@/lib/subtitle-processor'
import { importClick, importHeaders, importLimit, importReset, resetLabel } from '@/lib/traffic/import-client'
import { track } from '@/lib/traffic/client'
import type { TranslationModel } from '@/lib/credit-policy'
import type { BatchFile } from '@/components/batch/batch-translation-interface'

const Batch = dynamic(() => import('@/components/batch/batch-translation-interface').then(m => m.BatchTranslationInterface))

type Props = {
  seriesEnabled: boolean; seriesId?: string | number
  onSelection: (active: boolean) => void
  current: EpisodeInfo; source: string; target: string; variant: string; model: TranslationModel
}
export function EpisodeContinuation({ seriesEnabled, seriesId, onSelection, current, source, target, variant, model }: Props) {
  const { localPath, tr, uiLocale } = useSite()
  const [title, setTitle] = useState(current.series)
  const [series, setSeries] = useState(current.local ? '' : current.series)
  const [rows, setRows] = useState<EpisodeChoice[]>([])
  const [loading, setLoading] = useState(false)
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  const [selected, setSelected] = useState<number[]>([])
  const [staged, setStaged] = useState<BatchFile[]>([])
  const [files, setFiles] = useState<BatchFile[]>([])
  const [busy, setBusy] = useState(false)
  const [limitReset,setLimitReset] = useState<number>()
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => onSelection(!!(selected.length || files.length || staged.length)), [selected.length, files.length, staged.length, onSelection])
  const from = source !== 'auto' && source !== target ? source : target === 'en' ? '' : 'en'
  const codes = toOpenSubtitlesLanguageCodes(from).join(',')
  const { season, episode, year } = current
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    if (!series || !codes) return
    const controller = new AbortController()
    const { signal } = controller
    const params = new URLSearchParams({ query: series, season_number: String(season), type: 'episode',
      per_page: '100', languages: codes, page: String(page), ai_translated: 'exclude', machine_translated: 'exclude' })
    if (year) params.set('year', year)
    if (seriesId) params.set('parent_imdb_id', String(seriesId))
    setLoading(true)
    setFailed(false)
    fetch('/api/opensubtitles/search?' + params, { signal }).then(async response => {
      if (!response.ok) throw new Error()
      const data = await response.json()
      if (signal.aborted) return
      const matches = matchingSources((data.data || []) as SourceResult[], params, [])
      const found = episodeChoices(matches, { series, episode, season, year, local: false }, codes.split(','))
      setRows(old => [...old, ...found.filter(r => !old.some(v => v.number === r.number))].sort((a, b) => a.number - b.number))
      setMore(Number(data.total_pages) > page)
    }).catch(() => { if (!signal.aborted) setFailed(true) })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [series, season, episode, codes, year, page, retry, seriesId])

  async function prepare() {
    if (pending.current || !selected.length) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setLimitReset(undefined)
    setFailed(false)
    const os = importClick()
    const source = { os, from: 'episode', source: from, to: target }
    track('source_import', { ...source, status: 'start' })
    let part = 0
    const ready: BatchFile[] = [...staged]
    const missed: number[] = []
    for (const row of rows.filter(r => selected.includes(r.number))) {
      if (controller.signal.aborted) return
      if (ready.some(f => f.file.name.startsWith(row.code + ' - '))) continue
      const sample = { ...source, part: ++part }
      try {
        const response = await fetch('/api/opensubtitles/import', {
          method: 'POST', headers: { 'Content-Type': 'application/json', ...importHeaders(os, part) },
          body: JSON.stringify({ ticket: row.ticket }), signal: controller.signal,
        })
        const limit = importLimit(response)
        if (limit) {
          setLimitReset(importReset(response))
          track('import_quota', { ...sample, limit })
          missed.push(row.number)
          if (response.status === 429) break
          continue
        }
        if (!response.ok) throw new Error()
        const { content, name } = await response.json()
        const count = SubtitleProcessor.parseSubtitleFile(content, name).length
        if (!count) throw new Error()
        const file = new File([content], row.code + ' - ' + name, { type: 'application/x-subrip' })
        ready.push({ id: crypto.randomUUID(), os, part, seriesId, publicTitle: series + (year ? ' (' + year + ')' : '') + ' ' + row.code, file, status: 'pending', progress: 0, subtitleCount: count })
        track('import_ready', sample)
      } catch {
        if (!controller.signal.aborted) track('import_failed', { ...sample, status: 'unavailable' })
        missed.push(row.number)
      }
    }
    if (controller.signal.aborted) return
    pending.current = null
    setFailed(missed.length > 0)
    setBusy(false)
    if (missed.length) {
      setStaged(ready)
      setSelected(selected.filter(n => !ready.some(f => f.file.name.startsWith(episodeCode(season, n) + ' - '))))
    } else accept(ready)
  }

  function accept(ready: BatchFile[]) {
    setFailed(false)
    setStaged([])
    setFiles(ready)
    track('season_offer', { files: ready.length })
  }

  const remaining = rows.filter(row => !staged.some(f => f.file.name.startsWith(row.code + ' - ')))
  const next = new URLSearchParams({ q: series + ' ' + episodeCode(season, episode + 1), type: 'episode',
    targetLanguage: target, targetVariant: variant, translationModel: model, searchLanguage: from || 'en' })
  if (year) next.set('year', year)
  if (!seriesEnabled) next.set('seriesContext', 'off')
  const settings = new URLSearchParams({ seriesContext: seriesEnabled ? 'on' : 'off', targetLanguage: target, targetVariant: variant, translationModel: model })
  return <section className="space-y-3 rounded-xl border p-3 sm:p-4">
    <h3 className="font-semibold">{tr('Continue this series')}</h3>
    {!series ? <div className="flex flex-wrap gap-2">
      <input value={title} aria-label={tr('Series title')} placeholder={tr('Series title')} maxLength={120}
        onChange={event => setTitle(event.target.value)} className="min-h-11 w-40 flex-1 rounded-lg border bg-background px-3" />
      <Button className="min-h-11" variant="outline" onClick={() => setSeries(title.trim())} disabled={!title.trim()}>{tr('Find episodes')}</Button>
    </div> : <>
      <p className="text-sm"><bdi>{series}</bdi> · {episodeCode(season, episode)} ✓</p>
      {!files.length && rows.length > 0 && <fieldset disabled={busy} className="space-y-2">
        <legend className="text-sm text-muted-foreground">{tr('Select episodes to check the total before translating.')}</legend>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="h-5 w-5" checked={selected.length === remaining.length}
            onChange={e => setSelected(e.target.checked ? remaining.map(r => r.number) : [])} />{tr('Select all')}
        </label>
        <div className="max-h-60 overflow-y-auto rounded-lg border">
          {remaining.map(row => <label key={row.code} className="flex min-h-12 cursor-pointer items-center gap-3 border-b p-2 text-sm last:border-0">
            <input type="checkbox" checked={selected.includes(row.number)} className="h-5 w-5 shrink-0"
              onChange={e => setSelected(e.target.checked ? [...selected, row.number] : selected.filter(n => n !== row.number))} />
            <bdi>{row.code}</bdi><span className="truncate text-xs text-muted-foreground">{row.release}</span>
          </label>)}
        </div>
        <Button className="h-auto min-h-11 w-full whitespace-normal" disabled={!selected.length || loading} onClick={prepare}>
          {busy ? tr('Loading...') : tr('Load subtitles and check cost (%1)', selected.length)}
        </Button>
      </fieldset>}
      {loading && <p role="status">{tr('Loading...')}</p>}
      {!busy && !files.length && !loading && !failed && more && <Button variant="link" onClick={() => setPage(n => n + 1)}>{tr('Load more')}</Button>}
      {!loading && !rows.length && !failed && <p className="text-sm text-muted-foreground">{tr('No more matching episodes found.')}</p>}
      {staged.length > 0 && <div className="space-y-2">
        <p className="text-sm">{tr('Files')} · {staged.map(f => f.file.name.split(' - ')[0]).join(', ')}</p>
        <Button type="button" className="h-auto min-h-11 whitespace-normal" disabled={busy} onClick={() => accept(staged)}>
          {tr('Continue with loaded files (%1)', staged.length)}
        </Button>
      </div>}
      {failed && <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">
        {limitReset && <strong className="block">{tr('Direct import is paused until around %1.',resetLabel(limitReset,uiLocale))}</strong>}
        {tr('Some subtitles could not be loaded. Check the list or upload your own files.')}
        {!rows.length && <Button variant="link" onClick={() => setRetry(n => n + 1)}>{tr('Try again')}</Button>}</p>}
      {files.length > 0 && <Batch locale={uiLocale === 'cs' ? 'cs' : 'en'} initial={{ files, target, variant, model, seriesEnabled }} onReset={() => { setFiles([]); setSelected([]) }} />}
      {episode < 999 && <a className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline"
        href={localPath('/subtitles-search?' + next)} onClick={() => track('next_episode')}>{tr('Find episode %1', episodeCode(season, episode + 1))}</a>}
    </>}
    <a className="ms-2 inline-flex min-h-11 items-center text-sm font-medium text-primary underline" href={localPath('/batch?' + settings)}
      onClick={() => track('season_offer')}>{tr('Upload Subtitle Files')}</a>
  </section>
}
