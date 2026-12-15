import Link from 'next/link'
import { catalogParts, catalogPath, type CatalogSeed } from '@/lib/subtitle-catalog'
import { type Locale } from '@/i18n/site'
import { serverSite } from '@/i18n/server'

export function SeriesNavigation({ media, locale }: { media: CatalogSeed; locale: Locale }) {
  if (media.type !== 'tv') return null
  const root = media.seriesSlug || media.slug
  const parts = catalogParts.filter(item => item.seriesSlug === root)
  const seasons = parts.filter(item => !item.episode)
  if (!seasons.length) return null
  const { tr, localPath } = serverSite(locale)
  const episodes = parts.filter(item => item.episode && item.season === (media.season ?? seasons[0].season))
  const current = episodes.findIndex(item => media.slug === item.slug)
  const adjacent = [episodes[current - 1], episodes[current + 1]].filter(Boolean)
  const row = (item: CatalogSeed) => (
    <Link key={item.slug} prefetch={false} href={localPath(catalogPath(item))}
      aria-current={media.slug === item.slug ? 'page' : undefined}
      className="flex min-h-12 items-center gap-3 rounded-lg border bg-background px-3 py-2 text-sm transition hover:border-primary hover:text-primary aria-[current=page]:border-primary aria-[current=page]:bg-primary/10">
      <bdi dir="ltr" className="shrink-0 rounded bg-muted px-2 py-1 font-mono text-xs font-semibold">
        S{String(item.season).padStart(2, '0')}E{String(item.episode).padStart(2, '0')}
      </bdi>
      <bdi className="font-medium">{item.episodeTitle}</bdi>
    </Link>
  )
  return (
    <nav aria-label={tr('Seasons and episodes')} className="my-7 rounded-2xl border bg-muted/30 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{tr('Seasons and episodes')}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {media.seriesSlug && <Link prefetch={false} className="p-2 text-sm font-medium text-primary underline" href={localPath('/subtitles/tv/' + root)}>{media.title}</Link>}
          {seasons.map(item => (
            <Link key={item.slug} prefetch={false} href={localPath(catalogPath(item))}
              aria-current={media.slug === item.slug ? 'page' : undefined}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border bg-background px-3 text-sm font-semibold hover:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground">
              {tr('Season %1', item.season)}
              <span className="text-xs opacity-80">({parts.filter(p => p.episode && p.season === item.season).length})</span>
            </Link>
          ))}
        </div>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-2">{(media.episode ? adjacent : episodes).map(row)}</div>
    </nav>
  )
}
