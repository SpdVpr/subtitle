'use client'

import { Children, useState, type ReactNode } from 'react'
import { Search, X } from 'lucide-react'
import Link from 'next/link'
import { useSite } from '@/i18n/client'

const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Cards are server-rendered, so every detail stays reachable without JS. */
export function CatalogGrid({ titles, children }: { titles: string[]; children: ReactNode }) {
  const { tr, localPath } = useSite()
  const [query, setQuery] = useState('')
  const words = normalize(query).split(' ').filter(Boolean)
  const cards = Children.toArray(children).filter((_, index) => {
    const title = normalize(titles[index])
    return words.every(word => title.includes(word))
  })
  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <label className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-xl border bg-background px-3 focus-within:ring-2 focus-within:ring-primary">
          <Search className="h-5 w-5 shrink-0 text-muted-foreground" />
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} maxLength={100}
            placeholder={tr('Title or year')} aria-label={tr('Filter titles')}
            className="min-w-0 flex-1 bg-transparent text-base outline-none [&::-webkit-search-cancel-button]:hidden" />
        </label>
        {query && <button className="grid h-11 w-11 place-items-center rounded-lg border" type="button" onClick={() => setQuery('')} aria-label={tr('Clear filter')}><X className="h-5 w-5" /></button>}
        <span className="text-sm text-muted-foreground" aria-live="polite">{tr('Results: %1', cards.length)}</span>
      </div>
      {cards.length > 0
        ? <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{cards}</div>
        : <div className="rounded-xl border bg-muted/40 p-6 text-center">
            <p className="mb-3">{tr('No matching title in this catalog.')}</p>
            <Link prefetch={false} href={localPath('/subtitles-search?q=' + encodeURIComponent(query.trim()))}
              className="inline-flex min-h-11 items-center font-semibold text-primary underline [overflow-wrap:anywhere]">{tr('Search for “%1” in the full database', query.trim())}</Link>
          </div>}
    </section>
  )
}
