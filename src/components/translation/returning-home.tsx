'use client'

import { useEffect, useState } from 'react'
import { AudioLines, Download, FilePlus2, Search } from 'lucide-react'
import { generationPath } from '@/lib/generation'
import { useSite } from '@/i18n/client'
import { languageName } from '@/i18n/site'
import { authFetch } from '@/lib/auth-fetch'
import { pendingKey, nextEpisode } from '@/lib/credit-purchase'
import { SavedTitles } from '@/components/subtitles/saved-titles'
import { Button } from '@/components/ui/button'
import { useFavoriteLanguages } from '@/hooks/use-favorite-languages'
import { track } from '@/lib/traffic/client'
import { toast } from 'sonner'

interface Job {
  sample?: import('@/lib/subtitle-sample').SubtitleSample
  id: string; createdAt: string; status: string; targetLanguage: string; targetVariant?: string
  translatedFileName?: string; originalFileName: string; publicTitle?: string; translationModel?: string
}

export function ReturningHome({ uid }: { uid: string }) {
  const { tr, localPath, uiLocale } = useSite()
  const { favoriteLanguages } = useFavoriteLanguages()
  const [jobs, setJobs] = useState<Job[]>([])
  const [balance, setBalance] = useState<number>()
  const [draft, setDraft] = useState<{ name: string; selection: string }>()
  const [downloading, setDownloading] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    try {
      const file = JSON.parse(sessionStorage.getItem(pendingKey) || 'null')
      if (file?.owner === uid && file?.name && file.content && file.selection) setDraft({ name: file.name, selection: file.selection })
    } catch {}
    async function read(path: string) {
      const res = await authFetch(path, { signal, cache: 'no-store' })
      if (!res.ok) throw new Error()
      return res.json()
    }
    void read('/api/user/credits').then(data => { if (!signal.aborted) setBalance(data.credits) }).catch(() => {})
    void read('/api/translation-history?limit=8').then(data => {
      if (!signal.aborted) setJobs(data.jobs.filter((job: Job) => job.status === 'completed').slice(0, 3))
    }).catch(() => { if (!signal.aborted) setFailed(true) })
      .finally(() => { if (!signal.aborted) setLoaded(true) })
    return () => controller.abort()
  }, [uid])

  async function download(job: Job) {
    setDownloading(job.id)
    try {
      const res = await authFetch('/api/translation-history/download', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobId: job.id }),
      })
      if (!res.ok) throw new Error()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(await res.blob())
      a.download = job.translatedFileName || 'translated.srt'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      track('download', { source: 'home' })
    } catch { toast.error(tr('Download failed')) }
    finally { setDownloading('') }
  }

  const recent = jobs[0]
  const target = recent?.targetLanguage || favoriteLanguages[0] || ''
  const settings = new URLSearchParams({ targetLanguage: target, targetVariant: recent?.targetVariant || '',
    translationModel: recent?.translationModel || 'standard' })
  const next = nextEpisode(recent?.publicTitle || '')
  const draftPath = '/translate?selection=' + encodeURIComponent(draft?.selection || '')
  return <section className="bg-gradient-to-b from-primary/5 to-background px-4 py-6 sm:py-12">
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{tr('Welcome back!')}</h1>
        {balance !== undefined && <a className="rounded-full border bg-card px-3 py-2 text-sm font-medium" href={localPath('/buy-credits')}>
          {tr('Balance')} · {tr('%1 credits', balance.toLocaleString(uiLocale))}
        </a>}
      </div>
      {favoriteLanguages.length > 0 && <p className="text-sm text-muted-foreground">{tr('⭐ Favorite Languages')} · {favoriteLanguages.map(l => languageName(l, uiLocale)).join(', ')}</p>}
      {draft && <a href={localPath(draftPath)} className="block rounded-xl border border-primary/30 bg-card p-4 text-primary">
        <strong>{tr('Resume translation')}</strong><bdi className="block truncate text-sm">{draft.name}</bdi>
      </a>}
      <div className="grid gap-2 sm:grid-cols-3">
        <Button asChild className="h-auto min-h-12 gap-2 whitespace-normal">
          <a href={localPath('/translate?manual=1&' + settings)}><FilePlus2 className="h-4 w-4" />
            {tr('Choose subtitles')}</a>
        </Button>
        <Button asChild variant="outline" className="h-auto min-h-12 gap-2 whitespace-normal">
          <a href={localPath('/subtitles-search?' + settings)}><Search className="h-4 w-4" />{tr('Find Subtitles')}</a>
        </Button>
        <Button asChild variant="outline" className="h-auto min-h-12 gap-2 whitespace-normal">
          <a href={localPath(generationPath(target))}><AudioLines className="h-4 w-4"/>{tr('Generate subtitles')}</a>
        </Button>
      </div>
      {!loaded && <div className="h-28 animate-pulse rounded-xl bg-muted" />}
      {failed && <p role="status">{tr('Failed to load translation history')}</p>}
      {jobs.length > 0 && <div className="rounded-xl border bg-card p-4">
        <h2 className="mb-2 font-semibold">{tr('Your recent subtitle translations')}</h2>
        {jobs.map(job => <div key={job.id} className="flex items-center justify-between gap-2 border-t py-2">
          <div className="min-w-0">
            <bdi className="block truncate font-medium">{job.publicTitle || job.originalFileName}</bdi>
            <span className="text-sm text-muted-foreground">{job.sample && <>{tr("Preview")} · </>}{languageName(job.targetLanguage, uiLocale)} · {new Date(job.createdAt).toLocaleDateString(uiLocale)}</span>
          </div>
          <Button type="button" className="min-h-11 shrink-0 gap-2" variant="outline" disabled={!!downloading}
            aria-label={tr('Download SRT') + ' ' + (job.publicTitle || job.originalFileName || job.translatedFileName || '')} onClick={() => download(job)}>
            <Download className="h-4 w-4" />SRT
          </Button>
        </div>)}
        {next && <a className="inline-flex min-h-11 items-center text-primary underline" onClick={() => track('next_episode', { source: 'home' })}
          href={localPath('/subtitles-search?' + settings + '&type=episode&q=' + encodeURIComponent(next.query))}>{tr('Find episode %1', next.code)}</a>}
      </div>}
      <SavedTitles dashboard />
      <a className="inline-flex min-h-11 items-center font-medium text-primary underline" href={localPath('/dashboard#translations')}>{tr('Translation History')}</a>
    </div>
  </section>
}
