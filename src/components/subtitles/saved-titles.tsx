'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Bookmark, BookmarkCheck, X } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/hooks/useAuth'
import { useSite } from '@/i18n/client'
import { languageName } from '@/i18n/site'
import { track } from '@/lib/traffic/client'
import {
  checkInterval, readLibrary, rememberSearch, searchUrl, updateWatch, watchLimit, watchUrl,
  type Library, type SearchEntry, type Watch,
} from '@/lib/title-library'

const changed = 'subtitlebot-library'
function subscribe(update: () => void) {
  window.addEventListener(changed, update)
  window.addEventListener('storage', update)
  return () => {
    window.removeEventListener(changed, update)
    window.removeEventListener('storage', update)
  }
}
function useLibrary() {
  const { user, loading } = useAuth()
  const { tr } = useSite()
  const key = loading ? '' : 'subtitlebot.library.v1.' + (user?.uid || 'guest')
  const raw = useSyncExternalStore(subscribe, () => {
    try { return key ? localStorage.getItem(key) : null } catch { return null }
  }, () => null)
  const data = useMemo(() => readLibrary(raw), [raw])
  const change = useCallback((edit: (data: Library) => Library, silent = false) => {
    if (!key) return false
    try {
      const current = readLibrary(localStorage.getItem(key))
      const next = edit(current)
      if (next === current) return false
      localStorage.setItem(key, JSON.stringify(next))
      window.dispatchEvent(new Event(changed))
      return true
    } catch {
      if (!silent) toast.error(tr('Could not save on this device.'))
      return false
    }
  }, [key, tr])
  return { data, change, key }
}

export function WatchTitle({ title, type, slug, language, total }: Omit<Watch, 'seen' | 'checked'>) {
  const { tr, uiLocale } = useSite()
  const { data, change, key } = useLibrary()
  const match = (item: Watch) => item.slug === slug && item.type === type && item.language === language
  const saved = data.watches.some(match)
  return <div className="mt-2 text-sm">
    <button type="button" disabled={!key} aria-pressed={saved}
      className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline"
      onClick={() => {
        if (!saved && data.watches.length >= watchLimit) return toast.info(tr('Remove a title to follow another one.'))
        const item = { title: title.slice(0, 160), type, slug, language, seen: total, total, checked: Date.now() }
        const ok = change(old => ({ ...old, watches: saved ? old.watches.filter(w => !match(w)) : [item, ...old.watches] }))
        if (ok && !saved) track('title_follow')
      }}>
      {saved ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}
      {saved ? tr('Following · %1', languageName(language, uiLocale)) : tr('Follow subtitles in %1', languageName(language, uiLocale))}
    </button>
    <p className="text-xs text-muted-foreground">{tr('Open My titles in search or your dashboard on this device to check for new subtitles.')}</p>
  </div>
}

type Result = { query: string; language: string; search: string; target?: string }

export function SavedTitles({ result, dashboard = false, settings = true }: { result?: Result | null; dashboard?: boolean; settings?: boolean }) {
  const { tr, localPath, uiLocale } = useSite()
  const { data, key, change } = useLibrary()
  const [expanded, setExpanded] = useState(dashboard)
  const current = useMemo<SearchEntry | null>(() => {
    if (!result || result.query.length > 160) return null
    const params = new URLSearchParams(result.search)
    return {
      title: result.query, language: result.language, target: result.target,
      year: params.get('year') || undefined, type: params.get('type') || undefined,
      trusted: params.has('trusted_sources'), includeAI: !params.has('ai_translated'),
    }
  }, [result])
  const last = useRef<Result | null>(null)
  useEffect(() => {
    if (!key || !result || result === last.current || !current) return
    last.current = result
    if (new URLSearchParams(result.search).get('page') === '1') change(old => rememberSearch(old, current), true)
  }, [key, result, change, current])

  // Only an open library checks public catalog entries. Ignore failed lookups
  // and leave the badge visible until the user opens a title.
  const due = data.watches.filter(w => Date.now() - w.checked >= checkInterval).map(watchUrl).join('|')
  useEffect(() => {
    if (!expanded || !key || !due) return
    const controller = new AbortController()
    const { signal } = controller
    const checks = data.watches.filter(w => due.split('|').includes(watchUrl(w)))
    void Promise.all(checks.map(async item => {
      try {
        const { type, slug, language } = item
        const res = await fetch('/api/catalog/availability?' + new URLSearchParams({ type, slug, language }), { signal })
        if (res.ok) return updateWatch(item, await res.json(), Date.now())
      } catch { /* Preserve the previous check when offline. */ }
    })).then(updates => {
      if (signal.aborted || !updates.some((v, i) => v && v !== checks[i])) return
      change(old => ({ ...old, watches: old.watches.map(w => {
        const i = checks.findIndex(c => watchUrl(c) === watchUrl(w) && c.checked === w.checked && c.seen === w.seen)
        return updates[i] || w
      }) }), true)
    })
    return () => controller.abort()
  }, [expanded, key, due, change, data.watches])

  if (!key) return null
  const hasItems = data.recent.length + data.saved.length + data.watches.length > 0
  if (!hasItems && (dashboard || (!settings && !current))) return null
  const saved = current && data.saved.some(s => searchUrl(s) === searchUrl(current))
  const remove = (name: string, action: () => void) => <button type="button" aria-label={tr('Remove') + ' ' + name}
    className="grid h-11 w-11 shrink-0 place-items-center rounded-lg hover:bg-muted" onClick={action}><X size={16} /></button>
  return <section className={dashboard ? 'rounded-xl border bg-card p-4' : 'text-sm'}>
    {!dashboard && <div className="flex flex-wrap items-center justify-between gap-x-3">
      {settings && <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4 accent-primary" checked={data.remember} onChange={event => {
          const remember = event.target.checked
          change(old => ({ ...old, remember, recent: remember ? old.recent : [] }))
        }} />
        {tr('Remember searches on this device')}
      </label>}
      {current && <button type="button" className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary"
        aria-pressed={!!saved} onClick={() => {
          if (!saved && data.saved.length >= 12) return toast.info(tr('Remove a title to follow another one.'))
          const ok = change(old => ({ ...old, saved: saved ? old.saved.filter(s => searchUrl(s) !== searchUrl(current)) : [current, ...old.saved] }))
          if (ok && !saved) track('search_saved')
        }}>
        {saved ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}{saved ? tr('Saved') : tr('Save search')}
      </button>}
    </div>}
    {hasItems && <details open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
      <summary className="cursor-pointer py-2 font-semibold">{tr('My titles on this device')}</summary>
      {data.watches.map(w => <div key={watchUrl(w)} className="flex items-center border-t">
        <a className="min-w-0 flex-1 break-words py-3 hover:underline" href={localPath(watchUrl(w))} onClick={() => {
          track('saved_open', { source: 'catalog' })
          change(old => ({ ...old, watches: old.watches.map(v => watchUrl(v) === watchUrl(w) ? { ...v, seen: v.total } : v) }), true)
        }}>
          <bdi>{w.title}</bdi> · {languageName(w.language, uiLocale)}
          {w.total > w.seen && <span className="ms-2 inline-block rounded-full bg-primary px-2 py-1 text-xs text-primary-foreground">{tr('New subtitles')}</span>}
        </a>
        {remove(w.title, () => change(old => ({ ...old, watches: old.watches.filter(v => watchUrl(v) !== watchUrl(w)) })))}
      </div>)}
      {(['saved', 'recent'] as const).map(group => data[group].length > 0 && <div key={group}>
        <div className="flex min-h-11 items-center justify-between gap-2 text-sm">
          <h3 className="font-semibold">{group === 'saved' ? tr('Saved searches') : tr('Recent searches')}</h3>
          {group === 'recent' && <button type="button" className="min-h-11 text-primary underline"
            onClick={() => change(old => ({ ...old, recent: [] }))}>{tr('Clear history')}</button>}
        </div>
        {data[group].map(item => <div key={searchUrl(item)} className="flex items-center border-t">
          <a className="min-w-0 flex-1 break-words py-3 hover:underline" href={localPath(searchUrl(item))}
            onClick={() => track('saved_open', { source: group })}>
            <bdi>{item.title} {item.year}</bdi> · {languageName(item.language, uiLocale)}
            {item.target && item.target !== item.language && ' → ' + languageName(item.target, uiLocale)}
          </a>
          {remove(item.title, () => change(old => ({ ...old, [group]: old[group].filter(s => searchUrl(s) !== searchUrl(item)) })))}
        </div>)}
      </div>)}
    </details>}
  </section>
}
